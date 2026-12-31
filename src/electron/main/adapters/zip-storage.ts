/**
 * Live-editing ZIP StorageAdapter: in-memory central-directory index, staged
 * mutations, grouped atomic commits with raw-copy of unchanged entries, sidecar
 * writer lock, fingerprint conflict detection, and reserved Trash access.
 */

import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { RelPath } from '../../../core/model/paths.js';
import type {
  DirEntry,
  FileBaseline,
  FileStat,
  StorageCapabilities,
  WriteOptions,
  WriteResult
} from '../../../core/model/types.js';
import type { StorageAdapter, StoragePath } from '../../../core/ports/storage.js';
import { NOTEBOOK_TRASH_DIR } from '../../../core/storage/trash.js';
import type { TrashArea } from './trash-store.js';
import {
  ZipFormatError,
  encodeZipEntry,
  encodeZipEntryAsync,
  extractZipEntry,
  readZipArchive,
  zipArchiveChunks,
  type ZipEntryRecord
} from './zip-codec.js';
import { AsyncZipArchiveExecutor, type ZipArchiveExecutor } from './zip-archive-executor.js';

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function errorWithCode(message: string, code: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

interface Fingerprint {
  sha256: string;
  size: number;
  mtimeMs: number;
}

interface LockRecord {
  token: string;
  pid: number;
  startedAt: number;
}

const LOCK_LEASE_MS = 60_000;
const LOCK_HEARTBEAT_MS = 20_000;

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function validateReservedPath(rel: string): string[] {
  if (
    rel === '' ||
    rel.startsWith('/') ||
    rel.includes('\\') ||
    rel.includes('\0') ||
    !(rel === NOTEBOOK_TRASH_DIR || rel.startsWith(`${NOTEBOOK_TRASH_DIR}/`))
  ) {
    throw new ZipFormatError(`Invalid reserved Trash path: ${JSON.stringify(rel)}`);
  }
  const segments = rel.split('/');
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new ZipFormatError(`Invalid reserved Trash path: ${JSON.stringify(rel)}`);
    }
  }
  return segments;
}

/** Options for opening a ZIP workspace archive. */
export interface ZipStorageAdapterOpenOptions {
  /** Open without allowing mutations. */
  readOnly?: boolean;
  /** Acquire the cooperative sidecar writer lock (defaults to true unless read-only). */
  lock?: boolean;
  /** Optional async archive write/hash executor for tests or platform adapters. */
  executor?: ZipArchiveExecutor;
}

type StagedFileValue = Buffer | ZipEntryRecord | null;

/** ZIP-backed live workspace storage adapter. */
export class ZipStorageAdapter implements StorageAdapter {
  readonly capabilities: StorageCapabilities;
  readonly filePath: string;
  private entries = new Map<string, ZipEntryRecord>();
  private dirs = new Set<string>();
  private dirRecords = new Map<string, ZipEntryRecord>();
  private stagedFiles = new Map<string, StagedFileValue>();
  private stagedDirs = new Map<string, boolean>();
  private readonly executor: ZipArchiveExecutor;
  private batchDepth = 0;
  private fingerprint: Fingerprint;
  private lockPath: string | null = null;
  private lockToken: string | null = null;
  private lockHeartbeat: ReturnType<typeof setInterval> | null = null;
  private closed = false;
  private commitCount = 0;
  private readonly readOnly: boolean;
  readonly trashArea: TrashArea;

