import { describe, expect, it } from 'vitest';
import { NOTE_MIME, parseNote } from '../../src/core/document/note.js';
import { asRelPath, type RelPath } from '../../src/core/model/index.js';
import { scanNotebook } from '../../src/core/notebook/scan.js';
import { WorkspaceIndex } from '../../src/core/notebook/workspace-index.js';
import { collectPendingTasks, completeTask } from '../../src/core/tasks/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-30T12:00:00+00:00';

function note(title: string, body: string): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

class CountingStorage extends MemoryStorageAdapter {
  readonly reads: string[] = [];

  override async readText(rel: RelPath, opts?: { maxBytes?: number }): Promise<string> {
    this.reads.push(String(rel));
    return super.readText(rel, opts);
  }
}

describe('task cache in WorkspaceIndex', () => {
  it('reuses cached task summaries without rereading bodies and invalidates on changes', async () => {
    const storage = new CountingStorage();
    storage.seedFile(
      asRelPath('Plan.md'),
      note('Plan', '- [ ] Buy milk\n- [x] Done\n- [ ] Send letter\n')
    );
    storage.seedFile(
      asRelPath('Code.md'),
      note('Code', '```\n- [ ] not a task\n```\n- [ ] Real\n')
    );
    storage.seedFile(asRelPath('Huge.md'), note('Huge', `${'plain words '.repeat(100_000)}\n`));
    const pages = await scanNotebook(storage);
    const index = new WorkspaceIndex();
    await index.update(storage, pages);
    const reference = await collectPendingTasks(storage, pages);
    storage.reads.length = 0;
    const cached = await collectPendingTasks(storage, pages, { workspaceIndex: index });
    expect(storage.reads).toEqual([]);
    expect(cached).toEqual(reference);
    expect(cached.tasks.map((task) => task.text).sort()).toEqual([
      'Buy milk',
      'Real',
      'Send letter'
    ]);

    storage.seedFile(
      asRelPath('Plan.md'),
      note('Plan', '- [x] Buy milk\n- [ ] New task\n- [ ] Send letter\n')
    );
    await index.update(storage, pages);
    const changed = await collectPendingTasks(storage, pages, { workspaceIndex: index });
    expect(changed.tasks.map((task) => task.text)).toEqual(['Real', 'New task', 'Send letter']);
    const added = changed.tasks.find((task) => task.text === 'New task')!;
    expect(added).toMatchObject({
      noteRelativePath: 'Plan.md',
      noteTitle: 'Plan'
    });
    expect(
      await storage
        .readText(asRelPath('Plan.md'))
        .then((text) =>
          parseNote(text, '', NOW, NOW)?.body.slice(added.markerStart, added.markerEnd)
        )
    ).toBe('[ ]');

    const task = changed.tasks.find((item) => item.text === 'Send letter')!;
    await completeTask(storage, task.noteRelativePath, task.markerStart, task.markerEnd, NOW);
    await index.update(storage, pages);
    const afterComplete = await collectPendingTasks(storage, pages, { workspaceIndex: index });
    expect(afterComplete.tasks.map((item) => item.text)).toEqual(['Real', 'New task']);

    await storage.remove(asRelPath('Plan.md'));
    const afterDeletePages = await scanNotebook(storage);
    await index.update(storage, afterDeletePages);
    const afterDelete = await collectPendingTasks(storage, afterDeletePages, {
      workspaceIndex: index
    });
    expect(afterDelete.tasks.map((item) => item.text)).toEqual(['Real']);
  });

  it('falls back safely for unindexed or malformed notes and honors cancellation', async () => {
    const storage = new CountingStorage();
    storage.seedFile(asRelPath('Good.md'), note('Good', '- [ ] Good task\n'));
    const pages = await scanNotebook(storage);
    const index = new WorkspaceIndex();
    await index.update(storage, pages);
    const malformedPage = {
      name: 'Bad',
      basePath: asRelPath('Bad'),
      hasContentFile: true,
      subpages: []
    };
    storage.seedFile(asRelPath('Bad.md'), '# not a note\n');
    const collected = await collectPendingTasks(storage, [...pages, malformedPage], {
      workspaceIndex: index
    });
    expect(collected.tasks.map((task) => task.text)).toEqual(['Good task']);
    expect(collected.skippedNotes).toEqual([asRelPath('Bad.md')]);
    await expect(
      collectPendingTasks(storage, pages, {
        workspaceIndex: index,
        shouldCancel: () => true
      })
    ).rejects.toThrow('cancelled');
  });
});
