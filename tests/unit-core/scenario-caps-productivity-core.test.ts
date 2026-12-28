import { describe, expect, it, vi } from 'vitest';
import { createNote, serializeNote } from '../../src/core/document/note.js';
import { asRelPath, type RelPath } from '../../src/core/model/paths.js';
import type { PageNode } from '../../src/core/model/types.js';
import {
  filterNextActions,
  readProductivityOverview,
  suggestProductivityLayout,
  todayView
} from '../../src/core/productivity/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const layout = suggestProductivityLayout('en');
const NOW = '2026-12-27T10:00:00Z';

async function seedNote(
  storage: MemoryStorageAdapter,
  path: RelPath,
  body: string,
  metadata?: Record<string, unknown>,
  title = 'Note'
): Promise<void> {
  const note = createNote(title, body, NOW);
  if (metadata) Object.assign(note.metadata, metadata);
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

describe('productivity no automatic scheduling or scoring scenarios', () => {
  it('derives views in source order without writes, calendar entries, or priority scores', async () => {
    const storage = new MemoryStorageAdapter();
    await seedNote(
      storage,
      layout.actions,
      '# Actions\n\n- [ ] First task\n- [ ] Second task\n- [ ] Scheduled #scheduled/2026-12-28\n'
    );
    await seedNote(
      storage,
      asRelPath('Projects/Alpha.md'),
      '# Alpha\n- [ ] Third task\n',
      { productivity: { outcome: 'Ship', status: 'active' } },
      'Alpha'
    );
    const writes = [
      vi.spyOn(storage, 'writeAtomic'),
      vi.spyOn(storage, 'writeExclusive'),
      vi.spyOn(storage, 'mkdir'),
      vi.spyOn(storage, 'rename'),
      vi.spyOn(storage, 'remove'),
      vi.spyOn(storage, 'removeTree'),
      vi.spyOn(storage, 'copyFile')
    ];
    const pages = pagesFor([layout.actions, asRelPath('Projects/Alpha.md')]);
    const overview = await readProductivityOverview(storage, pages, layout, NOW);
    expect(overview.nextActions.map((action) => action.text)).toEqual([
      'First task',
      'Second task',
      'Third task'
    ]);
    expect(overview.scheduled.map((action) => action.text)).toEqual(['Scheduled']);
    const today = todayView(overview, '2026-12-27');
    expect(today.scheduledToday).toEqual([]);
    expect(today.scheduledOverdue).toEqual([]);
    expect(today.waitingDue).toEqual([]);
    const filtered = filterNextActions(overview.nextActions, {});
    expect(filtered.matching.map((action) => action.text)).toEqual([
      'First task',
      'Second task',
      'Third task'
    ]);
    expect(filtered.other).toEqual([]);
    for (const write of writes) expect(write, write.getMockName()).not.toHaveBeenCalled();
    expect(await storage.stat(asRelPath('Journal'))).toBeNull();
    expect(Object.keys(overview).sort()).toEqual([
      'diagnostics',
      'inbox',
      'nextActions',
      'projects',
      'scheduled',
      'someday',
      'waiting'
    ]);
    const serialized = JSON.stringify(overview).toLowerCase();
    expect(serialized).not.toContain('score');
    expect(serialized).not.toContain('streak');
    expect(serialized).not.toContain('priority');
    for (const action of overview.nextActions) {
      expect(Object.keys(action)).not.toContain('score');
      expect(Object.keys(action)).not.toContain('priority');
    }
  });
});

describe('productivity external note change scenarios', () => {
  it('re-derives current views after external edits, renames, deletions, and ignored pages', async () => {
    const storage = new MemoryStorageAdapter();
    await seedNote(storage, layout.inbox, '# Inbox\n\n- First idea\n');
    await seedNote(storage, layout.actions, '# Actions\n\n- [ ] Existing action #ctx/phone\n');
    await seedNote(
      storage,
      asRelPath('Projects/Alpha.md'),
      '# Alpha\n- [ ] Alpha task\n',
      { productivity: { outcome: 'Ship', status: 'active' } },
      'Alpha'
    );
    const initialPages = pagesFor([layout.inbox, layout.actions, asRelPath('Projects/Alpha.md')]);
    const first = await readProductivityOverview(storage, initialPages, layout, NOW);
    expect(first.inbox.map((item) => item.text)).toEqual(['First idea']);
    expect(first.nextActions.map((action) => action.text)).toEqual([
      'Existing action',
      'Alpha task'
    ]);

    const inboxText = await storage.readText(layout.inbox);
    await storage.writeAtomic(
      layout.inbox,
      new TextEncoder().encode(inboxText.replace('- First idea', '- Changed idea')),
      { expected: await storage.baseline(layout.inbox) }
    );
    const edited = await readProductivityOverview(storage, initialPages, layout, NOW);
    expect(edited.inbox.map((item) => item.text)).toEqual(['Changed idea']);

    await storage.remove(asRelPath('Projects/Alpha.md'));
    await seedNote(
      storage,
      asRelPath('Projects/Beta.md'),
      '# Beta\n- [ ] Beta task\n',
      { productivity: { outcome: 'Launch', status: 'active' } },
      'Beta'
    );
    const renamedPages = pagesFor([layout.inbox, layout.actions, asRelPath('Projects/Beta.md')]);
    const renamed = await readProductivityOverview(storage, renamedPages, layout, NOW);
    expect(renamed.projects.map((project) => project.title)).toEqual(['Beta']);
    expect(renamed.nextActions.map((action) => action.text)).toEqual([
      'Existing action',
      'Beta task'
    ]);

    await storage.remove(layout.actions);
    const deleted = await readProductivityOverview(storage, renamedPages, layout, NOW);
    expect(deleted.nextActions.map((action) => action.text)).toEqual(['Beta task']);

    const ignoredPages = pagesFor([layout.inbox]);
    const ignored = await readProductivityOverview(storage, ignoredPages, layout, NOW);
    expect(ignored.nextActions).toEqual([]);
    expect(ignored.projects).toEqual([]);
  });
});
