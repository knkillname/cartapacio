/**
 * Injectable storage I/O executor. Small files use a synchronous fast path;
 * large hashing runs in a lazily started worker thread with an async WebCrypto
 * fallback, while large writes/fsync use async filesystem operations.
 */

import { createHash, webcrypto } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  copyFileSync,
  fsyncSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { open, readFile, writeFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';

/** Files above this size use worker/async hashing and writes; smaller stay sync. */
export const LARGE_IO_THRESHOLD = 1024 * 1024;

const WORKER_SCRIPT = `
const { parentPort } = require('node:worker_threads');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
parentPort.on('message', (message) => {
  try {
    const bytes = message.type === 'file' ? readFileSync(message.path) : message.bytes;
    const hash = createHash('sha256').update(bytes).digest('hex');
    parentPort.postMessage({ id: message.id, hash });
  } catch (error) {
    parentPort.postMessage({
      id: message.id,
      error: error && error.message ? error.message : String(error),
      code: error && error.code
    });
  }
});
`;

/** Minimal executor surface consumed by NodeStorageAdapter. */
export interface StorageIoExecutor {
  /** Compute a SHA-256 hex digest for bytes. */
  hashBytes(bytes: Uint8Array): Promise<string>;
  /** Read and hash one whole file. */
  hashFile(absolute: string): Promise<string>;
  /** Read one whole file. */
  readFile(absolute: string): Promise<Uint8Array>;
  /** Create one new file exclusively and write all bytes. */
  writeFileExclusive(absolute: string, bytes: Uint8Array, mode: number): Promise<void>;
  /** Change file permissions. */
  chmod(absolute: string, mode: number): Promise<void>;
  /** Fsync one file. */
  fsyncFile(absolute: string): Promise<void>;
  /** Fsync one directory. */
  fsyncDirectory(absolute: string): Promise<void>;
  /** Rename one path. */
  rename(from: string, to: string): Promise<void>;
  /** Remove one file. */
  unlink(absolute: string): Promise<void>;
  /** Copy one file with explicit flags. */
  copyFile(from: string, to: string, flags: number): Promise<void>;
  /** Release any worker resources owned by the executor. */
  close?(): Promise<void> | void;
}

interface PendingHash {
  resolve(hash: string): void;
  reject(error: Error): void;
}

/** Default hybrid executor: sync small-file fast path, worker/async large I/O. */
export class AsyncStorageIoExecutor implements StorageIoExecutor {
  private worker: Worker | null = null;
  private workerFailed = false;
  private nextId = 1;
  private readonly pending = new Map<number, PendingHash>();

  async hashBytes(bytes: Uint8Array): Promise<string> {
    if (bytes.byteLength <= LARGE_IO_THRESHOLD) return hexSha256(bytes);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    try {
      return await this.requestWorker({ type: 'bytes', bytes: copy }, [copy.buffer]);
    } catch {
      return hexSha256(bytes);
    }
  }

  async hashFile(absolute: string): Promise<string> {
    try {
      if (statSync(absolute).size <= LARGE_IO_THRESHOLD) {
        return hexSha256(new Uint8Array(readFileSync(absolute)));
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      throw error;
    }
    try {
      return await this.requestWorker({ type: 'file', path: absolute });
    } catch {
      const bytes = new Uint8Array(await readFile(absolute));
      return this.hashSubtle(bytes);
    }
  }

  async readFile(absolute: string): Promise<Uint8Array> {
    try {
      if (statSync(absolute).size <= LARGE_IO_THRESHOLD) {
        return new Uint8Array(readFileSync(absolute));
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      throw error;
    }
    return new Uint8Array(await readFile(absolute));
  }

  async writeFileExclusive(absolute: string, bytes: Uint8Array, mode: number): Promise<void> {
    if (bytes.byteLength <= LARGE_IO_THRESHOLD) {
      writeFileSync(absolute, bytes, { flag: 'wx', mode });
      return;
    }
    await writeFile(absolute, bytes, { flag: 'wx', mode });
  }

  async chmod(absolute: string, mode: number): Promise<void> {
    chmodSync(absolute, mode);
  }

  async fsyncFile(absolute: string): Promise<void> {
    const size = statSync(absolute).size;
    if (size <= LARGE_IO_THRESHOLD) {
      const fd = openSync(absolute, 'r+');
      try {
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      return;
    }
    const handle = await open(absolute, 'r+');
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  }

  async fsyncDirectory(absolute: string): Promise<void> {
    const fd = openSync(absolute, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  }

  async rename(from: string, to: string): Promise<void> {
    renameSync(from, to);
  }

  async unlink(absolute: string): Promise<void> {
    unlinkSync(absolute);
  }

  async copyFile(from: string, to: string, flags: number): Promise<void> {
    copyFileSync(from, to, flags);
  }

  close(): void {
    const worker = this.worker;
    this.worker = null;
    this.workerFailed = true;
    for (const pending of this.pending.values()) {
      pending.reject(new Error('storage io executor closed'));
    }
    this.pending.clear();
    if (worker) void worker.terminate();
  }

  private async hashSubtle(bytes: Uint8Array): Promise<string> {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await webcrypto.subtle.digest('SHA-256', copy);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  private ensureWorker(): Worker | null {
    if (this.workerFailed) return null;
    if (this.worker) return this.worker;
    try {
      const worker = new Worker(WORKER_SCRIPT, { eval: true });
      worker.on('message', (message: unknown) => {
        const data = message as { id?: number; hash?: string; error?: string; code?: string };
        if (data.id === undefined) return;
        const pending = this.pending.get(data.id);
        if (!pending) return;
        this.pending.delete(data.id);
        if (this.pending.size === 0) worker.unref();
        if (data.error !== undefined) {
          const error = new Error(data.error) as NodeJS.ErrnoException;
          if (data.code) error.code = data.code;
          pending.reject(error);
        } else {
          pending.resolve(data.hash ?? '');
        }
      });
      worker.on('error', (error) =>
        this.failWorker(error instanceof Error ? error : new Error(String(error)))
      );
      worker.on('exit', (code) => {
        if (this.worker === worker) {
          this.failWorker(new Error(`storage hash worker exited (${code})`));
        }
      });
      worker.unref();
      this.worker = worker;
      return worker;
    } catch {
      this.workerFailed = true;
      return null;
    }
  }

  private requestWorker(
    message: { type: 'bytes'; bytes: Uint8Array } | { type: 'file'; path: string },
    transfer?: ArrayBuffer[]
  ): Promise<string> {
    const worker = this.ensureWorker();
    if (!worker) return Promise.reject(new Error('storage hash worker unavailable'));
    const id = this.nextId++;
    return new Promise<string>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.ref();
      try {
        worker.postMessage({ ...message, id }, transfer);
      } catch (error) {
        this.pending.delete(id);
        if (this.pending.size === 0) worker.unref();
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private failWorker(error: Error): void {
    this.workerFailed = true;
    const worker = this.worker;
    this.worker = null;
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
    if (worker) void worker.terminate();
  }
}

/** Sync SHA-256 helper used for small files and worker fallback. */
function hexSha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
