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

/** Rooted filesystem abstraction with explicit capability guarantees. */
export interface StorageAdapter {
  readonly capabilities: StorageCapabilities;
  listDir(rel: RelPath): Promise<DirEntry[]>;
  stat(rel: RelPath): Promise<FileStat | null>;
  readBytes(rel: RelPath, opts?: { maxBytes?: number }): Promise<Uint8Array>;
  readText(rel: RelPath, opts?: { maxBytes?: number }): Promise<string>;
  writeAtomic(rel: RelPath, bytes: Uint8Array, opts: WriteOptions): Promise<WriteResult>;
  writeExclusive(rel: RelPath, bytes: Uint8Array, opts?: WriteOptions): Promise<WriteResult>;
  mkdir(rel: RelPath, opts?: { recursive?: boolean }): Promise<void>;
  rename(from: RelPath, to: RelPath, opts?: WriteOptions): Promise<void>;
  remove(rel: RelPath): Promise<void>;
  removeTree(rel: RelPath): Promise<void>;
  copyFile(from: RelPath, to: RelPath, opts?: WriteOptions): Promise<WriteResult>;
  hash(rel: RelPath): Promise<string | null>;
  baseline(rel: RelPath): Promise<FileBaseline>;
}
