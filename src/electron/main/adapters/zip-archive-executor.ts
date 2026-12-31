/**
 * Injectable async executor for ZIP archive temp writes/fsync and hashing.
 * The main adapter retains lock/fingerprint validation and the final rename.
 */

import { closeSync, fsyncSync, openSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import {
  AsyncStorageIoExecutor,
  LARGE_IO_THRESHOLD,
  type StorageIoExecutor
} from './storage-io-executor.js';

/** Minimal archive executor surface consumed by ZipStorageAdapter commits. */
export interface ZipArchiveExecutor {
  /** Hash one archive file asynchronously. */
  hashFile(path: string): Promise<string>;
  /** Write all archive chunks to one exclusive temp file, fsync, and close it. */
  writeTempArchive(path: string, chunks: readonly Buffer[], mode: number): Promise<void>;
  /** Remove one temp file after a failed or rolled-back commit. */
  unlink(path: string): Promise<void>;
  /** Fsync the archive directory (best effort in the adapter). */
  fsyncDirectory(path: string): Promise<void>;
  /** Release any worker resources owned by the executor. */
  close?(): Promise<void> | void;
}

/** Default executor using streaming fs/promises writes and async hashing. */
export class AsyncZipArchiveExecutor implements ZipArchiveExecutor {
  constructor(private readonly io: StorageIoExecutor = new AsyncStorageIoExecutor()) {}

  hashFile(path: string): Promise<string> {
    return this.io.hashFile(path);
  }

  async writeTempArchive(path: string, chunks: readonly Buffer[], mode: number): Promise<void> {
    const totalBytes = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    if (totalBytes <= LARGE_IO_THRESHOLD) {
      writeFileSync(path, Buffer.concat(chunks, totalBytes), { flag: 'wx', mode });
      const fd = openSync(path, 'r+');
      try {
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      return;
    }
    const handle = await open(path, 'wx', mode);
    const batchSize = 256 * 1024;
    let pending: Buffer[] = [];
    let pendingBytes = 0;
    const flush = async (): Promise<void> => {
      if (pendingBytes === 0) return;
      const batch = pending.length === 1 ? pending[0]! : Buffer.concat(pending, pendingBytes);
      pending = [];
      pendingBytes = 0;
      await handle.write(batch);
    };
    try {
      for (const chunk of chunks) {
        if (chunk.length === 0) continue;
        if (chunk.length >= batchSize) {
          await flush();
          await handle.write(chunk);
          continue;
        }
        if (pendingBytes + chunk.length > batchSize) await flush();
        pending.push(chunk);
        pendingBytes += chunk.length;
      }
      await flush();
      await handle.sync();
    } finally {
      await handle.close();
    }
  }

  unlink(path: string): Promise<void> {
    return this.io.unlink(path);
  }

  fsyncDirectory(path: string): Promise<void> {
    return this.io.fsyncDirectory(path);
  }

  close(): Promise<void> | void {
    return this.io.close?.();
  }
}
