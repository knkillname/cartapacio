import type { RelPath } from '../../src/core/model/paths.js';
import { asRelPath, parentPath } from '../../src/core/model/paths.js';
import type {
  DirEntry,
  FileStat,
  StorageCapabilities,
  WriteOptions,
  WriteResult
} from '../../src/core/model/types.js';
import type { StorageAdapter, StoragePath } from '../../src/core/ports/storage.js';

/** In-memory reference adapter used to validate the storage contract. */
export class MemoryStorageAdapter implements StorageAdapter {
  readonly capabilities: StorageCapabilities = {
    atomicRename: true,
    fsyncFile: false,
    fsyncDir: false,
    preserveMode: false,
    symlinks: false,
    exclusiveCreate: true,
    moveDirectory: true,
    contentHash: 'sha256'
  };
  private readonly files = new Map<string, { bytes: Uint8Array; mtimeMs: number; mode?: number }>();
  private readonly dirs = new Set<string>();
  private clock = 1;

  listDir(rel: StoragePath): Promise<DirEntry[]> {
    const key = rel === null ? '' : rel;
    const prefix = key === '' ? '' : `${key}/`;
    const entries = new Map<string, DirEntry>();
    for (const path of [...this.files.keys(), ...this.dirs]) {
      if (!path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length);
      if (rest.includes('/')) continue;
      entries.set(rest, { name: rest, kind: this.files.has(path) ? 'file' : 'dir' });
    }
    return Promise.resolve([...entries.values()].sort((a, b) => a.name.localeCompare(b.name)));
  }

  stat(rel: StoragePath): Promise<FileStat | null> {
    if (rel === null) return Promise.resolve({ kind: 'dir', size: 0, mtimeMs: 0 });
    const file = this.files.get(rel);
    if (file)
      return Promise.resolve({ kind: 'file', size: file.bytes.length, mtimeMs: file.mtimeMs });
    if (this.dirs.has(rel)) return Promise.resolve({ kind: 'dir', size: 0, mtimeMs: 0 });
    return Promise.resolve(null);
  }

  async readBytes(rel: RelPath, opts?: { maxBytes?: number }): Promise<Uint8Array> {
    const file = this.files.get(rel);
    if (!file) throw new Error(`ENOENT: ${rel}`);
    if (opts?.maxBytes !== undefined && file.bytes.length > opts.maxBytes) {
      return file.bytes.slice(0, opts.maxBytes);
    }
    return file.bytes.slice();
  }

  async readText(rel: RelPath, opts?: { maxBytes?: number }): Promise<string> {
    const bytes = await this.readBytes(rel, opts);
    return new TextDecoder().decode(bytes);
  }

  private async sha256(bytes: Uint8Array): Promise<string> {
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', copy);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  private async write(
    rel: RelPath,
    bytes: Uint8Array,
    opts: WriteOptions | undefined,
    exclusive: boolean
  ): Promise<WriteResult> {
    if (exclusive && this.files.has(rel)) throw new Error('EEXIST');
    if (opts?.expected) {
      const current = this.files.get(rel);
      const currentHash = current ? await this.sha256(current.bytes) : null;
      if (opts.expected.exists ? currentHash !== opts.expected.hash : current !== undefined) {
        throw new Error('ECONFLICT');
      }
    }
    if (opts?.createParents) {
      let parent = parentPath(rel);
      while (parent) {
        this.dirs.add(parent);
        parent = parentPath(parent);
      }
    }
    const copy = bytes.slice();
    this.files.set(rel, { bytes: copy, mtimeMs: ++this.clock });
    return {
      stat: { kind: 'file', size: copy.length, mtimeMs: this.clock },
      hash: await this.sha256(copy)
    };
  }

  writeAtomic(rel: RelPath, bytes: Uint8Array, opts: WriteOptions): Promise<WriteResult> {
    return this.write(rel, bytes, opts, false);
  }

  writeExclusive(rel: RelPath, bytes: Uint8Array, opts?: WriteOptions): Promise<WriteResult> {
    return this.write(rel, bytes, opts, true);
  }

  async mkdir(rel: RelPath, opts?: { recursive?: boolean }): Promise<void> {
    if (opts?.recursive) {
      let current: RelPath | null = rel;
      while (current) {
        this.dirs.add(current);
        current = parentPath(current);
      }
    } else this.dirs.add(rel);
  }

  async rename(from: RelPath, to: RelPath, opts?: WriteOptions): Promise<void> {
    if (opts?.expected) {
      const baseline = await this.baseline(from);
      if (!baseline.exists || baseline.hash !== opts.expected.hash) throw new Error('ECONFLICT');
    }
    const file = this.files.get(from);
    if (file) {
      this.files.delete(from);
      this.files.set(to, file);
      return;
    }
    if (!this.dirs.has(from)) throw new Error('ENOENT');
    const prefix = `${from}/`;
    for (const key of [...this.dirs]) {
      if (key === from || key.startsWith(prefix)) {
        this.dirs.delete(key);
        this.dirs.add(key === from ? to : `${to}${key.slice(from.length)}`);
      }
    }
    for (const [key, value] of [...this.files]) {
      if (key.startsWith(prefix)) {
        this.files.delete(key);
        this.files.set(`${to}${key.slice(from.length)}`, value);
      }
    }
  }

  async remove(rel: RelPath): Promise<void> {
    if (!this.files.delete(rel)) throw new Error('ENOENT');
  }

  async removeTree(rel: RelPath): Promise<void> {
    const prefix = `${rel}/`;
    for (const key of [...this.files.keys()]) {
      if (key === rel || key.startsWith(prefix)) this.files.delete(key);
    }
    for (const key of [...this.dirs]) {
      if (key === rel || key.startsWith(prefix)) this.dirs.delete(key);
    }
  }

  async copyFile(from: RelPath, to: RelPath, opts?: WriteOptions): Promise<WriteResult> {
    const bytes = await this.readBytes(from);
    return this.write(to, bytes, opts, true);
  }

  /** Seed a directory directly for tests. */
  seedDir(rel: RelPath): void {
    this.dirs.add(rel);
  }

  /** Seed a file directly for tests. */
  seedFile(rel: RelPath, contents: string): void {
    if (asRelPath(rel) !== rel) throw new Error('invalid path');
    this.seedParents(rel);
    this.files.set(rel, { bytes: new TextEncoder().encode(contents), mtimeMs: ++this.clock });
  }

  /** Seed a raw path (including hidden names) for scan exclusion tests. */
  seedFileRaw(rel: string, contents: string): void {
    this.files.set(rel, { bytes: new TextEncoder().encode(contents), mtimeMs: ++this.clock });
  }

  private seedParents(path: string): void {
    let parent = parentPath(path as RelPath);
    while (parent) {
      this.dirs.add(parent);
      parent = parentPath(parent);
    }
  }

  async hash(rel: RelPath): Promise<string | null> {
    const file = this.files.get(rel);
    return file ? this.sha256(file.bytes) : null;
  }

  async baseline(rel: RelPath): Promise<{
    hash: string;
    size: number;
    mtimeMs: number;
    exists: boolean;
  }> {
    const file = this.files.get(rel);
    if (!file) return { hash: '', size: 0, mtimeMs: 0, exists: false };
    return {
      hash: await this.sha256(file.bytes),
      size: file.bytes.length,
      mtimeMs: file.mtimeMs,
      exists: true
    };
  }
}

export const rel = asRelPath;
