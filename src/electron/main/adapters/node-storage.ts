/**
 * Node filesystem StorageAdapter with atomic durable writes, baselines,
 * SHA-256 hashing, and canonical containment/symlink checks.
 */

import { createHash } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  constants,
  copyFileSync,
  fsyncSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { RelPath } from '../../../core/model/paths.js';
import { asRelPath, parentPath } from '../../../core/model/paths.js';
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

function defaultFsyncDirectory(absolute: string): void {
  const fd = openSync(absolute, 'r');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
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
}

/** Node-backed StorageAdapter rooted at one real directory. */
export class NodeStorageAdapter implements StorageAdapter {
  readonly capabilities: StorageCapabilities;
  readonly root: string;
  private readonly platform: NodeJS.Platform;
  private readonly caseInsensitive: boolean;
  private readonly fsyncDirectoryImpl: (absolute: string) => void;
  private readonly linkFileImpl: (existingPath: string, newPath: string) => void;

  constructor(root: string, options: NodeStorageAdapterOptions = {}) {
    this.root = resolve(root);
    this.platform = options.platform ?? process.platform;
    this.caseInsensitive =
      options.caseInsensitive ?? (this.platform === 'win32' || this.platform === 'darwin');
    this.fsyncDirectoryImpl = options.fsyncDirectory ?? defaultFsyncDirectory;
    this.linkFileImpl = options.linkFile ?? linkSync;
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

  private fsyncDirectory(absolute: string): void {
    try {
      this.fsyncDirectoryImpl(absolute);
    } catch (error) {
      if (this.platform === 'win32' && DIRECTORY_FSYNC_UNSUPPORTED.has(errorCode(error) ?? '')) {
        return;
      }
      throw error;
    }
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
      return new Uint8Array(readFileSync(absolute));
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

  private sha256(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex');
  }

  async hash(rel: RelPath): Promise<string | null> {
    try {
      const bytes = await this.readBytes(rel);
      return this.sha256(bytes);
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
        return { hash: '', size: 0, mtimeMs: 0, exists: false };
      }
      const bytes = new Uint8Array(readFileSync(absolute));
      return { hash: this.sha256(bytes), size: stat.size, mtimeMs: stat.mtimeMs, exists: true };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return { hash: '', size: 0, mtimeMs: 0, exists: false };
      }
      throw error;
    }
  }

  private checkExpected(rel: RelPath, expected: FileBaseline | undefined): void {
    if (!expected) return;
    const absolute = this.resolveRel(rel);
    let current: FileBaseline = { hash: '', size: 0, mtimeMs: 0, exists: false };
    try {
      const stat = lstatSync(absolute);
      if (!stat.isSymbolicLink() && stat.isFile()) {
        const bytes = new Uint8Array(readFileSync(absolute));
        current = {
          hash: this.sha256(bytes),
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          exists: true
        };
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (expected.exists !== current.exists) throw new Error('ECONFLICT');
    if (expected.exists && (expected.hash !== current.hash || expected.size !== current.size)) {
      throw new Error('ECONFLICT');
    }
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

  private cleanup(createdDirs: string[], temp: string | null): void {
    if (temp) {
      try {
        unlinkSync(temp);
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
    this.checkExpected(rel, opts?.expected);
    const absolute = this.resolveRel(rel);
    const existing = await this.stat(rel);
    if (exclusive && existing) throw new Error(`EEXIST: ${rel}`);
    if (existing && existing.kind !== 'file')
      throw new Error(`Target is not a regular file: ${rel}`);
    let createdDirs: string[] = [];
    let temp: string | null = null;
    try {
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
      writeFileSync(tempPath, bytes, { flag: 'wx', mode });
      if (preserveMode) chmodSync(tempPath, existing.mode!);
      const fd = openSync(tempPath, 'r+');
      try {
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      if (exclusive) {
        try {
          this.linkFileImpl(tempPath, absolute);
          unlinkSync(tempPath);
          temp = null;
        } catch (error) {
          if (!LINK_UNSUPPORTED.has(errorCode(error) ?? '')) throw error;
          // Filesystems without hard links still need an exclusive create that
          // refuses to overwrite an existing target.
          try {
            copyFileSync(tempPath, absolute, constants.COPYFILE_EXCL);
          } catch (copyError) {
            if (errorCode(copyError) !== 'EEXIST') {
              try {
                unlinkSync(absolute);
              } catch {
                // ignore partial cleanup failure
              }
            }
            throw copyError;
          }
          const copied = openSync(absolute, 'r+');
          try {
            fsyncSync(copied);
          } finally {
            closeSync(copied);
          }
          unlinkSync(tempPath);
          temp = null;
        }
      } else {
        renameSync(tempPath, absolute);
        temp = null;
      }
      this.fsyncDirectory(parent);
      const stat = lstatSync(absolute);
      const fileStat: FileStat = {
        kind: 'file',
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        mode: stat.mode & 0o7777
      };
      return { stat: fileStat, hash: this.sha256(bytes) };
    } catch (error) {
      this.cleanup(createdDirs, temp);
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
    this.checkExpected(from, opts?.expected);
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
    renameSync(source, target);
    this.fsyncDirectory(targetParent);
    this.fsyncDirectory(dirname(source));
  }

  async remove(rel: RelPath): Promise<void> {
    this.assertNoCaseCollision(rel);
    this.assertNoSymlinks(rel, true);
    const absolute = this.resolveRel(rel);
    const stat = lstatSync(absolute);
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(`Not a regular file: ${rel}`);
    unlinkSync(absolute);
    this.fsyncDirectory(dirname(absolute));
  }

  async removeTree(rel: RelPath): Promise<void> {
    this.assertNoCaseCollision(rel);
    this.assertNoSymlinks(rel, true);
    const absolute = this.resolveRel(rel);
    const stat = lstatSync(absolute);
    if (stat.isSymbolicLink()) throw new Error(`Symlink path rejected: ${rel}`);
    rmSync(absolute, { recursive: true, force: false });
    this.fsyncDirectory(dirname(absolute));
  }

  async copyFile(from: RelPath, to: RelPath, opts?: WriteOptions): Promise<WriteResult> {
    const bytes = await this.readBytes(from);
    return this.writeExclusive(to, bytes, opts);
  }
}
