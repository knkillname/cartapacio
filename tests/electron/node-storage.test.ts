import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import { NodeStorageAdapter } from '../../src/electron/main/adapters/node-storage.js';
import {
  NodePlatformPaths,
  resolveAppRoots
} from '../../src/electron/main/adapters/platform-paths.js';
import { runStorageContract } from '../contract/storage-contract.js';

const temps: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'cartapacio-node-storage-'));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

runStorageContract('NodeStorageAdapter', () => new NodeStorageAdapter(tempDir()));

describe('NodeStorageAdapter durability and safety', () => {
  it('preserves original permission bits on overwrite and leaves no temp artifacts', async () => {
    const root = tempDir();
    const adapter = new NodeStorageAdapter(root);
    const path = asRelPath('secret.md');
    await adapter.writeExclusive(path, new TextEncoder().encode('one'));
    chmodSync(join(root, 'secret.md'), 0o600);
    const before = await adapter.baseline(path);
    await adapter.writeAtomic(path, new TextEncoder().encode('two'), {
      expected: before,
      preserveMode: true
    });
    expect(statSync(join(root, 'secret.md')).mode & 0o777).toBe(0o600);
    expect(readdirSync(root).filter((name) => name.includes('.tmp'))).toEqual([]);
    expect(await adapter.readText(path)).toBe('two');
  });

  it('rejects stale baselines, exclusive overwrites, non-files, and symlinks', async () => {
    const root = tempDir();
    const adapter = new NodeStorageAdapter(root);
    const path = asRelPath('page.md');
    const first = await adapter.writeExclusive(path, new TextEncoder().encode('one'));
    await expect(adapter.writeExclusive(path, new TextEncoder().encode('two'))).rejects.toThrow();
    await expect(
      adapter.writeAtomic(path, new TextEncoder().encode('three'), {
        expected: {
          hash: '0'.repeat(64),
          size: first.stat.size,
          mtimeMs: first.stat.mtimeMs,
          exists: true
        }
      })
    ).rejects.toThrow('ECONFLICT');
    writeFileSync(join(root, 'plain.md'), 'plain');
    symlinkSync(join(root, 'plain.md'), join(root, 'link.md'));
    expect((await adapter.stat(asRelPath('link.md')))?.kind).toBe('symlink');
    await expect(adapter.readText(asRelPath('link.md'))).rejects.toThrow();
    await expect(adapter.writeAtomic(asRelPath('link.md'), new Uint8Array([1]))).rejects.toThrow();
    mkdirSync(join(root, 'folder'));
    await expect(adapter.writeAtomic(asRelPath('folder'), new Uint8Array([1]))).rejects.toThrow();
  });

  it('rejects traversal, renames directories, removes trees, and cleans failed parents', async () => {
    const root = tempDir();
    const adapter = new NodeStorageAdapter(root);
    await expect(adapter.listDir('../escape' as never)).rejects.toThrow();
    await adapter.mkdir(asRelPath('projects/plan'), { recursive: true });
    await adapter.writeExclusive(
      asRelPath('projects/plan/page.md'),
      new TextEncoder().encode('page')
    );
    await adapter.rename(asRelPath('projects'), asRelPath('work'));
    expect(await adapter.readText(asRelPath('work/plan/page.md'))).toBe('page');
    await expect(adapter.rename(asRelPath('work'), asRelPath('work'))).rejects.toThrow();
    await adapter.removeTree(asRelPath('work'));
    expect(existsSync(join(root, 'work'))).toBe(false);
    writeFileSync(join(root, 'blocker'), 'x');
    await expect(
      adapter.writeAtomic(asRelPath('blocker/child.md'), new TextEncoder().encode('x'), {
        createParents: true
      })
    ).rejects.toThrow();
    expect(existsSync(join(root, 'blocker/child.md'))).toBe(false);
  });

  it('computes baselines, copies files exclusively, and reads bounded headers', async () => {
    const root = tempDir();
    const adapter = new NodeStorageAdapter(root);
    const source = asRelPath('source.txt');
    await adapter.writeExclusive(source, new TextEncoder().encode('abcdef'));
    const base = await adapter.baseline(source);
    expect(base.exists).toBe(true);
    expect(base.hash).toHaveLength(64);
    const copied = await adapter.copyFile(source, asRelPath('copied.txt'));
    expect(copied.hash).toBe(base.hash);
    await expect(adapter.copyFile(source, asRelPath('copied.txt'))).rejects.toThrow();
    expect(await adapter.readText(source, { maxBytes: 3 })).toBe('abc');
    await adapter.remove(asRelPath('copied.txt'));
    expect(await adapter.stat(asRelPath('copied.txt'))).toBeNull();
  });
});

describe('platform storage roots', () => {
  it('preserves Linux XDG paths with home fallbacks and overrides', () => {
    expect(
      resolveAppRoots({
        platform: 'linux',
        env: {},
        home: '/home/user'
      })
    ).toEqual({
      config: '/home/user/.config/cartapacio',
      state: '/home/user/.local/state/cartapacio',
      data: '/home/user/.local/share/cartapacio',
      cache: '/home/user/.cache/cartapacio'
    });
    expect(
      resolveAppRoots({
        platform: 'linux',
        env: {
          XDG_CONFIG_HOME: '/cfg',
          XDG_STATE_HOME: '/st',
          XDG_DATA_HOME: '/data',
          XDG_CACHE_HOME: '/cache'
        }
      })
    ).toEqual({
      config: '/cfg/cartapacio',
      state: '/st/cartapacio',
      data: '/data/cartapacio',
      cache: '/cache/cartapacio'
    });
  });

  it('uses userData/cache roots on macOS and lazily creates adapters', () => {
    expect(
      resolveAppRoots({
        platform: 'darwin',
        env: {},
        home: '/Users/user',
        userData: '/Users/user/Library/Application Support/cartapacio',
        cacheDir: '/Users/user/Library/Caches'
      })
    ).toEqual({
      config: '/Users/user/Library/Application Support/cartapacio/config',
      state: '/Users/user/Library/Application Support/cartapacio/state',
      data: '/Users/user/Library/Application Support/cartapacio/data',
      cache: '/Users/user/Library/Caches/cartapacio'
    });
    const base = tempDir();
    const paths = new NodePlatformPaths({
      platform: 'linux',
      env: { XDG_CONFIG_HOME: join(base, 'cfg') }
    });
    const adapter = paths.root('config');
    expect(adapter.root).toBe(join(base, 'cfg', 'cartapacio'));
    expect(existsSync(join(base, 'cfg', 'cartapacio'))).toBe(true);
  });
});
