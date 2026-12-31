import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-30T12:00:00+00:00';
const temps: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'cartapacio-task-cache-'));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body: string): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

function makeService(base: string): NotebookService {
  const env = {
    XDG_CONFIG_HOME: join(base, 'xdg-config'),
    XDG_STATE_HOME: join(base, 'xdg-state'),
    XDG_DATA_HOME: join(base, 'xdg-data'),
    XDG_CACHE_HOME: join(base, 'xdg-cache')
  };
  return new NotebookService({
    registry: new WorkspaceRegistry(),
    paths: new NodePlatformPaths({ platform: 'linux', env, home: base }),
    jobRunner: new InlineJobRunner(),
    persistGuiState: false
  });
}

describe('service workspace task cache', () => {
  it('updates pending tasks after external edits, saves, and completion', async () => {
    const base = tempDir();
    const root = join(base, 'Tasks');
    mkdirSync(root);
    writeFileSync(join(root, 'Tasks.md'), note('Tasks', '# Tasks\n'));
    writeFileSync(join(root, 'Plan.md'), note('Plan', '- [ ] First task\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    expect((await service.collectTasks(ws)).tasks.map((task) => task.text)).toEqual(['First task']);
    writeFileSync(join(root, 'Plan.md'), note('Plan', '- [ ] External task\n'));
    expect((await service.collectTasks(ws)).tasks.map((task) => task.text)).toEqual([
      'External task'
    ]);

    const read = await service.readPage(ws, 'Plan.md');
    if (read.kind !== 'content') throw new Error('expected content');
    expect(
      (
        await service.savePage(ws, {
          contentPath: 'Plan.md',
          title: 'Plan',
          body: '# Plan\n\n- [ ] Saved task\n',
          baseline: read.baseline
        })
      ).status
    ).toBe('saved');
    const afterSave = await service.collectTasks(ws);
    expect(afterSave.tasks.map((task) => task.text)).toEqual(['Saved task']);
    const task = afterSave.tasks[0]!;
    await service.completeTask(ws, String(task.noteRelativePath), task.markerStart, task.markerEnd);
    expect(await service.collectTasks(ws)).toMatchObject({ tasks: [] });
  });
});
