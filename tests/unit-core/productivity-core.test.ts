import { describe, expect, it } from 'vitest';
import { createNote, parseNote, serializeNote } from '../../src/core/document/note.js';
import { asRelPath, type RelPath } from '../../src/core/model/paths.js';
import type { PageNode } from '../../src/core/model/types.js';
import {
  captureItem,
  clarifyItem,
  completeProductivityAction,
  filterNextActions,
  finishReview,
  formatTaskAnnotations,
  parseProjectMetadata,
  parseReviewState,
  parseTaskText,
  readProductivityOverview,
  removeClarifiedItem,
  reviewSignals,
  scanTopLevelListItems,
  serializeReviewState,
  setProjectStatus,
  startOrResumeReview,
  completeReviewSection,
  suggestProductivityLayout,
  todayView,
  undoCapture,
  type ClarifyDecision,
  type ProductivityItemSnapshot
} from '../../src/core/productivity/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const layout = suggestProductivityLayout('en');
const NOW = '2026-12-27T10:00:00Z';

async function seedNote(
  storage: MemoryStorageAdapter,
  path: RelPath,
  body: string,
  extra?: Record<string, unknown>,
  title = 'Note'
): Promise<void> {
  const note = createNote(title, body, NOW);
  if (extra) Object.assign(note.metadata, extra);
  await storage.writeExclusive(path, new TextEncoder().encode(serializeNote(note)), {
    createParents: true
  });
}

function pagesFor(paths: RelPath[]): PageNode[] {
  return paths.map((path) => ({
    name: path.replace(/\.md$/u, '').split('/').pop() ?? path,
    basePath: asRelPath(path.replace(/\.md$/u, '')),
    hasContentFile: true,
    subpages: []
  }));
}

async function snapshotAt(
  storage: MemoryStorageAdapter,
  path: RelPath,
  index = 0
): Promise<ProductivityItemSnapshot> {
  const text = await storage.readText(path);
  const note = parseNote(text, '', NOW, NOW)!;
  const item = scanTopLevelListItems(note.body)[index]!;
  return {
    notePath: path,
    blockStart: item.blockStart,
    blockEnd: item.blockEnd,
    blockText: item.blockText,
    text: item.content
  };
}

class FailingStorage extends MemoryStorageAdapter {
  failWrite = false;
  override writeAtomic(
    rel: RelPath,
    bytes: Uint8Array,
    opts: Parameters<MemoryStorageAdapter['writeAtomic']>[2]
  ) {
    if (this.failWrite) {
      this.failWrite = false;
      return Promise.reject(new Error('ECONFLICT'));
    }
    return super.writeAtomic(rel, bytes, opts);
  }
}

describe('productivity metadata', () => {
  it('parses valid project metadata and reports invalid shapes', () => {
    expect(parseProjectMetadata({ productivity: { outcome: 'Ship', status: 'active' } })).toEqual({
      project: { outcome: 'Ship', status: 'active' },
      diagnostic: null
    });
    expect(parseProjectMetadata({})).toEqual({ project: null, diagnostic: null });
    expect(
      parseProjectMetadata({ productivity: { outcome: '', status: 'later' } }).diagnostic?.code
    ).toBe('invalid-project-metadata');
  });

  it('parses canonical tokens, preserves unknown tokens, and reports diagnostics', () => {
    const parsed = parseTaskText(
      'Call Ana #ctx/phone #ctx/desk #time/15m #energy/high #waiting #follow/2026-12-30 #unknown/value'
    );
    expect(parsed.text).toBe('Call Ana #unknown/value');
    expect(parsed.metadata).toEqual({
      contexts: ['phone', 'desk'],
      minutes: 15,
      energy: 'high',
      waiting: true,
      followUp: '2026-12-30',
      scheduled: null
    });
    expect(parsed.diagnostics).toEqual([]);

    const bad = parseTaskText(
      'Thing #time/0m #energy/ultra #time/10m #time/20m #scheduled/2026-12-30 #waiting #follow/2026-99-99'
    );
    expect(bad.text).toContain('#time/0m');
    expect(bad.text).toContain('#energy/ultra');
    expect(bad.diagnostics.map((entry) => entry.code)).toEqual(
      expect.arrayContaining([
        'invalid-annotation',
        'duplicate-annotation',
        'conflicting-annotation'
      ])
    );
    expect(formatTaskAnnotations(parseTaskText('#ctx/home #time/5m #energy/low').metadata)).toBe(
      '#ctx/home #time/5m #energy/low'
    );
  });

  it('scans top-level blocks while excluding nested and fenced items', () => {
    const body = [
      '## Inbox',
      '- First item',
      '  - Nested item',
      '  continuation',
      '',
      '```markdown',
      '- [ ] Fenced task',
      '```',
      '- [ ] real task #ctx/home',
      '  - [ ] nested task',
      ''
    ].join('\n');
    const items = scanTopLevelListItems(body);
    expect(items.map((item) => item.content)).toEqual(['First item', 'real task #ctx/home']);
    expect(items[0]?.blockText).toContain('Nested item');
    expect(items[1]?.task).toBe(true);
    expect(body.slice(items[1]!.markerStart!, items[1]!.markerEnd!)).toBe('[ ]');
  });
});

