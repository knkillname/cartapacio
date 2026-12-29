import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];

function tempDir(label = 'workspace'): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `cartapacio-${label}-`)));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body = `# ${title}\n`): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

function makeService(base: string): NotebookService {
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
  return new NotebookService({
    registry: new WorkspaceRegistry(),
    paths,
    jobRunner: new InlineJobRunner()
  });
}

describe('workspace and configuration service scenarios', () => {
  it('creates the configuration file on the first settings change in an existing notebook', async () => {
    const base = tempDir();
    const root = join(base, 'Existing');
    mkdirSync(root);
    writeFileSync(join(root, 'Existing.md'), note('Existing'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    expect(existsSync(join(root, 'cartapacio.toml'))).toBe(false);
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const updated = await service.updateConfig(ws, {
      kind: 'set-capability-override',
      id: 'mermaid',
      enabled: false
    });
    expect(updated.changed).toBe(true);
    expect(existsSync(join(root, 'cartapacio.toml'))).toBe(true);
    const configText = readFileSync(join(root, 'cartapacio.toml'), 'utf8');
    expect(configText).toContain('mermaid = false');
    expect(updated.config.capabilityOverrides).toEqual({ mermaid: false });
    expect(updated.config.activeFeatures).not.toContain('mermaid');
  });

  it('preserves an existing configuration when creating a new notebook', async () => {
    const base = tempDir();
    const root = join(base, 'New Notebook');
    mkdirSync(root);
    const existingConfig =
      '# manual configuration\nignored_folders = []\n[journal]\nfolder = "Diario"\n';
    writeFileSync(join(root, 'cartapacio.toml'), existingConfig);
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'new');
    expect(readFileSync(join(root, 'cartapacio.toml'), 'utf8')).toBe(existingConfig);
    expect(opened.snapshot.config.journalFolder).toBe('Diario');
    expect(opened.opened?.contentPath).toBe('new-notebook.md');
    expect(existsSync(join(root, 'new-notebook.md'))).toBe(true);
  });

  it('reopens the last notebook and keeps the saved window state outside notebooks', async () => {
    const base = tempDir();
    const root = join(base, 'Remembered');
    mkdirSync(root);
    writeFileSync(join(root, 'Remembered.md'), note('Remembered'));
    const first = makeService(base);
    await first.init();
    const opened = await first.openNotebookPath(root, 'open');
    expect(opened.opened?.contentPath).toBe('Remembered.md');
    const state = await first.readState();
    state.windowWidth = 1400;
    state.windowHeight = 900;
    state.maximized = true;
    await first.writeState(state);

    const second = makeService(base);
    await second.init();
    const restored = await second.initialView();
    expect(restored?.snapshot?.rootName).toBe('Remembered');
    expect(restored?.opened).toEqual({
      basePath: 'Remembered',
      contentPath: 'Remembered.md',
      draft: false
    });
    const restoredState = await second.readState();
    expect(restoredState.windowWidth).toBe(1400);
    expect(restoredState.windowHeight).toBe(900);
    expect(restoredState.maximized).toBe(true);
    expect(restoredState.lastNotebook).toBe(root);
  });

  it('does not create state or configuration files inside the notebook folder', async () => {
    const base = tempDir();
    const root = join(base, 'Untouched');
    mkdirSync(root);
    writeFileSync(join(root, 'Untouched.md'), note('Untouched'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const state = await service.readState();
    state.windowWidth = 1200;
    state.windowHeight = 760;
    await service.writeState(state);
    expect(readdirSync(root).sort()).toEqual(['Untouched.md']);
    expect(existsSync(join(root, 'cartapacio.toml'))).toBe(false);
    expect(existsSync(join(base, 'xdg-state', 'cartapacio', 'state.conf'))).toBe(true);
    expect(opened.snapshot.pageCount).toBe(1);
  });

  it('prunes missing recent notebooks while keeping available ones', async () => {
    const base = tempDir();
    const firstRoot = join(base, 'First');
    const secondRoot = join(base, 'Second');
    mkdirSync(firstRoot);
    mkdirSync(secondRoot);
    writeFileSync(join(firstRoot, 'First.md'), note('First'));
    writeFileSync(join(secondRoot, 'Second.md'), note('Second'));
    const service = makeService(base);
    await service.init();
    await service.openNotebookPath(firstRoot, 'open');
    await service.openNotebookPath(secondRoot, 'open');
    expect((await service.listRecent()).map((entry) => entry.name)).toEqual(['Second', 'First']);
    rmSync(firstRoot, { recursive: true, force: true });
    expect((await service.listRecent()).map((entry) => entry.name)).toEqual(['Second']);
  });

  it('falls back to the configured initial page when the remembered page is missing or ignored', async () => {
    const missingBase = tempDir('missing-last');
    const missingRoot = join(missingBase, 'Notebook');
    mkdirSync(missingRoot);
    writeFileSync(join(missingRoot, 'Home.md'), note('Home'));
    writeFileSync(join(missingRoot, 'Last.md'), note('Last'));
    writeFileSync(join(missingRoot, 'cartapacio.toml'), 'initial_page = "Home.md"\n');
    const first = makeService(missingBase);
    await first.init();
    const firstOpen = await first.openNotebookPath(missingRoot, 'open');
    const firstWs = first.requireWorkspace(firstOpen.snapshot.workspaceId);
    await first.readPage(firstWs, 'Last.md');
    unlinkSync(join(missingRoot, 'Last.md'));
    const second = makeService(missingBase);
    await second.init();
    const reopened = await second.initialView();
    expect(reopened?.opened).toEqual({
      basePath: 'Home',
      contentPath: 'Home.md',
      draft: false
    });
    expect(existsSync(join(missingRoot, 'Last.md'))).toBe(false);

    const ignoredBase = tempDir('ignored-last');
    const ignoredRoot = join(ignoredBase, 'Notebook');
    mkdirSync(join(ignoredRoot, 'Archive'), { recursive: true });
    writeFileSync(join(ignoredRoot, 'Home.md'), note('Home'));
    writeFileSync(join(ignoredRoot, 'Archive', 'Page.md'), note('Page'));
    writeFileSync(join(ignoredRoot, 'cartapacio.toml'), 'initial_page = "Home.md"\n');
    const ignoredFirst = makeService(ignoredBase);
    await ignoredFirst.init();
    const ignoredOpen = await ignoredFirst.openNotebookPath(ignoredRoot, 'open');
    const ignoredWs = ignoredFirst.requireWorkspace(ignoredOpen.snapshot.workspaceId);
    await ignoredFirst.readPage(ignoredWs, 'Archive/Page.md');
    writeFileSync(
      join(ignoredRoot, 'cartapacio.toml'),
      'initial_page = "Home.md"\nignored_folders = ["Archive"]\n'
    );
    const ignoredSecond = makeService(ignoredBase);
    await ignoredSecond.init();
    const ignoredReopened = await ignoredSecond.initialView();
    expect(ignoredReopened?.opened).toEqual({
      basePath: 'Home',
      contentPath: 'Home.md',
      draft: false
    });
    expect(readFileSync(join(ignoredRoot, 'Archive', 'Page.md'), 'utf8')).toContain('Page');
  });
});
