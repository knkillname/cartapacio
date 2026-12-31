import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import type { FileChange, WorkspaceId } from '../../src/core/model/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService, type ServiceWatcher } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];

function tempDir(label = 'performance'): string {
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

class FakeWatcher implements ServiceWatcher {
  readonly available = true;
  private callback: ((batch: FileChange[]) => void) | null = null;
  private errorCallback: ((error: Error) => void) | null = null;

  registerWorkspace(): void {}
  watch(
    _workspaceId: WorkspaceId,
    onChange: (batch: FileChange[]) => void,
    onError?: (error: Error) => void
  ): () => void {
    this.callback = onChange;
    this.errorCallback = onError ?? null;
    return () => {
      this.callback = null;
      this.errorCallback = null;
    };
  }
  suppress(): void {}

  trigger(): void {
    this.callback?.([]);
  }

  triggerError(message = 'watcher overflow'): void {
    this.errorCallback?.(new Error(message));
  }
}

function installService(
  base: string,
  watcher?: FakeWatcher,
  events: { type: string; data: unknown }[] = []
): NotebookService {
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
    jobRunner: new InlineJobRunner(),
    ...(watcher ? { watcher } : {}),
    emit: (type, data) => events.push({ type, data })
  });
}

async function waitFor(predicate: () => boolean, timeoutMs = 1500): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error('Timed out waiting for event');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function tree(root: string): Record<string, string> {
  const entries: Record<string, string> = {};
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    )) {
      const full = join(dir, entry.name);
      const rel = relative(root, full).split('\\').join('/');
      if (entry.isDirectory()) {
        entries[`${rel}/`] = '<dir>';
        walk(full);
      } else {
        entries[rel] = `${statSync(full).mtimeMs}|${readFileSync(full, 'utf8')}`;
      }
    }
  };
  walk(root);
  return entries;
}

