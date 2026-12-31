import {
  existsSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import { NodeStorageAdapter } from '../../src/electron/main/adapters/node-storage.js';
import { HashCache } from '../../src/electron/main/adapters/storage-hash-cache.js';
import {
  AsyncStorageIoExecutor,
  LARGE_IO_THRESHOLD
} from '../../src/electron/main/adapters/storage-io-executor.js';

const temps: string[] = [];

function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cartapacio-hash-cache-')));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

class CountingExecutor extends AsyncStorageIoExecutor {
  hashFileCalls = 0;
  hashBytesCalls = 0;
  closed = false;

  override async hashFile(absolute: string): Promise<string> {
    this.hashFileCalls += 1;
    return super.hashFile(absolute);
  }

  override async hashBytes(bytes: Uint8Array): Promise<string> {
    this.hashBytesCalls += 1;
    return super.hashBytes(bytes);
  }

  override close(): void {
    this.closed = true;
  }
}

describe('HashCache', () => {
  it('bounds entries, validates stat identity, and invalidates trees', () => {
    const cache = new HashCache(2);
    const identity = { size: 3, mtimeMs: 10, ino: 1 };
    cache.set('/a.md', identity, 'hash-a');
    cache.set('/b.md', identity, 'hash-b');
    expect(cache.get('/a.md', identity)).toBe('hash-a');
    cache.set('/c.md', identity, 'hash-c');
    expect(cache.size).toBe(2);
    expect(cache.get('/b.md', identity)).toBeNull();
    expect(cache.get('/a.md', { ...identity, mtimeMs: 11 })).toBeNull();
    cache.set('/dir/one.md', identity, 'one');
    cache.set('/dir/two.md', identity, 'two');
    cache.invalidateTree('/dir');
    expect(cache.get('/dir/one.md', identity)).toBeNull();
    expect(cache.get('/dir/two.md', identity)).toBeNull();
    cache.clear();
    expect(cache.size).toBe(0);
  });
});

describe('NodeStorageAdapter hash cache and async I/O', () => {
  it('reuses hashes for baseline, hash, and expected conflicts and updates after own writes', async () => {
    const root = tempDir();
    const executor = new CountingExecutor();
    const adapter = new NodeStorageAdapter(root, { executor });
    const path = asRelPath('Large.md');
    const created = await adapter.writeExclusive(path, new TextEncoder().encode('one'));
    expect(created.hash).toHaveLength(64);
    expect(executor.hashBytesCalls).toBe(1);
    expect(await adapter.baseline(path)).toMatchObject({ hash: created.hash, size: 3 });
    expect(await adapter.baseline(path)).toMatchObject({ hash: created.hash, size: 3 });
    expect(await adapter.hash(path)).toBe(created.hash);
    expect(executor.hashFileCalls).toBe(0);

    const baseline = await adapter.baseline(path);
    const written = await adapter.writeAtomic(path, new TextEncoder().encode('two'), {
      expected: baseline,
      preserveMode: true
    });
    expect(written.hash).not.toBe(created.hash);
    expect(executor.hashFileCalls).toBe(0);
    expect(await adapter.baseline(path)).toMatchObject({ hash: written.hash, size: 3 });
    expect(executor.hashFileCalls).toBe(0);

    await adapter.close();
    expect(executor.closed).toBe(true);
  });

  it('invalidates on external changes, fast stat mismatches, and watcher invalidation', async () => {
    const root = tempDir();
    const executor = new CountingExecutor();
    const adapter = new NodeStorageAdapter(root, { executor });
    const path = asRelPath('Page.md');
    await adapter.writeExclusive(path, new TextEncoder().encode('abc'));
    const baseline = await adapter.baseline(path);
    expect(executor.hashFileCalls).toBe(0);

    writeFileSync(join(root, 'Page.md'), 'longer');
    expect(await adapter.baseline(path)).toMatchObject({ size: 6 });
    expect(executor.hashFileCalls).toBe(1);
    const callsBeforeConflict = executor.hashFileCalls;
    await expect(
      adapter.writeAtomic(path, new TextEncoder().encode('x'), { expected: baseline })
    ).rejects.toThrow('ECONFLICT');
    expect(executor.hashFileCalls).toBe(callsBeforeConflict);

    const current = await adapter.baseline(path);
    utimesSync(join(root, 'Page.md'), new Date(1_700_000_000_000), new Date(1_700_000_000_000));
    const callsBeforeTouch = executor.hashFileCalls;
    expect(await adapter.baseline(path)).toMatchObject({ hash: current.hash, size: 6 });
    expect(executor.hashFileCalls).toBe(callsBeforeTouch + 1);

    adapter.invalidateHashes(path);
    const callsBeforeProbe = executor.hashFileCalls;
    expect(await adapter.baseline(path)).toMatchObject({ hash: current.hash, size: 6 });
    expect(executor.hashFileCalls).toBe(callsBeforeProbe + 1);
    adapter.invalidateHashes();
    await adapter.baseline(path);
    expect(executor.hashFileCalls).toBe(callsBeforeProbe + 2);
  });

  it('hashes and saves large files through the async executor with cache updates', async () => {
    const root = tempDir();
    const executor = new CountingExecutor();
    const adapter = new NodeStorageAdapter(root, { executor });
    const path = asRelPath('Large.bin');
    const payload = new Uint8Array(LARGE_IO_THRESHOLD + 16);
    payload.fill(65);
    const created = await adapter.writeAtomic(path, payload);
    expect(created.hash).toHaveLength(64);
    expect(payload[0]).toBe(65);
    expect(executor.hashBytesCalls).toBe(1);
    const baseline = await adapter.baseline(path);
    expect(baseline.hash).toBe(created.hash);
    expect(executor.hashFileCalls).toBe(0);
    const updated = payload.slice();
    updated[0] = 66;
    const saved = await adapter.writeAtomic(path, updated, { expected: baseline });
    expect(saved.hash).not.toBe(created.hash);
    expect(executor.hashFileCalls).toBe(0);
    await adapter.close();
  });

  it('propagates fsync failures cleanly and leaves original file and temp artifacts safe', async () => {
    const root = tempDir();
    class FailingExecutor extends AsyncStorageIoExecutor {
      override async fsyncFile(): Promise<void> {
        throw new Error('fsync failed');
      }
    }
    const adapter = new NodeStorageAdapter(root, { executor: new FailingExecutor() });
    const path = asRelPath('Page.md');
    await expect(adapter.writeExclusive(path, new TextEncoder().encode('x'))).rejects.toThrow(
      /fsync failed/
    );
    expect(existsSync(join(root, 'Page.md'))).toBe(false);
    expect(readdirSync(root).filter((name) => name.includes('.tmp'))).toEqual([]);
    writeFileSync(join(root, 'Page.md'), 'original');
    await expect(adapter.writeAtomic(path, new TextEncoder().encode('changed'))).rejects.toThrow(
      /fsync failed/
    );
    expect(existsSync(join(root, 'Page.md'))).toBe(true);
    expect(await adapter.readText(path)).toBe('original');
    expect(readdirSync(root).filter((name) => name.includes('.tmp'))).toEqual([]);
  });
});