  private constructor(
    filePath: string,
    entries: readonly ZipEntryRecord[],
    fingerprint: Fingerprint,
    readOnly: boolean,
    executor: ZipArchiveExecutor
  ) {
    this.filePath = filePath;
    this.fingerprint = fingerprint;
    this.readOnly = readOnly;
    this.executor = executor;
    this.capabilities = {
      atomicRename: true,
      fsyncFile: true,
      fsyncDir: process.platform !== 'win32',
      preserveMode: true,
      symlinks: false,
      exclusiveCreate: true,
      moveDirectory: true,
      contentHash: 'sha256'
    };
    for (const entry of entries) {
      if (entry.isDirectory) {
        this.dirs.add(entry.name);
        this.dirRecords.set(entry.name, entry);
      } else this.entries.set(entry.name, entry);
    }
    this.trashArea = {
      listDir: async (rel) => this.rawListDir(rel),
      readText: async (rel) =>
        new TextDecoder('utf-8', { fatal: true }).decode(await this.rawRead(rel)),
      readBytes: (rel) => this.rawRead(rel),
      writeAtomic: async (rel, bytes, opts) => {
        await this.withMutation(() => {
          void opts;
          this.rawStageFile(rel, Buffer.from(bytes));
        });
      },
      mkdir: async (rel, opts) => {
        await this.withMutation(() => {
          void opts;
          this.rawStageDir(rel, true);
        });
      },
      removeTree: async (rel) => {
        await this.withMutation(() => {
          this.rawRemoveTree(rel);
        });
      }
    };
  }

  /** Open an existing ZIP archive, optionally taking the cooperative writer lock. */
  static open(filePath: string, options: ZipStorageAdapterOpenOptions = {}): ZipStorageAdapter {
    const bytes = readFileSync(filePath);
    const records = readZipArchive(bytes);
    const adapter = new ZipStorageAdapter(
      filePath,
      records,
      { sha256: sha256(bytes), size: bytes.length, mtimeMs: statSync(filePath).mtimeMs },
      options.readOnly === true,
      options.executor ?? new AsyncZipArchiveExecutor()
    );
    if (!options.readOnly && options.lock !== false) adapter.acquireLock();
    return adapter;
  }

  /** Roll back staged/batch state helper. */
  private snapshot(): {
    stagedFiles: Map<string, StagedFileValue>;
    stagedDirs: Map<string, boolean>;
  } {
    return {
      stagedFiles: new Map(this.stagedFiles),
      stagedDirs: new Map(this.stagedDirs)
    };
  }

  private restore(snap: ReturnType<ZipStorageAdapter['snapshot']>): void {
    this.stagedFiles = snap.stagedFiles;
    this.stagedDirs = snap.stagedDirs;
  }

  private async withMutation<T>(fn: () => T | Promise<T>): Promise<T> {
    if (this.readOnly) throw errorWithCode('Archive is open read-only', 'EACCES');
    if (this.closed) throw errorWithCode('Archive is closed', 'EBADF');
    if (this.batchDepth > 0) return fn();
    const previous = this.snapshot();
    this.batchDepth = 1;
    try {
      const result = await fn();
      await this.commit();
      return result;
    } catch (error) {
      this.restore(previous);
      throw error;
    } finally {
      this.batchDepth = 0;
      if (this.stagedFiles.size === 0 && this.stagedDirs.size === 0) {
        // committed or rolled back
      }
    }
  }

  /** Run a group of mutations as one atomic archive replacement. */
  runTransaction<T>(fn: () => Promise<T> | T): Promise<T> {
    return this.withMutation(fn);
  }

  private lockExpired(lockPath: string): boolean {
    try {
      return Date.now() - statSync(lockPath).mtimeMs > LOCK_LEASE_MS;
    } catch {
      return true;
    }
  }

