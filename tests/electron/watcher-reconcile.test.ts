import { EventEmitter } from 'node:events';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
  type watch
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { asRelPath, asWorkspaceId } from '../../src/core/model/index.js';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { reconcileNotebook } from '../../src/core/notebook/reconcile.js';
import { scanNotebook } from '../../src/core/notebook/scan.js';
import { createScanMetadataCache } from '../../src/electron/main/notebook/scan-cache.js';
import { NodeFileWatcher } from '../../src/electron/main/adapters/node-watcher.js';
import { NodeStorageAdapter } from '../../src/electron/main/adapters/node-storage.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cartapacio-watch-')));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body: string): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe('NodeFileWatcher and reconcile', () => {
  it('emits debounced batches for external create/change/delete and ignores hidden/temp files', async () => {
    const root = tempDir();
    const workspace = asWorkspaceId('ws-1');
    const watcher = new NodeFileWatcher({ debounceMs: 50 });
    watcher.registerWorkspace(workspace, root);
    const batches: { path: string; kind: string }[][] = [];
    const stop = watcher.watch(workspace, (batch) => {
      batches.push(batch.map((change) => ({ path: change.path, kind: change.kind })));
    });
    await new Promise((resolve) => setTimeout(resolve, 50));

    writeFileSync(join(root, 'Page.md'), note('Page', '# Page'));
    await waitFor(() => batches.length >= 1);
    expect(batches.flat()).toContainEqual({ path: 'Page.md', kind: 'created' });

    appendFileSync(join(root, 'Page.md'), '\nupdated');
    await waitFor(() => batches.flat().some((event) => event.kind === 'changed'));
    expect(batches.flat()).toContainEqual({ path: 'Page.md', kind: 'changed' });

    rmSync(join(root, 'Page.md'));
    await waitFor(() => batches.flat().some((event) => event.kind === 'deleted'));
    expect(batches.flat()).toContainEqual({ path: 'Page.md', kind: 'deleted' });

    const beforeHidden = batches.length;
    writeFileSync(join(root, '.hidden.md'), 'hidden');
    writeFileSync(join(root, '.temp.tmp-1'), 'temp');
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(batches.length).toBe(beforeHidden);
    stop();
  });

  it('suppresses own-write echoes for matching paths and stops emitting after unsubscribe', async () => {
    const root = tempDir();
    const workspace = asWorkspaceId('ws-2');
    const watcher = new NodeFileWatcher({ debounceMs: 50, suppressMs: 500 });
    watcher.registerWorkspace(workspace, root);
    const events: string[] = [];
    const stop = watcher.watch(workspace, (batch) => {
      for (const change of batch) events.push(`${change.kind}:${change.path}`);
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
    watcher.suppress(workspace, 'Own.md');
    writeFileSync(join(root, 'Own.md'), 'own');
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(events).not.toContain('created:Own.md');
    writeFileSync(join(root, 'External.md'), 'external');
    await waitFor(() => events.some((event) => event.endsWith(':External.md')));
    stop();
    const count = events.length;
    writeFileSync(join(root, 'AfterStop.md'), 'after');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(events.length).toBe(count);
  });

  it('forwards watcher errors and unavailable events to subscribers and still emits later batches', async () => {
    const root = tempDir();
    const workspace = asWorkspaceId('ws-overflow');
    const fakeWatchers: (EventEmitter & { close: () => void })[] = [];
    const listeners: ((event: string, filename: string | null) => void)[] = [];
    const watchImpl = ((
      _dir: string,
      callback: (event: string, filename: string | null) => void
    ) => {
      listeners.push(callback);
      const fake = new EventEmitter() as EventEmitter & { close: () => void };
      fake.close = () => undefined;
      fakeWatchers.push(fake);
      return fake;
    }) as unknown as typeof watch;
    const errors: string[] = [];
    const batches: string[][] = [];
    const watcher = new NodeFileWatcher({ debounceMs: 20, watchImpl });
    watcher.registerWorkspace(workspace, root);
    const stop = watcher.watch(
      workspace,
      (batch) => batches.push(batch.map((change) => `${change.kind}:${change.path}`)),
      (error) => errors.push(error.message)
    );
    await waitFor(() => fakeWatchers.length > 0);
    fakeWatchers[0]!.emit('error', new Error('inotify overflow'));
    const listener = listeners[0];
    if (!listener) throw new Error('watch listener was not registered');
    listener('rename', null);
    expect(errors).toEqual(['inotify overflow', 'File watcher events are unavailable']);

    writeFileSync(join(root, 'AfterRecovery.md'), note('AfterRecovery', '# AfterRecovery'));
    listener('rename', 'AfterRecovery.md');
    await waitFor(() => batches.length >= 1);
    expect(batches.flat()).toContain('created:AfterRecovery.md');
    stop();
  });

  it('uses one recursive watcher when supported and falls back per directory when unavailable', async () => {
    const root = tempDir();
    mkdirSync(join(root, 'One', 'Two'), { recursive: true });
    writeFileSync(join(root, 'Root.md'), note('Root', '# Root'));
    writeFileSync(join(root, 'One', 'Child.md'), note('Child', '# Child'));
    const workspace = asWorkspaceId('ws-recursive');
    const calls: { dir: string; recursive?: boolean | undefined }[] = [];
    const makeFake = () => {
      const fake = new EventEmitter() as EventEmitter & { close: () => void };
      fake.close = () => undefined;
      return fake;
    };
    const recursiveWatch = ((
      dir: string,
      _callback: (event: string, filename: string | null) => void,
      options?: { recursive?: boolean }
    ) => {
      calls.push({ dir, recursive: options?.recursive });
      return makeFake();
    }) as unknown as typeof watch;
    const recursive = new NodeFileWatcher({ watchImpl: recursiveWatch });
    recursive.registerWorkspace(workspace, root);
    const stopRecursive = recursive.watch(workspace, () => undefined);
    expect(calls).toEqual([{ dir: root, recursive: true }]);
    stopRecursive();

    const fallbackCalls: { dir: string; recursive?: boolean | undefined }[] = [];
    const failingRecursive = ((
      dir: string,
      _callback: (event: string, filename: string | null) => void,
      options?: { recursive?: boolean }
    ) => {
      if (options?.recursive)
        throw Object.assign(new Error('recursive unsupported'), { code: 'ENOSYS' });
      fallbackCalls.push({ dir, recursive: options?.recursive });
      return makeFake();
    }) as unknown as typeof watch;
    const fallback = new NodeFileWatcher({ watchImpl: failingRecursive });
    fallback.registerWorkspace(workspace, root);
    const stopFallback = fallback.watch(workspace, () => undefined);
    expect(fallbackCalls.map((call) => call.recursive)).toEqual([undefined, undefined, undefined]);
    expect(fallbackCalls.map((call) => call.dir).sort()).toEqual(
      [root, join(root, 'One'), join(root, 'One', 'Two')].sort()
    );
    stopFallback();
  });

  it('reuses scan metadata only until path, size, or mtime changes', async () => {
    const root = tempDir();
    const storage = new NodeStorageAdapter(root);
    await storage.writeExclusive(
      asRelPath('Note.md'),
      new TextEncoder().encode(note('Note', 'body')),
      { createParents: true }
    );
    const cache = createScanMetadataCache();
    await scanNotebook(storage, [], { cache });
    let reads = 0;
    const originalRead = storage.readText.bind(storage);
    storage.readText = async (rel, opts) => {
      reads += 1;
      return originalRead(rel, opts);
    };
    await scanNotebook(storage, [], { cache });
    expect(reads).toBe(0);
    writeFileSync(join(root, 'Note.md'), note('Note', 'body changed'));
    await scanNotebook(storage, [], { cache });
    expect(reads).toBe(1);
  });

  it('reconciles external edits into page tree and index with reuse and invalidation counts', async () => {
    const root = tempDir();
    const storage = new NodeStorageAdapter(root);
    mkdirSync(join(root, 'Projects'));
    await storage.writeExclusive(
      asRelPath('Plan.md'),
      new TextEncoder().encode(note('Plan', 'needle body')),
      {
        createParents: true
      }
    );
    await storage.writeExclusive(
      asRelPath('Projects/Child.md'),
      new TextEncoder().encode(note('Child', 'child body')),
      { createParents: true }
    );
    const first = await reconcileNotebook(storage, 'ws-key', [], null, 100);
    expect(first.pageCount).toBe(2);
    expect(first.updatedEntries).toBe(3);
    expect(first.index.pages.find((p) => p.basePath === 'Plan')?.title).toBe('Plan');
    expect(first.index.pages.find((p) => p.basePath === 'Plan')?.normalizedText).toContain(
      'needle'
    );

    const second = await reconcileNotebook(storage, 'ws-key', [], first.index, 200);
    expect(second.reusedEntries).toBe(3);
    expect(second.updatedEntries).toBe(0);

    writeFileSync(join(root, 'Plan.md'), note('Plan Updated', 'needle changed body'));
    writeFileSync(join(root, 'Extra.md'), note('Extra', 'extra body'));
    const third = await reconcileNotebook(storage, 'ws-key', [], second.index, 300);
    expect(third.pageCount).toBe(3);
    expect(third.updatedEntries).toBe(2);
    expect(third.reusedEntries).toBe(2);
    expect(third.index.pages.find((p) => p.basePath === 'Plan')?.title).toBe('Plan');
    expect(third.index.pages.find((p) => p.basePath === 'Extra')?.normalizedText).toBe(
      'extra body'
    );

    const ignored = await reconcileNotebook(
      storage,
      'ws-key',
      [asRelPath('Projects')],
      third.index,
      400
    );
    expect(ignored.pageCount).toBe(2);
  });
});
