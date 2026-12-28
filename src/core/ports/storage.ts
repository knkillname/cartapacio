/**
 * Storage port implemented by Node, browser, and future platform adapters.
 * All paths are relative to the adapter's configured root.
 */

import type {
  DirEntry,
  FileBaseline,
  FileStat,
  StorageCapabilities,
  WriteOptions,
  WriteResult
} from '../model/types.js';
import type { RelPath } from '../model/paths.js';

/** Relative path within a storage root; null refers to the root itself. */
export type StoragePath = RelPath | null;

/** Rooted filesystem abstraction with explicit capability guarantees. */
export interface StorageAdapter {
  /** Documented `capabilities` property value. */
  readonly capabilities: StorageCapabilities;
  /** Documented `listDir` operation. */
  listDir(rel: StoragePath): Promise<DirEntry[]>;
  /** Documented `stat` operation. */
  stat(rel: StoragePath): Promise<FileStat | null>;
  /** Documented `readBytes` operation. */
  readBytes(
    rel: RelPath,
    opts?: {
      /** Documented `maxBytes` property value. */
      maxBytes?: number;
    }
  ): Promise<Uint8Array>;
  /** Documented `readText` operation. */
  readText(
    rel: RelPath,
    opts?: {
      /** Documented `maxBytes` property value. */
      maxBytes?: number;
    }
  ): Promise<string>;
  /** Documented `writeAtomic` operation. */
  writeAtomic(rel: RelPath, bytes: Uint8Array, opts: WriteOptions): Promise<WriteResult>;
  /** Documented `writeExclusive` operation. */
  writeExclusive(rel: RelPath, bytes: Uint8Array, opts?: WriteOptions): Promise<WriteResult>;
  /** Documented `mkdir` operation. */
  mkdir(
    rel: RelPath,
    opts?: {
      /** Documented `recursive` property value. */
      recursive?: boolean;
    }
  ): Promise<void>;
  /** Documented `rename` operation. */
  rename(from: RelPath, to: RelPath, opts?: WriteOptions): Promise<void>;
  /** Documented `remove` operation. */
  remove(rel: RelPath): Promise<void>;
  /** Documented `removeTree` operation. */
  removeTree(rel: RelPath): Promise<void>;
  /** Documented `copyFile` operation. */
  copyFile(from: RelPath, to: RelPath, opts?: WriteOptions): Promise<WriteResult>;
  /** Documented `hash` operation. */
  hash(rel: RelPath): Promise<string | null>;
  /** Documented `baseline` operation. */
  baseline(rel: RelPath): Promise<FileBaseline>;
}
