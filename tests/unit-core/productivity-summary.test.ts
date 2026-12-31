import { describe, expect, it } from 'vitest';
import { createNote, serializeNote } from '../../src/core/document/note.js';
import { asRelPath, type RelPath } from '../../src/core/model/index.js';
import { scanNotebook } from '../../src/core/notebook/scan.js';
import { WorkspaceIndex } from '../../src/core/notebook/workspace-index.js';
import { suggestProductivityLayout } from '../../src/core/productivity/layout.js';
import { readProductivityOverview } from '../../src/core/productivity/views.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-30T12:00:00+00:00';
const layout = suggestProductivityLayout('en');

class CountingStorage extends MemoryStorageAdapter {
  readonly reads: string[] = [];

  override async readText(rel: RelPath, opts?: { maxBytes?: number }): Promise<string> {
    this.reads.push(String(rel));
    return super.readText(rel, opts);
  }

  seedNote(path: RelPath, title: string, body: string, extra: Record<string, unknown> = {}): void {
    const note = createNote(title, body, NOW);
    Object.assign(note.metadata, extra);
    this.seedFile(path, serializeNote(note));
  }
}

async function seed(): Promise<{
  storage: CountingStorage;
  pages: Awaited<ReturnType<typeof scanNotebook>>;
}> {
  const storage = new CountingStorage();
  storage.seedNote(asRelPath(layout.inbox), 'Inbox', '- Raw thought\n- [ ] Half task\n');
  storage.seedNote(asRelPath(layout.someday), 'Someday', '- Learn piano\n');
  storage.seedNote(asRelPath(layout.actions), 'Actions', '- [ ] Action #ctx/home\n');
  storage.seedNote(asRelPath(layout.waiting), 'Waiting', '- [ ] Wait\n');
  storage.seedNote(
    asRelPath('Projects/Launch.md'),
    'Launch',
    [
      '# Launch',
      '- [ ] Call Ana #ctx/phone #time/15m #energy/high',
      '- [ ] Wait quote #waiting #follow/2026-12-26',
      '- [ ] Ship #scheduled/2026-12-27',
      '- [ ] Bad token #energy/mega',
      '- [ ] Unannotated',
      '  - [ ] Nested ignored',
      '```',
      '- [ ] Fenced ignored',
      '```'
    ].join('\n'),
    { productivity: { outcome: 'Live', status: 'active' } }
  );
  storage.seedNote(asRelPath('Projects/Broken.md'), 'Broken', '# Broken\n', {
    productivity: 'invalid'
  });
  storage.seedNote(asRelPath('Projects/Idle.md'), 'Idle', '# Idle\n', {
    productivity: { outcome: 'Later', status: 'active' }
  });
  storage.seedNote(asRelPath('Projects/Done.md'), 'Done', '# Done\n- [ ] Old\n', {
    productivity: { outcome: 'Old', status: 'done' }
  });
  storage.seedNote(asRelPath('Largo.md'), 'Largo', `${'palabra sin tareas '.repeat(20_000)}\n`);
  const pages = await scanNotebook(storage);
  return { storage, pages };
}

async function freshOverview(
  storage: CountingStorage,
  pages: Awaited<ReturnType<typeof scanNotebook>>
) {
  return readProductivityOverview(storage, pages, layout, NOW);
}

describe('indexed productivity overview summaries', () => {
  it('matches a fresh full parse while rereading only configured layout notes', async () => {
    const { storage, pages } = await seed();
    const index = new WorkspaceIndex();
    await index.update(storage, pages);
    storage.reads.length = 0;
    const indexed = await readProductivityOverview(storage, pages, layout, NOW, {
      workspaceIndex: index
    });
    expect([...new Set(storage.reads)].sort()).toEqual(
      [layout.inbox, layout.someday, layout.actions, layout.waiting].sort()
    );
    storage.reads.length = 0;
    const fresh = await freshOverview(storage, pages);
    expect(indexed).toEqual(fresh);
    expect(indexed.nextActions.map((action) => action.text)).toEqual([
      'Action',
      'Call Ana',
      'Bad token #energy/mega',
      'Unannotated'
    ]);
    expect(indexed.waiting.map((action) => action.text)).toEqual(['Wait', 'Wait quote']);
    expect(indexed.scheduled.map((action) => action.text)).toEqual(['Ship']);
    expect(indexed.projects.find((project) => project.title === 'Idle')?.stalled).toBe(true);
    expect(
      indexed.diagnostics.some(
        (entry) => entry.path === 'Projects/Launch.md' && entry.token === '#energy/mega'
      )
    ).toBe(true);
    expect(
      indexed.diagnostics.some(
        (entry) => entry.path === 'Projects/Broken.md' && entry.code === 'invalid-project-metadata'
      )
    ).toBe(true);
  });

  it('invalidates summaries after project edits, renames, deletes, and external changes', async () => {
    const { storage, pages } = await seed();
    const index = new WorkspaceIndex();
    await index.update(storage, pages);

    storage.seedNote(
      asRelPath('Projects/Launch.md'),
      'Launch',
      '# Launch\n- [ ] New next action #ctx/office\n- [ ] Later #scheduled/2026-12-31\n',
      { productivity: { outcome: 'Live updated', status: 'active' } }
    );
    await index.update(storage, pages);
    const edited = await readProductivityOverview(storage, pages, layout, NOW, {
      workspaceIndex: index
    });
    expect(edited.nextActions.map((action) => action.text)).toContain('New next action');
    expect(edited.projects.find((project) => project.path === 'Projects/Launch.md')).toMatchObject({
      outcome: 'Live updated',
      openTaskCount: 2,
      nextActionCount: 1,
      scheduledCount: 1
    });
    expect(edited).toEqual(await freshOverview(storage, pages));

    await storage.rename(asRelPath('Projects/Launch.md'), asRelPath('Projects/Renamed.md'));
    const renamedPages = await scanNotebook(storage);
    await index.update(storage, renamedPages);
    const renamed = await readProductivityOverview(storage, renamedPages, layout, NOW, {
      workspaceIndex: index
    });
    expect(renamed.projects.some((project) => project.path === 'Projects/Launch.md')).toBe(false);
    expect(renamed.projects.some((project) => project.path === 'Projects/Renamed.md')).toBe(true);
    expect(renamed).toEqual(await freshOverview(storage, renamedPages));

    await storage.remove(asRelPath('Projects/Renamed.md'));
    const deletedPages = await scanNotebook(storage);
    await index.update(storage, deletedPages);
    const deleted = await readProductivityOverview(storage, deletedPages, layout, NOW, {
      workspaceIndex: index
    });
    expect(deleted.projects.some((project) => project.path === 'Projects/Renamed.md')).toBe(false);
    expect(deleted).toEqual(await freshOverview(storage, deletedPages));
  });
});