describe('capture and undo', () => {
  it('creates and appends to the inbox without turning captures into checkboxes', async () => {
    const storage = new MemoryStorageAdapter();
    const capture = await captureItem(storage, layout, 'First idea\nsecond line', NOW);
    expect(capture.createdNote).toBe(true);
    const note = parseNote(await storage.readText(layout.inbox), '', NOW, NOW);
    expect(note).not.toBeNull();
    expect(note?.body).toContain('- First idea\n  second line\n');
    expect(note?.body).not.toContain('[ ]');

    const second = await captureItem(storage, layout, 'Second idea', NOW);
    expect(second.createdNote).toBe(false);
    const text = await storage.readText(layout.inbox);
    expect(text).toContain('- First idea\n  second line\n- Second idea\n');
    expect(text).not.toContain('[ ]');
  });

  it('refuses non-note targets and preserves bytes', async () => {
    const storage = new MemoryStorageAdapter();
    await storage.writeExclusive(layout.inbox, new TextEncoder().encode('plain markdown\n'));
    const before = await storage.readText(layout.inbox);
    await expect(captureItem(storage, layout, 'Idea', NOW)).rejects.toMatchObject({
      code: 'not-a-note'
    });
    expect(await storage.readText(layout.inbox)).toBe(before);
  });

  it('reports conflicts without changing the file and supports safe undo', async () => {
    const storage = new FailingStorage();
    const capture = await captureItem(storage, layout, 'Original idea', NOW);
    storage.failWrite = true;
    await expect(captureItem(storage, layout, 'Lost idea', NOW)).rejects.toMatchObject({
      code: 'conflict'
    });
    expect(await storage.readText(layout.inbox)).not.toContain('Lost idea');

    const text = await storage.readText(layout.inbox);
    await storage.writeAtomic(layout.inbox, new TextEncoder().encode(`${text}- Other edit\n`), {
      expected: await storage.baseline(layout.inbox)
    });
    await undoCapture(storage, capture, NOW);
    const after = await storage.readText(layout.inbox);
    expect(after).not.toContain('Original idea');
    expect(after).toContain('- Other edit');
  });

  it('refuses undo when the captured item was edited', async () => {
    const storage = new MemoryStorageAdapter();
    const capture = await captureItem(storage, layout, 'Original idea', NOW);
    const text = await storage.readText(layout.inbox);
    await storage.writeAtomic(
      layout.inbox,
      new TextEncoder().encode(text.replace('Original idea', 'Edited idea')),
      { expected: await storage.baseline(layout.inbox) }
    );
    await expect(undoCapture(storage, capture, NOW)).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('clarification transitions', () => {
  it('moves items to actions, projects, reference, someday, waiting, and scheduled safely', async () => {
    const storage = new MemoryStorageAdapter();
    await seedNote(storage, layout.inbox, '- One\n- Two\n- Three\n- Four\n- Five\n- Six\n');
    await seedNote(storage, asRelPath('Notes/Reference.md'), '# Reference\n');

    let snapshot = await snapshotAt(storage, layout.inbox);
    const next: ClarifyDecision = {
      kind: 'next-action',
      text: 'Call Ana',
      destination: { kind: 'actions' },
      annotations: { contexts: ['phone'], minutes: 15, energy: 'high' }
    };
    let result = await clarifyItem(storage, layout, snapshot, next, NOW);
    expect(result.destinationPath).toBe(layout.actions);
    expect(await storage.readText(layout.actions)).toContain(
      '- [ ] Call Ana #ctx/phone #time/15m #energy/high'
    );
    expect(await storage.readText(layout.inbox)).not.toContain('- One');

    snapshot = await snapshotAt(storage, layout.inbox);
    result = await clarifyItem(
      storage,
      layout,
      snapshot,
      { kind: 'project', text: 'Plan launch', title: 'Launch', outcome: 'Version live' },
      NOW
    );
    expect(result.projectPath).toBe('Projects/launch.md');
    const projectText = await storage.readText(result.projectPath!);
    expect(projectText).toContain('outcome: Version live');
    expect(projectText).toContain('status: active');
    expect(projectText).toContain('- [ ] Plan launch');

    snapshot = await snapshotAt(storage, layout.inbox);
    await clarifyItem(
      storage,
      layout,
      snapshot,
      {
        kind: 'reference',
        text: 'Useful link',
        target: { kind: 'existing', path: asRelPath('Notes/Reference.md') }
      },
      NOW
    );
    expect(await storage.readText(asRelPath('Notes/Reference.md'))).toContain('Useful link');

    snapshot = await snapshotAt(storage, layout.inbox);
    await clarifyItem(storage, layout, snapshot, { kind: 'someday', text: 'Learn piano' }, NOW);
    expect(await storage.readText(layout.someday)).toContain('- Learn piano');
    expect(await storage.readText(layout.someday)).not.toContain('[ ]');

    snapshot = await snapshotAt(storage, layout.inbox);
    await clarifyItem(
      storage,
      layout,
      snapshot,
      {
        kind: 'waiting',
        text: 'Receive quote',
        followUp: '2026-12-30',
        destination: { kind: 'waiting' }
      },
      NOW
    );
    expect(await storage.readText(layout.waiting)).toContain(
      '- [ ] Receive quote #waiting #follow/2026-12-30'
    );

    snapshot = await snapshotAt(storage, layout.inbox);
    await clarifyItem(
      storage,
      layout,
      snapshot,
      {
        kind: 'scheduled',
        text: 'Renew passport',
        scheduled: '2026-12-31',
        destination: { kind: 'actions' }
      },
      NOW
    );
    expect(await storage.readText(layout.actions)).toContain(
      '- [ ] Renew passport #scheduled/2026-12-31'
    );
    const inboxNote = parseNote(await storage.readText(layout.inbox), '', NOW, NOW)!;
    expect(scanTopLevelListItems(inboxNote.body)).toEqual([]);
  });

  it('leaves the source untouched when destination writing fails', async () => {
    const storage = new MemoryStorageAdapter();
    await seedNote(storage, layout.inbox, '- Keep me\n');
    const snapshot = await snapshotAt(storage, layout.inbox);
    const before = await storage.readText(layout.inbox);
    await expect(
      clarifyItem(
        storage,
        layout,
        snapshot,
        {
          kind: 'reference',
          text: 'Keep me',
          target: { kind: 'existing', path: asRelPath('Missing.md') }
        },
        NOW
      )
    ).rejects.toMatchObject({ code: 'not-found' });
    expect(await storage.readText(layout.inbox)).toBe(before);
  });

  it('detects stale source items and duplicate-on-interruption without loss', async () => {
    const storage = new FailingStorage();
    await seedNote(storage, layout.inbox, '- Item\n');
    const snapshot = await snapshotAt(storage, layout.inbox);
    const changed = (await storage.readText(layout.inbox)).replace('Item', 'Changed');
    await storage.writeAtomic(layout.inbox, new TextEncoder().encode(changed), {
      expected: await storage.baseline(layout.inbox)
    });
    await expect(
      clarifyItem(storage, layout, snapshot, { kind: 'someday', text: 'Item' }, NOW)
    ).rejects.toMatchObject({ code: 'conflict' });
    expect(await storage.readText(layout.inbox)).toContain('Changed');

    await storage.writeAtomic(
      layout.inbox,
      new TextEncoder().encode(serializeNote(createNote('Inbox', '# Inbox\n\n- Item\n', NOW))),
      { expected: await storage.baseline(layout.inbox) }
    );
    const fresh = await snapshotAt(storage, layout.inbox);
    // Fail the third write (source removal) after destination creation.
    const original = storage.writeAtomic.bind(storage);
    let calls = 0;
    storage.writeAtomic = (rel, bytes, opts) => {
      calls += 1;
      if (calls === 1) return Promise.reject(new Error('disk failure'));
      return original(rel, bytes, opts);
    };
    await expect(
      clarifyItem(storage, layout, fresh, { kind: 'someday', text: 'Item' }, NOW)
    ).rejects.toMatchObject({ code: 'source-removal-failed' });
    expect(await storage.readText(layout.inbox)).toContain('- Item');
    expect(await storage.readText(layout.someday)).toContain('- Item');
  });

  it('discards with undo snapshot and creates projects with folders', async () => {
    const storage = new MemoryStorageAdapter();
    await seedNote(storage, layout.inbox, '- Throw away\n');
    const snapshot = await snapshotAt(storage, layout.inbox);
    const result = await clarifyItem(storage, layout, snapshot, { kind: 'discard' }, NOW);
    expect(result.undo?.blockText).toBe('- Throw away');
    expect(
      scanTopLevelListItems(parseNote(await storage.readText(layout.inbox), '', NOW, NOW)!.body)
    ).toHaveLength(0);

    const projectStorage = new MemoryStorageAdapter();
    await seedNote(projectStorage, layout.inbox, '- Multi step\n');
    const multi = await snapshotAt(projectStorage, layout.inbox);
    const created = await clarifyItem(
      projectStorage,
      layout,
      multi,
      { kind: 'project', text: 'First step', title: 'New Project', outcome: 'Done' },
      NOW
    );
    expect(created.projectPath).toMatch(/^Projects\/new-project/u);
    expect(await projectStorage.stat(asRelPath('Projects/new-project.md'))).not.toBeNull();
  });

  it('does not modify inbox for a pending do-now item and supports remove helper', async () => {
    const storage = new MemoryStorageAdapter();
    await seedNote(storage, layout.inbox, '- Quick call\n');
    const before = await storage.readText(layout.inbox);
    const snapshot = await snapshotAt(storage, layout.inbox);
    expect(await storage.readText(layout.inbox)).toBe(before);
    await removeClarifiedItem(storage, snapshot, NOW);
    expect(await storage.readText(layout.inbox)).not.toContain('Quick call');
  });
});

describe('projects, completion, and views', () => {
  it('warns before completing projects with open tasks and never mutates tasks', async () => {
    const storage = new MemoryStorageAdapter();
    const created = await clarifyItem(
      storage,
      layout,
      await (async () => {
        await seedNote(storage, layout.inbox, '- Step\n');
        return snapshotAt(storage, layout.inbox);
      })(),
      { kind: 'project', text: 'Step', title: 'Project', outcome: 'Outcome' },
      NOW
    );
    const before = await storage.readText(created.projectPath!);
    await expect(
      setProjectStatus(storage, created.projectPath!, 'done', NOW)
    ).rejects.toMatchObject({ code: 'open-tasks' });
    expect(await storage.readText(created.projectPath!)).toBe(before);
    await setProjectStatus(storage, created.projectPath!, 'done', NOW, { confirmOpenTasks: true });
    const after = await storage.readText(created.projectPath!);
    expect(after).toContain('status: done');
    expect(after).toContain('- [ ] Step');
  });

  it('builds the overview, separates waiting/scheduled, excludes nested/fenced/inactive, and filters', async () => {
    const storage = new MemoryStorageAdapter();
    await seedNote(storage, layout.inbox, '- Raw thought\n- [ ] Half-formed task\n');
    await seedNote(storage, layout.someday, '- Learn piano\n- [ ] Not someday\n');
    await seedNote(
      storage,
      asRelPath('Projects/Launch.md'),
      [
        '# Launch',
        '- [ ] Call Ana #ctx/phone #time/15m #energy/high',
        '- [ ] Wait quote #waiting #follow/2026-12-26',
        '- [ ] Ship #scheduled/2026-12-27',
        '- [ ] Unannotated',
        '  - [ ] Nested ignored',
        '```',
        '- [ ] Fenced ignored',
        '```',
        ''
      ].join('\n'),
      { productivity: { outcome: 'Live', status: 'active' } },
      'Launch'
    );
    await seedNote(
      storage,
      asRelPath('Projects/Idle.md'),
      '# Idle\n',
      { productivity: { outcome: 'Maybe later', status: 'active' } },
      'Idle'
    );
    await seedNote(
      storage,
      asRelPath('Projects/Done.md'),
      '# Done\n- [ ] Old action\n',
      { productivity: { outcome: 'Old', status: 'done' } },
      'Done'
    );
    await seedNote(storage, asRelPath('Projects/Future.md'), '# Future\n- [ ] Maybe\n', {
      productivity: { outcome: 'Future', status: 'someday' }
    });
    await storage.writeExclusive(layout.actions, new TextEncoder().encode('plain text\n'));

    const paths: RelPath[] = [
      layout.inbox,
      layout.actions,
      layout.waiting,
      layout.someday,
      asRelPath('Projects/Launch.md'),
      asRelPath('Projects/Idle.md'),
      asRelPath('Projects/Done.md'),
      asRelPath('Projects/Future.md')
    ];
    const overview = await readProductivityOverview(storage, pagesFor(paths), layout, NOW);
    expect(overview.inbox.map((item) => item.text)).toEqual(['Raw thought', 'Half-formed task']);
    expect(overview.nextActions.map((action) => action.text)).toEqual(['Call Ana', 'Unannotated']);
    expect(overview.waiting.map((action) => action.text)).toEqual(['Wait quote']);
    expect(overview.scheduled.map((action) => action.text)).toEqual(['Ship']);
    expect(overview.someday.map((item) => item.text)).toEqual(['Learn piano']);
    expect(overview.projects.find((project) => project.title === 'Idle')?.stalled).toBe(true);
    expect(overview.projects.find((project) => project.title === 'Launch')?.stalled).toBe(false);
    expect(overview.diagnostics.some((entry) => entry.path === layout.actions)).toBe(true);

    const filtered = filterNextActions(overview.nextActions, {
      context: 'phone',
      maxMinutes: 30,
      energy: 'high'
    });
    expect(filtered.matching.map((action) => action.text)).toEqual(['Call Ana']);
    expect(filtered.other.map((action) => action.text)).toEqual(['Unannotated']);

    const today = todayView(overview, '2026-12-27');
    expect(today.scheduledToday.map((action) => action.text)).toEqual(['Ship']);
    expect(today.waitingDue.map((action) => action.text)).toEqual(['Wait quote']);
    const signals = reviewSignals(overview, '2026-12-27');
    expect(signals.inboxCount).toBe(2);
    expect(signals.stalledProjects.map((project) => project.title)).toEqual(['Idle']);
    expect(signals.waitingDue).toHaveLength(1);
  });

  it('completes actions preserving surrounding bytes and handles large notebooks', async () => {
    const storage = new MemoryStorageAdapter();
    await seedNote(
      storage,
      layout.actions,
      '# Actions\n\n- [ ] Action #ctx/home\n\nTrailing text.\n'
    );
    const overview = await readProductivityOverview(
      storage,
      pagesFor([layout.actions]),
      layout,
      NOW
    );
    const action = overview.nextActions[0]!;
    await completeProductivityAction(
      storage,
      {
        notePath: action.notePath,
        blockStart: action.blockStart,
        blockEnd: action.blockEnd,
        blockText: action.blockText,
        text: action.text,
        markerStart: action.markerStart,
        markerEnd: action.markerEnd
      },
      NOW
    );
    const text = await storage.readText(layout.actions);
    expect(text).toContain('- [x] Action #ctx/home');
    expect(text).toContain('Trailing text.');
    expect(text).not.toContain('- [ ] Action');

    for (let index = 0; index < 120; index += 1) {
      await seedNote(
        storage,
        asRelPath(`Projects/P${index}.md`),
        `# P${index}\n- [ ] Task ${index}\n`,
        { productivity: { outcome: 'Outcome', status: 'active' } },
        `P${index}`
      );
    }
    const paths = Array.from({ length: 120 }, (_, index) => asRelPath(`Projects/P${index}.md`));
    const large = await readProductivityOverview(storage, pagesFor(paths), layout, NOW);
    expect(large.nextActions).toHaveLength(120);
  });
});

describe('review state codec', () => {
  it('round-trips resume state, records completion, and falls back safely', () => {
    expect(parseReviewState(null)).toEqual({ lastCompletedAt: null, inProgress: null });
    expect(parseReviewState('version=9\n')).toEqual({ lastCompletedAt: null, inProgress: null });
    expect(parseReviewState('version=1\nin_progress=true\nsection=bad\n')).toEqual({
      lastCompletedAt: null,
      inProgress: null
    });
    let state = startOrResumeReview(parseReviewState(null));
    expect(state.inProgress).toEqual({ currentSection: 'inbox', completedSections: [] });
    state = completeReviewSection(state, 'inbox');
    expect(state.inProgress?.currentSection).toBe('calendar');
    const serialized = serializeReviewState(state);
    const parsed = parseReviewState(serialized);
    expect(parsed.inProgress?.completedSections).toEqual(['inbox']);
    expect(startOrResumeReview(parsed).inProgress).toEqual(parsed.inProgress);
    const finished = finishReview(state, '2026-12-27T11:00:00Z');
    expect(finished).toEqual({
      lastCompletedAt: '2026-12-27T11:00:00Z',
      inProgress: null
    });
    expect(parseReviewState(serializeReviewState(finished))).toEqual(finished);
  });
});
