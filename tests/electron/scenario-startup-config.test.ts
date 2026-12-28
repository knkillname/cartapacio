import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';
import { NodeStorageAdapter } from '../../src/electron/main/adapters/node-storage.js';
import { defaultAppState, serializeAppState } from '../../src/core/storage/index.js';

const temps: string[] = [];
function tempDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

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

describe('startup configuration failure scenarios', () => {
  it('continues opening a new notebook when default configuration creation fails', async () => {
    const base = tempDir('config-failure');
    const root = join(base, 'New Notebook');
    mkdirSync(root);
    const original = NodeStorageAdapter.prototype.writeExclusive;
    vi.spyOn(NodeStorageAdapter.prototype, 'writeExclusive').mockImplementation(function (
      this: NodeStorageAdapter,
      rel,
      bytes,
      opts
    ) {
      if (String(rel) === 'cartapacio.toml') {
        return Promise.reject(new Error('simulated configuration write failure'));
      }
      return original.call(this, rel, bytes, opts);
    });
    const service = makeService(base);
    await service.init();
    const result = await service.openNotebookPath(root, 'new');
    expect(result.notices).toContain('default-config-failed');
    expect(result.snapshot.pageCount).toBe(1);
    expect(result.opened?.contentPath).toBe('new-notebook.md');
    expect(existsSync(join(root, 'cartapacio.toml'))).toBe(false);
    expect(existsSync(join(root, 'new-notebook.md'))).toBe(true);
  });

  it('keeps headless initialView null and leaves GUI state untouched for a missing notebook', async () => {
    const base = tempDir('headless-missing');
    const env = {
      XDG_CONFIG_HOME: join(base, 'xdg-config'),
      XDG_STATE_HOME: join(base, 'xdg-state'),
      XDG_DATA_HOME: join(base, 'xdg-data'),
      XDG_CACHE_HOME: join(base, 'xdg-cache')
    };
    const stateDir = join(base, 'xdg-state', 'cartapacio');
    mkdirSync(stateDir, { recursive: true });
    const stateFile = join(stateDir, 'state.conf');
    const original = serializeAppState({
      ...defaultAppState(),
      lastNotebook: join(base, 'Gone'),
      recentNotebooks: []
    });
    writeFileSync(stateFile, original);
    const service = new NotebookService({
      registry: new WorkspaceRegistry(),
      paths: new NodePlatformPaths({ platform: 'linux', env, home: base }),
      jobRunner: new InlineJobRunner(),
      persistGuiState: false
    });
    await service.init();
    expect(await service.initialView()).toBeNull();
    expect(readFileSync(stateFile, 'utf8')).toBe(original);
  });

  it('reports last-notebook-unavailable when the remembered notebook is missing or unreadable', async () => {
    const base = tempDir('last-notebook');
    const root = join(base, 'Remembered');
    mkdirSync(root);
    const first = makeService(base);
    await first.init();
    await first.openNotebookPath(root, 'open');
    rmSync(root, { recursive: true, force: true });
    const second = makeService(base);
    await second.init();
    const missing = await second.initialView();
    expect(missing).toEqual({
      snapshot: null,
      opened: null,
      notices: ['last-notebook-unavailable']
    });
    expect(existsSync(root)).toBe(false);

    const thirdBase = tempDir('last-notebook-unreadable');
    const unreadable = join(thirdBase, 'Remembered');
    mkdirSync(unreadable);
    const third = makeService(thirdBase);
    await third.init();
    await third.openNotebookPath(unreadable, 'open');
    rmSync(unreadable, { recursive: true, force: true });
    writeFileSync(unreadable, 'not a folder');
    const fourth = makeService(thirdBase);
    await fourth.init();
    const unreadableResult = await fourth.initialView();
    expect(unreadableResult).toEqual({
      snapshot: null,
      opened: null,
      notices: ['last-notebook-unavailable']
    });
    expect(readFileSync(unreadable, 'utf8')).toBe('not a folder');
  });
});
