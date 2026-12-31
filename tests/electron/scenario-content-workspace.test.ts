import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME, parseNote } from '../../src/core/document/index.js';
import { defaultAppState, loadAppState, serializeAppState } from '../../src/core/storage/index.js';
import { parseOpenPathArg } from '../../src/electron/main/lifecycle.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];

function tempDir(label = 'workspace'): string {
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

function makeService(base: string): NotebookService {
  const env = {
    XDG_CONFIG_HOME: join(base, 'xdg-config'),
    XDG_STATE_HOME: join(base, 'xdg-state'),
    XDG_DATA_HOME: join(base, 'xdg-data'),
    XDG_CACHE_HOME: join(base, 'xdg-cache')
  };
  const paths = new NodePlatformPaths({ platform: 'linux', env, home: base });
  return new NotebookService({
    registry: new WorkspaceRegistry(),
    paths,
    jobRunner: new InlineJobRunner()
  });
}

function statePathFor(base: string): string {
  return join(base, 'xdg-state', 'cartapacio', 'state.conf');
}

function writeState(
  base: string,
  root: string,
  overrides: Partial<ReturnType<typeof defaultAppState>> = {}
): void {
  const dir = join(base, 'xdg-state', 'cartapacio');
  mkdirSync(dir, { recursive: true });
  const state = { ...defaultAppState(), lastNotebook: root, recentNotebooks: [], ...overrides };
  writeFileSync(statePathFor(base), serializeAppState(state));
}

describe('notebook workspace lifecycle scenarios', () => {
  it('creates only cartapacio.toml and the initial page in an empty folder', async () => {
    const base = tempDir();
    const root = join(base, 'My Notebook');
    mkdirSync(root);
    const service = makeService(base);
    await service.init();
    const result = await service.openNotebookPath(root, 'new');
    expect(readdirSync(root).sort()).toEqual(['cartapacio.toml', 'my-notebook.md']);
    expect(result.snapshot.pageCount).toBe(1);
    expect(result.opened).toMatchObject({
      contentPath: 'my-notebook.md',
      draft: true
    });
    const config = readFileSync(join(root, 'cartapacio.toml'), 'utf8');
    expect(config).toContain('ignored_folders = []');
    expect(config).toContain('[journal]');
    const pageText = readFileSync(join(root, 'my-notebook.md'), 'utf8');
    expect(pageText).toContain(`mime: ${NOTE_MIME}`);
    expect(pageText).toContain('# My notebook');
    expect(readdirSync(root).filter((name) => name.startsWith('.'))).toEqual([]);
  });

  it('opens the configured initial page instead of a namesake page', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(root);
    writeFileSync(join(root, 'Notebook.md'), note('Notebook', '# Notebook namesake\n'));
    writeFileSync(join(root, 'Home.md'), note('Home', '# Home configured\n'));
    writeFileSync(join(root, 'cartapacio.toml'), 'initial_page = "Home.md"\n');
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    expect(opened.opened).toMatchObject({ contentPath: 'Home.md', draft: false });
    expect(opened.snapshot.pages.map((page) => page.basePath).sort()).toEqual(['Home', 'Notebook']);
  });

  it('restores the last notebook and opens its existing or created initial namesake page', async () => {
    const base = tempDir();
    const root = join(base, 'Restored');
    mkdirSync(root);
    writeFileSync(join(root, 'Restored.md'), note('Restored', '# Restored\n'));
    writeFileSync(join(root, 'Other.md'), note('Other', '# Other\n'));
    writeState(base, root);
    const service = makeService(base);
    await service.init();
    const restored = await service.initialView();
    expect(restored?.opened).toMatchObject({ contentPath: 'Restored.md', draft: false });
    expect(restored?.snapshot?.rootName).toBe('Restored');

    const base2 = tempDir();
    const freshRoot = join(base2, 'FreshStart');
    mkdirSync(freshRoot);
    writeFileSync(join(freshRoot, 'Other.md'), note('Other', '# Other\n'));
    writeState(base2, freshRoot);
    const service2 = makeService(base2);
    await service2.init();
    const created = await service2.initialView();
    expect(created?.opened).toMatchObject({ contentPath: 'freshstart.md', draft: true });
    const createdPath = join(freshRoot, 'freshstart.md');
    expect(existsSync(createdPath)).toBe(true);
    const createdText = readFileSync(createdPath, 'utf8');
    expect(createdText).toContain(`mime: ${NOTE_MIME}`);
    const parsed = parseNote(createdText, '', NOW, NOW);
    expect(parsed?.metadata.title).toBeUndefined();
    expect(parsed?.body).toBe('# Freshstart\n');
  });

  it('rejects invalid launch paths and keeps the current notebook active', async () => {
    const base = tempDir();
    const root = join(base, 'Active');
    mkdirSync(root);
    writeFileSync(join(root, 'Active.md'), note('Active', '# Active\n'));
    writeFileSync(join(root, 'Other.md'), note('Other', '# Other\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const before = service.snapshot(ws);

    const notDirectory = join(base, 'not-a-folder.txt');
    writeFileSync(notDirectory, 'plain file');
    const hidden = join(base, '.hidden-notebook');
    mkdirSync(hidden);
    const missing = join(base, 'missing-folder');
    for (const invalid of [missing, notDirectory, hidden]) {
      await expect(service.openNotebookPath(invalid, 'open')).rejects.toThrow();
      expect(service.currentWorkspace()?.record.id).toBe(ws.record.id);
      const current = service.currentWorkspace();
      expect(current).not.toBeNull();
      expect(service.snapshot(current!).pageCount).toBe(before.pageCount);
      expect(service.snapshot(current!).pages.map((page) => page.basePath)).toEqual(
        before.pages.map((page) => page.basePath)
      );
    }
    const page = await service.readPage(ws, 'Active.md');
    expect(page.kind).toBe('content');
  });

  it('keeps last notebook and window-state restoration when launched without a path', async () => {
    const base = tempDir();
    const root = join(base, 'Remembered');
    mkdirSync(root);
    writeFileSync(join(root, 'Remembered.md'), note('Remembered', '# Remembered\n'));
    writeState(base, root, {
      windowWidth: 1280,
      windowHeight: 820,
      maximized: true,
      tocOpen: false
    });
    const launch = parseOpenPathArg(['electron'], base, true);
    expect(launch).toEqual({ kind: 'none' });
    const stateText = readFileSync(statePathFor(base), 'utf8');
    const loaded = loadAppState(stateText);
    expect(loaded).toMatchObject({
      lastNotebook: root,
      windowWidth: 1280,
      windowHeight: 820,
      maximized: true,
      tocOpen: false
    });
    const service = makeService(base);
    await service.init();
    const restored = await service.initialView();
    expect(restored?.opened?.contentPath).toBe('Remembered.md');
    expect(restored?.snapshot?.rootName).toBe('Remembered');
  });

  it('excludes a nested ignored folder configured in cartapacio.toml', async () => {
    const base = tempDir();
    const root = join(base, 'IgnoredNested');
    mkdirSync(join(root, 'Projects', 'Drafts', 'Sub'), { recursive: true });
    writeFileSync(
      join(root, 'cartapacio.toml'),
      'ignored_folders = ["Projects/Drafts"]\ninitial_page = "Projects.md"\n'
    );
    writeFileSync(join(root, 'Projects.md'), note('Projects', '# Projects\n'));
    writeFileSync(join(root, 'Projects', 'Plan.md'), note('Plan', '# Plan\n'));
    writeFileSync(join(root, 'Projects', 'Drafts', 'Hidden.md'), note('Hidden', '# Hidden\n'));
    writeFileSync(join(root, 'Projects', 'Drafts', 'Sub', 'Deep.md'), note('Deep', '# Deep\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    expect(opened.opened?.contentPath).toBe('Projects.md');
    const projects = opened.snapshot.pages.find((page) => page.basePath === 'Projects');
    expect(projects).toBeTruthy();
    expect(projects?.subpages.map((page) => page.name)).toEqual(['Plan']);
    expect(projects?.subpages.some((page) => page.name === 'Drafts')).toBe(false);
    expect(readFileSync(join(root, 'Projects', 'Drafts', 'Hidden.md'), 'utf8')).toContain('Hidden');
  });
});
