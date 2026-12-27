import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-27T00:00:00+00:00';
const temps: string[] = [];
function tempDir(label = 'mcp-service'): string {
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

function makeHeadlessService(base: string): { service: NotebookService; stateFile: string } {
  const env = {
    XDG_CONFIG_HOME: join(base, 'xdg-config'),
    XDG_STATE_HOME: join(base, 'xdg-state'),
    XDG_DATA_HOME: join(base, 'xdg-data'),
    XDG_CACHE_HOME: join(base, 'xdg-cache')
  };
  const paths = new NodePlatformPaths({ platform: 'linux', env, home: base });
  return {
    service: new NotebookService({
      registry: new WorkspaceRegistry(),
      paths,
      jobRunner: new InlineJobRunner(),
      persistGuiState: false
    }),
    stateFile: join(base, 'xdg-state', 'cartapacio', 'state.conf')
  };
}

describe('headless NotebookService workspaces', () => {
  it('keeps multiple authorized workspaces active without touching GUI state or creating pages', async () => {
    const base = tempDir();
    const first = join(base, 'First');
    const second = join(base, 'Second');
    mkdirSync(first);
    mkdirSync(second);
    writeFileSync(join(first, 'Alpha.md'), note('Alpha', '# Alpha\n\nFirst body\n'));
    writeFileSync(join(second, 'Beta.md'), note('Beta', '# Beta\n\nSecond body\n'));
    const { service, stateFile } = makeHeadlessService(base);
    await service.init();
    const openedFirst = await service.openNotebookPath(first, 'open');
    const openedSecond = await service.openNotebookPath(second, 'open');
    expect(openedFirst.opened).toBeNull();
    expect(openedSecond.opened).toBeNull();
    expect(openedFirst.snapshot.workspaceId).not.toBe(openedSecond.snapshot.workspaceId);
    const wsFirst = service.requireWorkspace(openedFirst.snapshot.workspaceId);
    const wsSecond = service.requireWorkspace(openedSecond.snapshot.workspaceId);
    expect(service.snapshot(wsFirst).rootName).toBe('First');
    expect(service.snapshot(wsSecond).rootName).toBe('Second');
    const page = await service.readPage(wsFirst, 'Alpha.md');
    expect(page.kind).toBe('content');
    if (page.kind !== 'content') return;
    const saved = await service.savePage(wsFirst, {
      contentPath: 'Alpha.md',
      title: 'Alpha',
      body: '# Alpha\n\nUpdated headless body\n',
      baseline: page.baseline
    });
    expect(saved.status).toBe('saved');
    expect(readFileSync(join(first, 'Alpha.md'), 'utf8')).toContain('Updated headless body');
    expect(existsSync(join(first, 'First.md'))).toBe(false);
    expect(existsSync(join(second, 'Second.md'))).toBe(false);
    expect(existsSync(stateFile)).toBe(false);
    expect(await service.listRecent()).toEqual([]);
  });

  it('preserves GUI current-workspace behavior when persistGuiState is enabled', async () => {
    const base = tempDir();
    const first = join(base, 'First');
    const second = join(base, 'Second');
    mkdirSync(first);
    mkdirSync(second);
    writeFileSync(join(first, 'First.md'), note('First'));
    writeFileSync(join(second, 'Second.md'), note('Second'));
    const env = {
      XDG_CONFIG_HOME: join(base, 'xdg-config'),
      XDG_STATE_HOME: join(base, 'xdg-state'),
      XDG_DATA_HOME: join(base, 'xdg-data'),
      XDG_CACHE_HOME: join(base, 'xdg-cache')
    };
    const service = new NotebookService({
      registry: new WorkspaceRegistry(),
      paths: new NodePlatformPaths({ platform: 'linux', env, home: base }),
      jobRunner: new InlineJobRunner()
    });
    await service.init();
    const one = await service.openNotebookPath(first, 'open');
    const two = await service.openNotebookPath(second, 'open');
    expect(() => service.requireWorkspace(one.snapshot.workspaceId)).toThrow();
    expect(service.requireWorkspace(two.snapshot.workspaceId)).toBeTruthy();
    expect(service.currentWorkspace()?.record.id).toBe(two.snapshot.workspaceId);
  });
});