  private acquireLock(): void {
    const lockPath = join(dirname(this.filePath), `.${basename(this.filePath)}.cartapacio-lock`);
    const token = randomUUID();
    const payload: LockRecord = { token, pid: process.pid, startedAt: Date.now() };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        writeFileSync(lockPath, JSON.stringify(payload), { flag: 'wx', mode: 0o600 });
        this.lockPath = lockPath;
        this.lockToken = token;
        this.startHeartbeat(lockPath, token);
        return;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        let existing: LockRecord | null;
        try {
          existing = JSON.parse(readFileSync(lockPath, 'utf8')) as LockRecord;
        } catch {
          existing = null;
        }
        const stale =
          !existing ||
          !Number.isInteger(existing.pid) ||
          !pidAlive(existing.pid) ||
          this.lockExpired(lockPath);
        if (stale) {
          try {
            rmSync(lockPath, { force: true });
          } catch {
            // retry acquisition
          }
          continue;
        }
        throw new Error('Notebook archive is locked by another process', { cause: error });
      }
    }
    throw new Error('Could not acquire notebook archive lock');
  }

  private startHeartbeat(lockPath: string, token: string): void {
    const interval = setInterval(() => {
      try {
        const existing = JSON.parse(readFileSync(lockPath, 'utf8')) as LockRecord;
        if (existing.token !== token) return;
        const now = new Date();
        utimesSync(lockPath, now, now);
      } catch {
        // lock removed or replaced; commit will report the lost lock
      }
    }, LOCK_HEARTBEAT_MS);
    interval.unref?.();
    this.lockHeartbeat = interval;
  }

  private verifyLock(): void {
    if (!this.lockPath || !this.lockToken) return;
    try {
      const existing = JSON.parse(readFileSync(this.lockPath, 'utf8')) as LockRecord;
      if (existing.token !== this.lockToken) {
        throw errorWithCode('ECONFLICT: archive writer lock lost', 'ECONFLICT');
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('ECONFLICT')) throw error;
      throw errorWithCode('ECONFLICT: archive writer lock lost', 'ECONFLICT');
    }
  }

  private releaseLock(): void {
    if (this.lockHeartbeat) {
      clearInterval(this.lockHeartbeat);
      this.lockHeartbeat = null;
    }
    if (!this.lockPath || !this.lockToken) return;
    try {
      const existing = JSON.parse(readFileSync(this.lockPath, 'utf8')) as LockRecord;
      if (existing.token === this.lockToken) rmSync(this.lockPath, { force: true });
    } catch {
      // best effort release
    }
    this.lockPath = null;
    this.lockToken = null;
  }

  /** Reload committed state after an external archive replacement. */
  reload(): Promise<void> {
    const bytes = readFileSync(this.filePath);
    const records = readZipArchive(bytes);
    const entries = new Map<string, ZipEntryRecord>();
    const dirs = new Set<string>();
    const dirRecords = new Map<string, ZipEntryRecord>();
    for (const record of records) {
      if (record.isDirectory) {
        dirs.add(record.name);
        dirRecords.set(record.name, record);
      } else entries.set(record.name, record);
    }
    this.entries = entries;
    this.dirs = dirs;
    this.dirRecords = dirRecords;
    this.stagedFiles.clear();
    this.stagedDirs.clear();
    this.fingerprint = {
      sha256: sha256(bytes),
      size: bytes.length,
      mtimeMs: statSync(this.filePath).mtimeMs
    };
    return Promise.resolve();
  }

  /** Release lock and mark adapter closed. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.releaseLock();
    try {
      void this.executor.close?.();
    } catch {
      // best effort executor shutdown
    }
  }

  /** Current committed fingerprint plus file mtime/size for watcher checks. */
  currentFingerprint(): Fingerprint {
    return { ...this.fingerprint };
  }

  private async commit(): Promise<void> {
    if (this.stagedFiles.size === 0 && this.stagedDirs.size === 0) return;
    const nextEntries = new Map(this.entries);
    const nextDirs = new Set(this.dirs);
    const nextDirRecords = new Map(this.dirRecords);
    for (const [rel, value] of this.stagedFiles) {
      if (value === null) {
        nextEntries.delete(rel);
      } else if (Buffer.isBuffer(value)) {
        const existing = nextEntries.get(rel);
        nextEntries.set(
          rel,
          await encodeZipEntryAsync(rel, value, {
            mtimeMs: Date.now(),
            ...(existing ? { externalAttrs: existing.externalAttrs } : {})
          })
        );
      } else {
        nextEntries.set(rel, { ...value, name: rel });
      }
    }
    for (const [rel, present] of this.stagedDirs) {
      if (present) nextDirs.add(rel);
      else nextDirs.delete(rel);
    }
    for (const [rel] of nextEntries) {
      const parent = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
      if (parent === '') continue;
      let cur = '';
      for (const segment of parent.split('/')) {
        cur = cur === '' ? segment : `${cur}/${segment}`;
        nextDirs.add(cur);
      }
    }
    const records: ZipEntryRecord[] = [];
    for (const dir of [...nextDirs].sort()) {
      let record = nextDirRecords.get(dir);
      if (!record) {
        record = encodeZipEntry(dir, Buffer.alloc(0), {
          isDirectory: true,
          mtimeMs: Date.now()
        });
        nextDirRecords.set(dir, record);
      }
      records.push(record);
    }
    for (const dir of [...nextDirRecords.keys()]) {
      if (!nextDirs.has(dir)) nextDirRecords.delete(dir);
    }
    for (const rel of [...nextEntries.keys()].sort()) {
      records.push(nextEntries.get(rel)!);
    }
    const chunks = zipArchiveChunks(records);
    const temporary = join(
      dirname(this.filePath),
      `.${basename(this.filePath)}.tmp-${process.pid}-${randomUUID().slice(0, 8)}`
    );
    const originalMode = statSync(this.filePath).mode & 0o777;
    try {
      await this.executor.writeTempArchive(temporary, chunks, originalMode);
      this.verifyLock();
      const currentHash = await this.executor.hashFile(this.filePath);
      if (currentHash !== this.fingerprint.sha256) {
        throw errorWithCode('ECONFLICT: archive changed externally', 'ECONFLICT');
      }
      const nextHash = await this.executor.hashFile(temporary);
      renameSync(temporary, this.filePath);
      try {
        await this.executor.fsyncDirectory(dirname(this.filePath));
      } catch {
        // directory fsync is best effort on unsupported filesystems
      }
      const stat = statSync(this.filePath);
      this.entries = nextEntries;
      this.dirs = nextDirs;
      this.dirRecords = nextDirRecords;
      this.stagedFiles.clear();
      this.stagedDirs.clear();
      this.commitCount += 1;
      this.fingerprint = {
        sha256: nextHash,
        size: stat.size,
        mtimeMs: stat.mtimeMs
      };
    } catch (error) {
      try {
        await this.executor.unlink(temporary);
      } catch {
        // ignore temp cleanup failure
      }
      throw error;
    }
  }

  private effectiveFileNames(): Set<string> {
    const names = new Set<string>();
    for (const [name, record] of this.entries) {
      void record;
      if (!this.stagedFiles.has(name)) names.add(name);
    }
    for (const [name, value] of this.stagedFiles) {
      if (value !== null) names.add(name);
    }
    return names;
  }

  private directoryExists(rel: string): boolean {
    if (rel === '') return true;
    const staged = this.stagedDirs.get(rel);
    if (staged !== undefined) return staged;
    if (this.dirs.has(rel)) return true;
    const prefix = `${rel}/`;
    for (const name of this.effectiveFileNames()) if (name.startsWith(prefix)) return true;
    for (const [dir, present] of this.stagedDirs)
      if (present && dir.startsWith(prefix)) return true;
    for (const dir of this.dirs)
      if (dir.startsWith(prefix) && this.stagedDirs.get(dir) !== false) return true;
    return false;
  }

  private fileBytes(rel: string, maxBytes?: number): Buffer | null {
    if (this.stagedFiles.has(rel)) {
      const staged = this.stagedFiles.get(rel);
      if (staged === null || staged === undefined) return null;
      if (Buffer.isBuffer(staged)) {
        return Buffer.from(maxBytes !== undefined ? staged.subarray(0, maxBytes) : staged);
      }
      const bytes = extractZipEntry(staged);
      return maxBytes !== undefined ? bytes.subarray(0, maxBytes) : bytes;
    }
    const record = this.entries.get(rel);
    if (!record || record.isDirectory) return null;
    const bytes = extractZipEntry(record);
    return maxBytes !== undefined ? bytes.subarray(0, maxBytes) : bytes;
  }

  async listDir(rel: StoragePath): Promise<DirEntry[]> {
    if (rel !== null && !this.directoryExists(rel)) throw errorWithCode('ENOENT', 'ENOENT');
    const prefix = rel === null ? '' : `${rel}/`;
    const result = new Map<string, DirEntry>();
    for (const name of this.effectiveFileNames()) {
      if (!name.startsWith(prefix)) continue;
      const rest = name.slice(prefix.length);
      if (rest === '') continue;
      const slash = rest.indexOf('/');
      if (slash >= 0) {
        const segment = rest.slice(0, slash);
        result.set(segment, { name: segment, kind: 'dir' });
      } else {
        result.set(rest, { name: rest, kind: 'file' });
      }
    }
    const allDirs = new Set([
      ...this.dirs,
      ...[...this.stagedDirs].filter(([, v]) => v).map(([k]) => k)
    ]);
    for (const dir of allDirs) {
      if (this.stagedDirs.get(dir) === false) continue;
      if (!dir.startsWith(prefix)) continue;
      const rest = dir.slice(prefix.length);
      if (rest === '') continue;
      const slash = rest.indexOf('/');
      const segment = slash >= 0 ? rest.slice(0, slash) : rest;
      if (segment !== '' && !result.has(segment))
        result.set(segment, { name: segment, kind: 'dir' });
    }
    return [...result.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  async stat(rel: StoragePath): Promise<FileStat | null> {
    if (rel === null) return { kind: 'dir', size: 0, mtimeMs: 0 };
    if (this.stagedFiles.has(rel)) {
      const value = this.stagedFiles.get(rel);
      if (value === null || value === undefined) return null;
      if (Buffer.isBuffer(value)) return { kind: 'file', size: value.length, mtimeMs: Date.now() };
      return {
        kind: 'file',
        size: value.uncompressedSize,
        mtimeMs: value.mtimeMs,
        mode: (value.externalAttrs >>> 16) & 0o7777 || 0o644
      };
    }
    const record = this.entries.get(rel);
    if (record && !record.isDirectory) {
      return {
        kind: 'file',
        size: record.uncompressedSize,
        mtimeMs: record.mtimeMs,
        mode: (record.externalAttrs >>> 16) & 0o7777 || 0o644
      };
    }
    if (this.directoryExists(rel)) return { kind: 'dir', size: 0, mtimeMs: 0 };
    return null;
  }

  async readBytes(rel: RelPath, opts: { maxBytes?: number } = {}): Promise<Uint8Array> {
    const bytes = this.fileBytes(rel, opts.maxBytes);
    if (bytes === null) throw errorWithCode(`ENOENT: ${rel}`, 'ENOENT');
    return new Uint8Array(bytes);
  }

  async readText(rel: RelPath, opts: { maxBytes?: number } = {}): Promise<string> {
    const bytes = await this.readBytes(rel, opts);
    return new TextDecoder('utf-8', { fatal: opts.maxBytes === undefined }).decode(bytes);
  }

  async writeAtomic(
    rel: RelPath,
    bytes: Uint8Array,
    opts: WriteOptions = {}
  ): Promise<WriteResult> {
    return this.withMutation(() => {
      const existing = this.effectiveBaselineSync(rel);
      if (opts.expected) {
        if (
          existing.exists !== opts.expected.exists ||
          (existing.exists &&
            (existing.hash !== opts.expected.hash || existing.size !== opts.expected.size))
        ) {
          throw errorWithCode('ECONFLICT: baseline mismatch', 'ECONFLICT');
        }
      }
      if (opts.exclusive && existing.exists) throw errorWithCode('EEXIST', 'EEXIST');
      if (this.directoryExists(rel)) throw errorWithCode('EISDIR', 'EISDIR');
      const buffer = Buffer.from(bytes);
      this.stagedFiles.set(rel, buffer);
      // Remove stale explicit dir false marker if any.
      if (this.stagedDirs.get(rel) === true) this.stagedDirs.delete(rel);
      return {
        stat: { kind: 'file', size: buffer.length, mtimeMs: Date.now() },
        hash: sha256(buffer)
      };
    });
  }

  async writeExclusive(
    rel: RelPath,
    bytes: Uint8Array,
    opts: WriteOptions = {}
  ): Promise<WriteResult> {
    return this.writeAtomic(rel, bytes, { ...opts, exclusive: true });
  }

  async mkdir(rel: RelPath, opts: { recursive?: boolean } = {}): Promise<void> {
    await this.withMutation(() => {
      if (this.effectiveFileNames().has(rel)) throw errorWithCode('EEXIST', 'EEXIST');
      if (!opts.recursive) {
        const parent = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : null;
        if (parent && !this.directoryExists(parent)) throw errorWithCode('ENOENT', 'ENOENT');
      }
      this.stagedDirs.set(rel, true);
    });
  }

  async rename(from: RelPath, to: RelPath, opts: WriteOptions = {}): Promise<void> {
    await this.withMutation(() => {
      void opts;
      const names = [...this.effectiveFileNames()].filter(
        (name) => name === from || name.startsWith(`${from}/`)
      );
      if (names.length === 0 && !this.directoryExists(from))
        throw errorWithCode('ENOENT', 'ENOENT');
      if (this.effectiveFileNames().has(to) || this.directoryExists(to))
        throw errorWithCode('EEXIST', 'EEXIST');
      for (const name of names) {
        const destination = `${to}${name.slice(from.length)}`;
        let staged: StagedFileValue;
        if (this.stagedFiles.has(name)) {
          const value = this.stagedFiles.get(name);
          if (value === null || value === undefined) continue;
          staged = Buffer.isBuffer(value) ? Buffer.from(value) : { ...value, name: destination };
        } else {
          const record = this.entries.get(name);
          if (!record) continue;
          staged = { ...record, name: destination };
        }
        this.stagedFiles.set(name, null);
        this.stagedFiles.set(destination, staged);
      }
      const dirs = new Set([
        ...this.dirs,
        ...[...this.stagedDirs].filter(([, present]) => present).map(([dir]) => dir)
      ]);
      for (const dir of [...dirs]) {
        if (dir === from || dir.startsWith(`${from}/`)) {
          this.stagedDirs.set(dir, false);
          this.stagedDirs.set(`${to}${dir.slice(from.length)}`, true);
        }
      }
    });
  }

  async remove(rel: RelPath): Promise<void> {
    await this.withMutation(() => {
      if (!this.effectiveFileNames().has(rel)) throw errorWithCode('ENOENT', 'ENOENT');
      this.stagedFiles.set(rel, null);
    });
  }

  async removeTree(rel: RelPath): Promise<void> {
    await this.withMutation(() => {
      for (const name of this.effectiveFileNames()) {
        if (name === rel || name.startsWith(`${rel}/`)) this.stagedFiles.set(name, null);
      }
      for (const dir of new Set([
        ...this.dirs,
        ...[...this.stagedDirs].filter(([, present]) => present).map(([name]) => name)
      ])) {
        if (dir === rel || dir.startsWith(`${rel}/`)) this.stagedDirs.set(dir, false);
      }
    });
  }

  async copyFile(from: RelPath, to: RelPath, opts: WriteOptions = {}): Promise<WriteResult> {
    const bytes = await this.readBytes(from);
    return this.writeAtomic(to, bytes, opts);
  }

  async hash(rel: RelPath): Promise<string | null> {
    try {
      const bytes = this.fileBytes(rel);
      return bytes === null ? null : sha256(bytes);
    } catch {
      return null;
    }
  }

  private effectiveBaselineSync(rel: string): FileBaseline {
    if (this.stagedFiles.has(rel)) {
      const value = this.stagedFiles.get(rel);
      if (value === null || value === undefined) {
        return { hash: '', size: 0, mtimeMs: 0, exists: false };
      }
      if (Buffer.isBuffer(value)) {
        return { hash: sha256(value), size: value.length, mtimeMs: Date.now(), exists: true };
      }
      const bytes = extractZipEntry(value);
      return {
        hash: sha256(bytes),
        size: value.uncompressedSize,
        mtimeMs: value.mtimeMs,
        exists: true
      };
    }
    const record = this.entries.get(rel);
    if (record && !record.isDirectory) {
      const bytes = extractZipEntry(record);
      return {
        hash: sha256(bytes),
        size: record.uncompressedSize,
        mtimeMs: record.mtimeMs,
        exists: true
      };
    }
    return { hash: '', size: 0, mtimeMs: 0, exists: false };
  }

  async baseline(rel: RelPath): Promise<FileBaseline> {
    try {
      return this.effectiveBaselineSync(rel);
    } catch {
      return { hash: '', size: 0, mtimeMs: 0, exists: false };
    }
  }

  private rawKey(rel: string): string {
    validateReservedPath(rel);
    return rel;
  }

  private rawStageFile(rel: string, bytes: Buffer): void {
    const key = this.rawKey(rel);
    this.stagedFiles.set(key, bytes);
    this.stagedDirs.delete(key);
  }

  private rawStageDir(rel: string, present: boolean): void {
    const key = this.rawKey(rel);
    this.stagedDirs.set(key, present);
  }

  private rawRemoveTree(rel: string): void {
    validateReservedPath(rel);
    for (const name of this.effectiveFileNames()) {
      if (name === rel || name.startsWith(`${rel}/`)) this.stagedFiles.set(name, null);
    }
    for (const dir of new Set([
      ...this.dirs,
      ...[...this.stagedDirs].filter(([, present]) => present).map(([name]) => name)
    ])) {
      if (dir === rel || dir.startsWith(`${rel}/`)) this.stagedDirs.set(dir, false);
    }
  }

  private rawListDir(rel: string): DirEntry[] {
    validateReservedPath(rel);
    const prefix = `${rel}/`;
    const result = new Map<string, DirEntry>();
    for (const name of this.effectiveFileNames()) {
      if (!name.startsWith(prefix)) continue;
      const rest = name.slice(prefix.length);
      if (rest === '') continue;
      const slash = rest.indexOf('/');
      if (slash >= 0) {
        const segment = rest.slice(0, slash);
        result.set(segment, { name: segment, kind: 'dir' });
      } else result.set(rest, { name: rest, kind: 'file' });
    }
    for (const dir of new Set([
      ...this.dirs,
      ...[...this.stagedDirs].filter(([, present]) => present).map(([name]) => name)
    ])) {
      if (!dir.startsWith(prefix) || this.stagedDirs.get(dir) === false) continue;
      const rest = dir.slice(prefix.length);
      if (rest === '') continue;
      const segment = rest.includes('/') ? rest.slice(0, rest.indexOf('/')) : rest;
      if (!result.has(segment)) result.set(segment, { name: segment, kind: 'dir' });
    }
    return [...result.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  private async rawRead(rel: string): Promise<Uint8Array> {
    validateReservedPath(rel);
    const tempAreaBytes = this.fileBytesForRaw(rel);
    if (tempAreaBytes === null) throw errorWithCode(`ENOENT: ${rel}`, 'ENOENT');
    return new Uint8Array(tempAreaBytes);
  }

  private fileBytesForRaw(rel: string): Buffer | null {
    if (this.stagedFiles.has(rel)) {
      const value = this.stagedFiles.get(rel);
      if (!value) return null;
      return Buffer.isBuffer(value) ? Buffer.from(value) : extractZipEntry(value);
    }
    const record = this.entries.get(rel);
    if (!record || record.isDirectory) return null;
    return extractZipEntry(record);
  }
}
