import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';
import { ProductivityService } from '../../src/electron/main/productivity/service.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];
function tempDir(label = 'caps-productivity'): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body = `# ${title}\n`): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

const baseLayout = {
  inbox: 'Productivity/Inbox.md',
  actions: 'Productivity/Actions.md',
  waiting: 'Productivity/Waiting.md',
  someday: 'Productivity/Someday.md',
  projectsFolder: 'Projects'
};

describe('configurable productivity layout scenarios', () => {
  it('uses new paths after repointing while leaving every note at the previous location untouched', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(root);
    writeFileSync(join(root, 'Page.md'), note('Page'));
    const paths = new NodePlatformPaths({
      platform: 'linux',
      env: {
        XDG_CONFIG_HOME: join(base, 'xdg-config'),
        XDG_STATE_HOME: join(base, 'xdg-state'),
        XDG_DATA_HOME: join(base, 'xdg-data'),
        XDG_CACHE_HOME: join(base, 'xdg-cache')
      },
      home: base
    });
    const service = new NotebookService({
      registry: new WorkspaceRegistry(),
      paths,
      jobRunner: new InlineJobRunner()
    });
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const productivity = new ProductivityService(paths, service);

    await productivity.saveLayout(ws, baseLayout);
    await productivity.capture(ws, 'Initial idea');
    const oldInboxPath = join(root, baseLayout.inbox);
    let overview = await productivity.overview(ws);
    const firstItem = overview.inbox[0]!;
    const firstProject = await productivity.clarify(
      ws,
      {
        notePath: firstItem.notePath,
        blockStart: firstItem.blockStart,
        blockEnd: firstItem.blockEnd,
        blockText: firstItem.blockText,
        text: firstItem.text
      },
      { kind: 'project', text: 'Initial idea', title: 'Initial Project', outcome: 'First outcome' }
    );
    const oldProjectPath = join(root, firstProject.result.projectPath!);
    const oldInboxBefore = readFileSync(oldInboxPath, 'utf8');
    const oldProjectBefore = readFileSync(oldProjectPath, 'utf8');

    const repointed = {
      ...baseLayout,
      inbox: 'Productivity/New Inbox.md',
      projectsFolder: 'NewProjects'
    };
    await productivity.saveLayout(ws, repointed);

    expect(readFileSync(oldInboxPath, 'utf8')).toBe(oldInboxBefore);
    expect(readFileSync(oldProjectPath, 'utf8')).toBe(oldProjectBefore);
    await productivity.capture(ws, 'Later idea');
    const newInboxPath = join(root, repointed.inbox);
    expect(existsSync(newInboxPath)).toBe(true);
    expect(readFileSync(newInboxPath, 'utf8')).toContain('- Later idea');
    expect(readFileSync(oldInboxPath, 'utf8')).toBe(oldInboxBefore);
    expect(readFileSync(oldProjectPath, 'utf8')).toBe(oldProjectBefore);

    overview = await productivity.overview(ws);
    expect(overview.inbox.map((item) => item.text)).toEqual(['Later idea']);
    const laterItem = overview.inbox[0]!;
    const secondProject = await productivity.clarify(
      ws,
      {
        notePath: laterItem.notePath,
        blockStart: laterItem.blockStart,
        blockEnd: laterItem.blockEnd,
        blockText: laterItem.blockText,
        text: laterItem.text
      },
      { kind: 'project', text: 'Later idea', title: 'Second Project', outcome: 'Later outcome' }
    );
    expect(secondProject.result.projectPath).toMatch(/^NewProjects\//u);
    expect(existsSync(join(root, secondProject.result.projectPath!))).toBe(true);
    expect(readFileSync(oldProjectPath, 'utf8')).toBe(oldProjectBefore);
    expect(readFileSync(oldInboxPath, 'utf8')).toBe(oldInboxBefore);
  });
});