describe('notebook performance safety scenarios', () => {
  it('reports a background refresh failure and keeps the previous notebook snapshot usable', async () => {
    const base = tempDir();
    const root = join(base, 'Performance');
    mkdirSync(root);
    writeFileSync(join(root, 'Performance.md'), note('Performance', '# Performance\n'));
    writeFileSync(join(root, 'Other.md'), note('Other', '# Other\n'));
    const watcher = new FakeWatcher();
    const events: { type: string; data: unknown }[] = [];
    const service = installService(base, watcher, events);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const before = service.snapshot(ws);
    expect(before.pageCount).toBe(2);

    const moved = `${root}-moved`;
    renameSync(root, moved);
    watcher.trigger();
    await waitFor(() => events.some((event) => event.type === 'toast:error'));
    const errorEvent = events.find((event) => event.type === 'toast:error');
    expect((errorEvent?.data as { message?: string }).message).toBeTruthy();
    expect(ws.pages.map((page) => page.name)).toEqual(['Other', 'Performance']);
    expect(service.currentWorkspace()?.record.id).toBe(ws.record.id);
    const after = service.snapshot(ws);
    expect(after.pageCount).toBe(before.pageCount);
    expect(after.generation).toBe(before.generation);
    expect(after.pages.map((page) => page.basePath)).toEqual(
      before.pages.map((page) => page.basePath)
    );

    renameSync(moved, root);
    const page = await service.readPage(ws, 'Performance.md');
    expect(page.kind).toBe('content');
    watcher.trigger();
    await waitFor(() => events.some((event) => event.type === 'notebook:changed'));
    expect(service.snapshot(ws).generation).toBeGreaterThan(before.generation);
  });

  it('coalesces watcher overflow errors into a full reconcile and keeps later batches working', async () => {
    const base = tempDir();
    const root = join(base, 'Recovery');
    mkdirSync(root);
    writeFileSync(join(root, 'Recovery.md'), note('Recovery', '# Recovery\n'));
    const watcher = new FakeWatcher();
    const events: { type: string; data: unknown }[] = [];
    const service = installService(base, watcher, events);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const before = service.snapshot(ws).generation;

    writeFileSync(join(root, 'Recovered.md'), note('Recovered', '# Recovered\n'));
    watcher.triggerError('overflow');
    watcher.triggerError('overflow');
    await waitFor(() => events.some((event) => event.type === 'notebook:changed'));
    await new Promise((resolve) => setTimeout(resolve, 80));
    const afterRecovery = service.snapshot(ws);
    expect(afterRecovery.generation).toBe(before + 1);
    expect(afterRecovery.pages.map((page) => page.basePath)).toContain('Recovered');
    expect(events.filter((event) => event.type === 'notebook:changed')).toHaveLength(1);

    writeFileSync(join(root, 'Later.md'), note('Later', '# Later\n'));
    watcher.trigger();
    await waitFor(() => service.snapshot(ws).generation === afterRecovery.generation + 1);
    expect(service.snapshot(ws).pages.map((page) => page.basePath)).toContain('Later');
  });

  it('drops queued overflow recovery after the workspace is disposed', async () => {
    const base = tempDir();
    const root = join(base, 'Disposed');
    mkdirSync(root);
    writeFileSync(join(root, 'Disposed.md'), note('Disposed', '# Disposed\n'));
    const watcher = new FakeWatcher();
    const events: { type: string; data: unknown }[] = [];
    const service = installService(base, watcher, events);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const generation = ws.generation;
    watcher.triggerError('overflow');
    service.close(ws);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(events).toEqual([]);
    expect(ws.generation).toBe(generation);
  });

  it('skips rewriting the cache snapshot on a no-op refresh', async () => {
    const base = tempDir();
    const root = join(base, 'Stable');
    mkdirSync(root);
    writeFileSync(join(root, 'Stable.md'), note('Stable', '# Stable\n\nbody\n'));
    const service = installService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const indexDir = join(base, 'xdg-cache', 'cartapacio', 'index');
    await waitFor(() => existsSync(indexDir) && readdirSync(indexDir).length > 0);
    const file = join(indexDir, readdirSync(indexDir)[0]!);
    const before = statSync(file).mtimeMs;
    await new Promise((resolve) => setTimeout(resolve, 40));
    await service.refresh(ws);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(statSync(file).mtimeMs).toBe(before);
  });

  it('persists a cache snapshot when a refresh only removes a note', async () => {
    const base = tempDir();
    const root = join(base, 'Removal');
    mkdirSync(root);
    writeFileSync(join(root, 'Kept.md'), note('Kept', '# Kept\n'));
    writeFileSync(join(root, 'Gone.md'), note('Gone', '# Gone\n'));
    const service = installService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const indexDir = join(base, 'xdg-cache', 'cartapacio', 'index');
    await waitFor(() => existsSync(indexDir) && readdirSync(indexDir).length > 0);
    rmSync(join(root, 'Gone.md'));
    await service.refresh(ws);
    await waitFor(
      () => !readFileSync(join(indexDir, readdirSync(indexDir)[0]!), 'utf8').includes('Gone')
    );
    const pages = service.snapshot(ws).pages.map((page) => page.basePath);
    expect(pages).toContain('Kept');
    expect(pages).not.toContain('Gone');
  });

  it('never writes cache, index, or manifest files inside the notebook folder', async () => {
    const base = tempDir();
    const root = join(base, 'CacheNotebook');
    mkdirSync(root);
    writeFileSync(
      join(root, 'CacheNotebook.md'),
      note('CacheNotebook', '# CacheNotebook\n\nbody word\n')
    );
    writeFileSync(join(root, 'Other.md'), note('Other', '# Other\n\nsearch body\n'));
    const before = tree(root);
    const service = installService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    const refreshed = await service.refresh(ws);
    expect(refreshed.pageCount).toBe(2);
    await service.collectTasks(ws);
    let done: (() => void) | null = null;
    const finished = new Promise<void>((resolve) => {
      done = resolve;
    });
    service.startSearch(ws, 'search-performance', 'body', 1, {
      onBatch: () => undefined,
      onDone: () => done?.(),
      registerCancel: () => undefined
    });
    await finished;
    expect(tree(root)).toEqual(before);
    expect(readdirSync(root).sort()).toEqual(['CacheNotebook.md', 'Other.md']);
  });
});
