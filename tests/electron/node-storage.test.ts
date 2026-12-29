import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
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
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cartapacio-node-storage-')));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

runStorageContract('NodeStorageAdapter', () => new NodeStorageAdapter(tempDir()));

describe('NodeStorageAdapter durability and safety', () => {
  it.skipIf(process.platform === 'win32')(
    'preserves original permission bits on overwrite and leaves no temp artifacts',
    async () => {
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
    }
  );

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
    const outside = join(root, 'outside-dir');
    mkdirSync(outside);
    symlinkSync(outside, join(root, 'link.md'), process.platform === 'win32' ? 'junction' : 'dir');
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

describe('NodeStorageAdapter Windows filesystem compatibility', () => {
  it('tolerates unsupported directory fsync on Windows while preserving atomic conflict semantics', async () => {
    const root = tempDir();
    const denied = Object.assign(new Error('directory fsync unsupported'), { code: 'EPERM' });
    const adapter = new NodeStorageAdapter(root, {
      platform: 'win32',
      caseInsensitive: false,
      fsyncDirectory: () => {
        throw denied;
      }
    });
    expect(adapter.capabilities.fsyncDir).toBe(false);
    expect(adapter.capabilities.preserveMode).toBe(false);
    const path = asRelPath('Page.md');
    const first = await adapter.writeExclusive(path, new TextEncoder().encode('one'));
    await expect(adapter.writeExclusive(path, new TextEncoder().encode('two'))).rejects.toThrow();
    const current = await adapter.baseline(path);
    await adapter.writeAtomic(path, new TextEncoder().encode('two'), {
      expected: current
    });
    expect(await adapter.readText(path)).toBe('two');
    await adapter.rename(path, asRelPath('Renamed.md'));
    expect(await adapter.readText(asRelPath('Renamed.md'))).toBe('two');
    await adapter.remove(asRelPath('Renamed.md'));
    expect(existsSync(join(root, 'Renamed.md'))).toBe(false);
    expect(first.hash).toHaveLength(64);

    const strict = new NodeStorageAdapter(tempDir(), {
      platform: 'linux',
      fsyncDirectory: () => {
        throw denied;
      }
    });
    await expect(
      strict.writeExclusive(asRelPath('Fail.md'), new TextEncoder().encode('x'))
    ).rejects.toThrow(/directory fsync unsupported/);
  });

  it('falls back to exclusive copies when hard links are unavailable and never overwrites', async () => {
    const root = tempDir();
    const linkError = Object.assign(new Error('hard links unsupported'), { code: 'EPERM' });
    const adapter = new NodeStorageAdapter(root, {
      platform: 'win32',
      caseInsensitive: false,
      linkFile: () => {
        throw linkError;
      }
    });
    const path = asRelPath('Page.md');
    const created = await adapter.writeExclusive(path, new TextEncoder().encode('first'));
    expect(created.hash).toHaveLength(64);
    expect(await adapter.readText(path)).toBe('first');
    await expect(
      adapter.writeExclusive(path, new TextEncoder().encode('second'))
    ).rejects.toThrow();
    expect(await adapter.readText(path)).toBe('first');
    await adapter.writeAtomic(path, new TextEncoder().encode('second'));
    expect(await adapter.readText(path)).toBe('second');
    expect(readdirSync(root).filter((name) => name.includes('.tmp'))).toEqual([]);
  });

  it('rejects case-insensitive collisions without modifying unrelated targets', async () => {
    const root = tempDir();
    const adapter = new NodeStorageAdapter(root, { platform: 'win32', caseInsensitive: true });
    await adapter.writeExclusive(asRelPath('Page.md'), new TextEncoder().encode('upper'));
    await expect(
      adapter.writeAtomic(asRelPath('page.md'), new TextEncoder().encode('lower'))
    ).rejects.toThrow(/Case collision/);
    expect(await adapter.readText(asRelPath('Page.md'))).toBe('upper');
    await expect(adapter.remove(asRelPath('page.md'))).rejects.toThrow(/Case collision/);
    expect(await adapter.readText(asRelPath('Page.md'))).toBe('upper');
    await expect(adapter.rename(asRelPath('Page.md'), asRelPath('PAGE.md'))).rejects.toThrow(
      /Case collision/
    );
    expect(existsSync(join(root, 'Page.md'))).toBe(true);
    await adapter.mkdir(asRelPath('Folder'), { recursive: true });
    await expect(adapter.mkdir(asRelPath('folder'))).rejects.toThrow(/Case collision/);
    await expect(
      adapter.copyFile(asRelPath('Page.md'), asRelPath('folder/page.md'))
    ).rejects.toThrow(/Case collision/);
    expect(readdirSync(join(root, 'Folder'))).toEqual([]);
  });

  it('rejects symlink and junction components for writes, reads, and directory listings', async () => {
    const root = tempDir();
    const outside = tempDir();
    writeFileSync(join(outside, 'Secret.md'), 'secret');
    const link = join(root, 'Linked');
    symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    const adapter = new NodeStorageAdapter(root);
    await expect(
      adapter.writeAtomic(asRelPath('Linked/New.md'), new TextEncoder().encode('new'), {
        createParents: true
      })
    ).rejects.toThrow(/Symlink/);
    await expect(adapter.readText(asRelPath('Linked/Secret.md'))).rejects.toThrow(/Symlink/);
    await expect(adapter.listDir(asRelPath('Linked'))).rejects.toThrow(/symlink|Not a directory/i);
    expect(existsSync(join(outside, 'New.md'))).toBe(false);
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
      config: join('/home/user', '.config', 'cartapacio'),
      state: join('/home/user', '.local', 'state', 'cartapacio'),
      data: join('/home/user', '.local', 'share', 'cartapacio'),
      cache: join('/home/user', '.cache', 'cartapacio')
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
      config: join('/cfg', 'cartapacio'),
      state: join('/st', 'cartapacio'),
      data: join('/data', 'cartapacio'),
      cache: join('/cache', 'cartapacio')
    });
  });

  it('uses APPDATA/cache fallbacks on Windows when userData is not injected', () => {
    expect(
      resolveAppRoots({
        platform: 'win32',
        env: {
          APPDATA: 'C:/Users/user/AppData/Roaming',
          LOCALAPPDATA: 'C:/Users/user/AppData/Local'
        },
        home: 'C:/Users/user'
      })
    ).toEqual({
      config: join('C:/Users/user/AppData/Roaming', 'cartapacio', 'config'),
      state: join('C:/Users/user/AppData/Roaming', 'cartapacio', 'state'),
      data: join('C:/Users/user/AppData/Roaming', 'cartapacio', 'data'),
      cache: join('C:/Users/user/AppData/Local', 'Cartapacio', 'Cache', 'cartapacio')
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
      config: join('/Users/user/Library/Application Support', 'cartapacio', 'config'),
      state: join('/Users/user/Library/Application Support', 'cartapacio', 'state'),
      data: join('/Users/user/Library/Application Support', 'cartapacio', 'data'),
      cache: join('/Users/user/Library/Caches', 'cartapacio')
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
