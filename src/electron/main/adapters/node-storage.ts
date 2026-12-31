/**
 * Node filesystem StorageAdapter with atomic durable writes, baselines,
 * SHA-256 hashing, and canonical containment/symlink checks.
 */

import {
  closeSync,
  constants,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  readdirSync,
  rmdirSync,
  rmSync
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { RelPath } from '../../../core/model/paths.js';
import { asRelPath, parentPath } from '../../../core/model/paths.js';
import { AsyncStorageIoExecutor, type StorageIoExecutor } from './storage-io-executor.js';
import { HashCache, type HashStatIdentity } from './storage-hash-cache.js';
import type {
  DirEntry,
  EntryKind,
  FileBaseline,
  FileStat,
  StorageCapabilities,
  WriteOptions,
  WriteResult
} from '../../../core/model/types.js';
import type { StorageAdapter, StoragePath } from '../../../core/ports/storage.js';

let tempCounter = 0;

const DIRECTORY_FSYNC_UNSUPPORTED = new Set([
  'EACCES',
  'EBADF',
  'EINVAL',
  'EISDIR',
  'ENOSYS',
  'ENOTSUP',
  'EPERM'
]);
const LINK_UNSUPPORTED = new Set(['EACCES', 'EINVAL', 'ENOSYS', 'ENOTSUP', 'EPERM', 'EXDEV']);

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}

/** Injectable filesystem behavior used to test Windows filesystem differences on any host. */
export interface NodeStorageAdapterOptions {
  /** Create the root directory on construction when it does not exist. */
  create?: boolean;
  /** Host platform whose filesystem semantics should be simulated. */
  platform?: NodeJS.Platform;
  /** Override case-insensitive path collision checks (defaults on for Windows/macOS). */
  caseInsensitive?: boolean;
  /** Override directory fsync implementation for unsupported-fsync tests. */
  fsyncDirectory?: (absolute: string) => void;
  /** Override hard-link creation for exclusive-create fallback tests. */
  linkFile?: (existingPath: string, newPath: string) => void;
  /** Override async hashing/write executor (defaults to fs/promises + WebCrypto). */
  executor?: StorageIoExecutor;
  /** Maximum cached content hashes retained per adapter (defaults to 512). */
  hashCacheLimit?: number;
}

/** Node-backed StorageAdapter rooted at one real directory. */
export class NodeStorageAdapter implements StorageAdapter {
  readonly capabilities: StorageCapabilities;
  readonly root: string;
  private readonly platform: NodeJS.Platform;
  private readonly caseInsensitive: boolean;
  private readonly fsyncDirectoryImpl: ((absolute: string) => void) | null;
  private readonly linkFileImpl: (existingPath: string, newPath: string) => void;
  private readonly executor: StorageIoExecutor;
  private readonly hashCache: HashCache;

  constructor(root: string, options: NodeStorageAdapterOptions = {}) {
    this.root = resolve(root);
    this.platform = options.platform ?? process.platform;
    this.caseInsensitive =
      options.caseInsensitive ?? (this.platform === 'win32' || this.platform === 'darwin');
    this.fsyncDirectoryImpl = options.fsyncDirectory ?? null;
    this.linkFileImpl = options.linkFile ?? linkSync;
    this.executor = options.executor ?? new AsyncStorageIoExecutor();
    this.hashCache = new HashCache(options.hashCacheLimit ?? 512);
    this.capabilities = {
      atomicRename: true,
      fsyncFile: true,
      fsyncDir: this.platform !== 'win32',
      preserveMode: this.platform !== 'win32',
      symlinks: true,
      exclusiveCreate: true,
      moveDirectory: true,
      contentHash: 'sha256'
    };
    if (options.create) mkdirSync(this.root, { recursive: true });
  }

  private resolveRel(rel: StoragePath): string {
    if (rel === null) return this.root;
    if (isAbsolute(rel)) throw new Error(`Absolute path rejected: ${rel}`);
    const absolute = resolve(this.root, rel);
    const relBack = relative(this.root, absolute);
    if (relBack.startsWith('..') || isAbsolute(relBack)) {
      throw new Error(`Path escapes storage root: ${rel}`);
    }
    return absolute;
  }

  /** Reject symlinks in existing path components (and optionally the final component). */
  private assertNoSymlinks(rel: RelPath, includeLast: boolean): void {
    const segments = rel.split('/');
    let current = '';
    for (let index = 0; index < segments.length; index += 1) {
      if (!includeLast && index === segments.length - 1) break;
      current = current === '' ? segments[index]! : `${current}/${segments[index]!}`;
      const absolute = this.resolveRel(asRelPath(current));
      try {
        const stat = lstatSync(absolute);
        if (stat.isSymbolicLink()) throw new Error(`Symlink path rejected: ${current}`);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') break;
        throw error;
      }
    }
  }

  private assertNoSymlinksOnDisk(absolute: string, includeLast: boolean): void {
    const rel = relative(this.root, absolute);
    if (rel === '' || rel.startsWith('..')) return;
    const segments = rel.split(sep);
    let current = '';
    for (let index = 0; index < segments.length; index += 1) {
      if (!includeLast && index === segments.length - 1) break;
      current = current === '' ? segments[index]! : join(current, segments[index]!);
      const candidate = join(this.root, current);
      try {
        if (lstatSync(candidate).isSymbolicLink()) {
          throw new Error(`Symlink path rejected: ${current}`);
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') break;
        throw error;
      }
    }
  }

  private async fsyncDirectory(absolute: string): Promise<void> {
    try {
      if (this.fsyncDirectoryImpl) this.fsyncDirectoryImpl(absolute);
      else await this.executor.fsyncDirectory(absolute);
    } catch (error) {
      if (this.platform === 'win32' && DIRECTORY_FSYNC_UNSUPPORTED.has(errorCode(error) ?? '')) {
        return;
      }
      throw error;
    }
  }

  private statIdentity(stat: { size: number; mtimeMs: number; ino: number }): HashStatIdentity {
    return { size: stat.size, mtimeMs: stat.mtimeMs, ino: Number(stat.ino) };
  }

  private async cachedFileHash(
    absolute: string,
    stat: { size: number; mtimeMs: number; ino: number }
  ): Promise<string> {
    const identity = this.statIdentity(stat);
    const cached = this.hashCache.get(absolute, identity);
    if (cached !== null) return cached;
    const hash = await this.executor.hashFile(absolute);
    try {
      const after = this.statIdentity(lstatSync(absolute));
      if (
        after.size === identity.size &&
        after.mtimeMs === identity.mtimeMs &&
        after.ino === identity.ino
      ) {
        this.hashCache.set(absolute, identity, hash);
      }
    } catch {
      // File disappeared or changed during hashing; return the computed hash uncached.
    }
    return hash;
  }

  /** Drop cached content hashes for one path (or all paths when omitted). */
  invalidateHashes(rel?: RelPath): void {
    if (rel === undefined) {
      this.hashCache.clear();
      return;
    }
    this.hashCache.invalidateTree(this.resolveRel(rel));
  }

  /** Release executor resources owned by this adapter. */
  async close(): Promise<void> {
    this.hashCache.clear();
    await this.executor.close?.();
  }

  /**
   * Reject paths whose existing components differ only by case on
   * case-insensitive filesystems so unrelated pages are never overwritten.
   */
  private assertNoCaseCollision(rel: RelPath): void {
    if (!this.caseInsensitive) return;
    let current = this.root;
    for (const segment of rel.split('/')) {
      let entries: string[];
      try {
        entries = readdirSync(current);
      } catch (error) {
        if (errorCode(error) === 'ENOENT' || errorCode(error) === 'ENOTDIR') return;
        throw error;
      }
      const lower = segment.toLowerCase();
      if (entries.some((entry) => entry !== segment && entry.toLowerCase() === lower)) {
        throw new Error(`Case collision path rejected: ${rel}`);
      }
      if (!entries.includes(segment)) return;
      const next = join(current, segment);
      let stat;
      try {
        stat = lstatSync(next);
      } catch (error) {
        if (errorCode(error) === 'ENOENT') return;
        throw error;
      }
      if (!stat.isDirectory()) return;
      current = next;
    }
  }

  private kindOf(stat: {
    isFile(): boolean;
    isDirectory(): boolean;
    isSymbolicLink(): boolean;
  }): EntryKind {
    if (stat.isSymbolicLink()) return 'symlink';
    if (stat.isFile()) return 'file';
    if (stat.isDirectory()) return 'dir';
    return 'other';
  }

  async listDir(rel: StoragePath): Promise<DirEntry[]> {
    const absolute = this.resolveRel(rel);
    const rootStat = lstatSync(absolute);
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
      throw new Error(`Not a directory: ${rel ?? '<root>'}`);
    }
    return readdirSync(absolute)
      .map((name) => {
        const entryStat = lstatSync(join(absolute, name));
        return { name, kind: this.kindOf(entryStat) };
      })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  async stat(rel: StoragePath): Promise<FileStat | null> {
    const absolute = this.resolveRel(rel);
    try {
      const stat = lstatSync(absolute);
      const result: FileStat = {
        kind: this.kindOf(stat),
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        mode: stat.mode & 0o7777
      };
      return result;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  private checkReadableFile(rel: RelPath): string {
    this.assertNoSymlinks(rel, true);
    const absolute = this.resolveRel(rel);
    const stat = lstatSync(absolute);
    if (stat.isSymbolicLink()) throw new Error(`Symlink path rejected: ${rel}`);
    if (!stat.isFile()) throw new Error(`Not a regular file: ${rel}`);
    return absolute;
  }

  async readBytes(rel: RelPath, opts?: { maxBytes?: number }): Promise<Uint8Array> {
    const absolute = this.checkReadableFile(rel);
    if (opts?.maxBytes === undefined) {
      return this.executor.readFile(absolute);
    }
    const size = Math.min(opts.maxBytes, lstatSync(absolute).size);
    const bytes = new Uint8Array(size);
    const fd = openSync(absolute, 'r');
    try {
      const read = readSync(fd, bytes, 0, size, 0);
      return bytes.subarray(0, read);
    } finally {
      closeSync(fd);
    }
  }

  async readText(rel: RelPath, opts?: { maxBytes?: number }): Promise<string> {
    const bytes = await this.readBytes(rel, opts);
    return new TextDecoder('utf-8', { fatal: opts?.maxBytes === undefined }).decode(bytes);
  }

  async hash(rel: RelPath): Promise<string | null> {
    try {
      this.assertNoSymlinks(rel, true);
      const absolute = this.resolveRel(rel);
      const stat = lstatSync(absolute);
      if (stat.isSymbolicLink() || !stat.isFile()) return null;
      return await this.cachedFileHash(absolute, stat);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      if (
        error instanceof Error &&
        (error.message.startsWith('Symlink') || error.message.startsWith('Not a regular'))
      ) {
        return null;
      }
      throw error;
    }
  }

  async baseline(rel: RelPath): Promise<FileBaseline> {
    try {
      this.assertNoSymlinks(rel, true);
      const absolute = this.resolveRel(rel);
      const stat = lstatSync(absolute);
      if (stat.isSymbolicLink() || !stat.isFile()) {
        this.hashCache.invalidate(absolute);
        return { hash: '', size: 0, mtimeMs: 0, exists: false };
      }
      const hash = await this.cachedFileHash(absolute, stat);
      return { hash, size: stat.size, mtimeMs: stat.mtimeMs, exists: true };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return { hash: '', size: 0, mtimeMs: 0, exists: false };
      }
      throw error;
    }
  }

  private async checkExpected(rel: RelPath, expected: FileBaseline | undefined): Promise<void> {
    if (!expected) return;
    const absolute = this.resolveRel(rel);
    let stat: ReturnType<typeof lstatSync> | null = null;
    try {
      stat = lstatSync(absolute);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    const currentStat = stat;
    if (!currentStat || currentStat.isSymbolicLink() || !currentStat.isFile()) {
      this.hashCache.invalidate(absolute);
      if (expected.exists) throw new Error('ECONFLICT');
      return;
    }
    if (!expected.exists || currentStat.size !== expected.size) {
      this.hashCache.invalidate(absolute);
      throw new Error('ECONFLICT');
    }
    const currentHash = await this.cachedFileHash(absolute, currentStat);
    if (currentHash !== expected.hash) throw new Error('ECONFLICT');
  }

  private ensureParents(rel: RelPath): string[] {
    const created: string[] = [];
    const segments = rel.split('/');
    segments.pop();
    let current = '';
    for (const segment of segments) {
      current = current === '' ? segment : `${current}/${segment}`;
      const absolute = this.resolveRel(asRelPath(current));
      try {
        const stat = lstatSync(absolute);
        if (stat.isSymbolicLink() || !stat.isDirectory()) {
          throw new Error(`Parent is not a real directory: ${current}`);
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        mkdirSync(absolute);
        created.push(absolute);
      }
    }
    return created;
  }

  private async cleanup(createdDirs: string[], temp: string | null): Promise<void> {
    if (temp) {
      try {
        await this.executor.unlink(temp);
      } catch {
        // ignore cleanup failure
      }
    }
    for (const dir of [...createdDirs].reverse()) {
      try {
        rmdirSync(dir);
      } catch {
        // ignore non-empty/already removed
      }
    }
  }

  private async write(
    rel: RelPath,
    bytes: Uint8Array,
    opts: WriteOptions | undefined,
    exclusive: boolean
  ): Promise<WriteResult> {
    this.assertNoCaseCollision(rel);
    this.assertNoSymlinks(rel, true);
    await this.checkExpected(rel, opts?.expected);
    const absolute = this.resolveRel(rel);
    const existing = await this.stat(rel);
    if (exclusive && existing) throw new Error(`EEXIST: ${rel}`);
    if (existing && existing.kind !== 'file')
      throw new Error(`Target is not a regular file: ${rel}`);
    let createdDirs: string[] = [];
    let temp: string | null = null;
    try {
      const hashPromise = this.executor.hashBytes(bytes);
      hashPromise.catch(() => undefined);
      if (opts?.createParents) createdDirs = this.ensureParents(rel);
      else {
        const parent = dirname(absolute);
        const parentStat = lstatSync(parent, { throwIfNoEntry: false });
        if (!parentStat || !parentStat.isDirectory() || parentStat.isSymbolicLink()) {
          throw new Error(`Parent directory missing: ${parentPath(rel) ?? '<root>'}`);
        }
      }
      const parent = dirname(absolute);
      const name = absolute.slice(absolute.lastIndexOf(sep) + 1);
      tempCounter += 1;
      const tempPath = join(parent, `.${name}.tmp-${process.pid}-${tempCounter}`);
      temp = tempPath;
      const preserveMode =
        this.capabilities.preserveMode &&
        existing?.mode !== undefined &&
        opts?.preserveMode !== false;
      const mode = preserveMode ? existing.mode! : 0o666;
      await this.executor.writeFileExclusive(tempPath, bytes, mode);
      if (preserveMode) await this.executor.chmod(tempPath, existing.mode!);
      await this.executor.fsyncFile(tempPath);
      if (exclusive) {
        try {
          this.linkFileImpl(tempPath, absolute);
          await this.executor.unlink(tempPath);
          temp = null;
        } catch (error) {
          if (!LINK_UNSUPPORTED.has(errorCode(error) ?? '')) throw error;
          // Filesystems without hard links still need an exclusive create that
          // refuses to overwrite an existing target.
          try {
            await this.executor.copyFile(tempPath, absolute, constants.COPYFILE_EXCL);
          } catch (copyError) {
            if (errorCode(copyError) !== 'EEXIST') {
              try {
                await this.executor.unlink(absolute);
              } catch {
                // ignore partial cleanup failure
              }
            }
            throw copyError;
          }
          await this.executor.fsyncFile(absolute);
          await this.executor.unlink(tempPath);
          temp = null;
        }
      } else {
        await this.executor.rename(tempPath, absolute);
        temp = null;
      }
      await this.fsyncDirectory(parent);
      const stat = lstatSync(absolute);
      const fileStat: FileStat = {
        kind: 'file',
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        mode: stat.mode & 0o7777
      };
      const hash = await hashPromise;
      this.hashCache.set(absolute, this.statIdentity(stat), hash);
      return { stat: fileStat, hash };
    } catch (error) {
      await this.cleanup(createdDirs, temp);
      throw error;
    }
  }

  writeAtomic(rel: RelPath, bytes: Uint8Array, opts: WriteOptions = {}): Promise<WriteResult> {
    return this.write(rel, bytes, opts, false);
  }

  writeExclusive(rel: RelPath, bytes: Uint8Array, opts?: WriteOptions): Promise<WriteResult> {
    return this.write(rel, bytes, opts, true);
  }

  async mkdir(rel: RelPath, opts?: { recursive?: boolean }): Promise<void> {
    this.assertNoCaseCollision(rel);
    this.assertNoSymlinks(rel, true);
    const absolute = this.resolveRel(rel);
    try {
      const existing = lstatSync(absolute);
      if (existing.isSymbolicLink() || !existing.isDirectory()) {
        throw new Error(`Not a directory: ${rel}`);
      }
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (opts?.recursive) mkdirSync(absolute, { recursive: true });
    else mkdirSync(absolute);
  }

  async rename(from: RelPath, to: RelPath, opts?: WriteOptions): Promise<void> {
    this.assertNoCaseCollision(from);
    this.assertNoCaseCollision(to);
    this.assertNoSymlinks(from, true);
    this.assertNoSymlinks(to, true);
    await this.checkExpected(from, opts?.expected);
    const source = this.resolveRel(from);
    const target = this.resolveRel(to);
    const sourceStat = lstatSync(source);
    if (sourceStat.isSymbolicLink()) throw new Error(`Symlink path rejected: ${from}`);
    if (lstatSync(target, { throwIfNoEntry: false })) throw new Error(`EEXIST: ${to}`);
    const targetParent = dirname(target);
    const parentStat = lstatSync(targetParent, { throwIfNoEntry: false });
    if (!parentStat || !parentStat.isDirectory() || parentStat.isSymbolicLink()) {
      throw new Error(`Parent directory missing: ${parentPath(to) ?? '<root>'}`);
    }
    await this.executor.rename(source, target);
    this.hashCache.invalidateTree(source);
    this.hashCache.invalidateTree(target);
    await this.fsyncDirectory(targetParent);
    await this.fsyncDirectory(dirname(source));
  }

  async remove(rel: RelPath): Promise<void> {
    this.assertNoCaseCollision(rel);
    this.assertNoSymlinks(rel, true);
    const absolute = this.resolveRel(rel);
    const stat = lstatSync(absolute);
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(`Not a regular file: ${rel}`);
    await this.executor.unlink(absolute);
    this.hashCache.invalidateTree(absolute);
    await this.fsyncDirectory(dirname(absolute));
  }

  async removeTree(rel: RelPath): Promise<void> {
    this.assertNoCaseCollision(rel);
    this.assertNoSymlinks(rel, true);
    const absolute = this.resolveRel(rel);
    const stat = lstatSync(absolute);
    if (stat.isSymbolicLink()) throw new Error(`Symlink path rejected: ${rel}`);
    rmSync(absolute, { recursive: true, force: false });
    this.hashCache.invalidateTree(absolute);
    await this.fsyncDirectory(dirname(absolute));
  }

  async copyFile(from: RelPath, to: RelPath, opts?: WriteOptions): Promise<WriteResult> {
    const bytes = await this.readBytes(from);
    return this.writeExclusive(to, bytes, opts);
  }
}
