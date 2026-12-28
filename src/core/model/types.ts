/** Shared serializable core DTOs and capability declarations. */

import type { RelPath } from './paths.js';

/** Opaque workspace identifier issued by a platform host after trusted selection. */
export type WorkspaceId = string & { readonly __brand: 'WorkspaceId' };

/** Filesystem entry kind exposed by storage adapters. */
export type EntryKind = 'file' | 'dir' | 'symlink' | 'other';

/** One directory entry without following symlinks. */
export interface DirEntry {
  name: string;
  kind: EntryKind;
}

/** File metadata required by core use cases. */
export interface FileStat {
  kind: EntryKind;
  size: number;
  mtimeMs: number;
  mode?: number;
}

/** Baseline captured at load/last save and checked before overwriting. */
export interface FileBaseline {
  hash: string;
  size: number;
  mtimeMs: number;
  exists: boolean;
}

/** Conflict classification for a save target. */
export type SaveConflict = 'unchanged' | 'modified-note' | 'missing' | 'non-note';

/** Capabilities advertised by a storage adapter implementation. */
export interface StorageCapabilities {
  atomicRename: boolean;
  fsyncFile: boolean;
  fsyncDir: boolean;
  preserveMode: boolean;
  symlinks: boolean;
  exclusiveCreate: boolean;
  moveDirectory: boolean;
  contentHash: 'sha256' | 'none';
}

/** Result of an atomic or exclusive write. */
export interface WriteResult {
  stat: FileStat;
  hash: string;
}

/** Options governing write conflict checks and metadata preservation. */
export interface WriteOptions {
  expected?: FileBaseline;
  exclusive?: boolean;
  createParents?: boolean;
  preserveMode?: boolean;
}

/** One notebook page discovered by scanning or tree assembly. */
export interface PageNode {
  name: string;
  basePath: RelPath;
  hasContentFile: boolean;
  subpages: PageNode[];
}

/** Serializable notebook snapshot delivered to the renderer. */
export interface NotebookSnapshot {
  workspaceId: WorkspaceId;
  rootDisplayPath: string;
  pages: PageNode[];
  generatedAt: number;
}

/** File change kind emitted by a watcher adapter. */
export interface FileChange {
  path: RelPath;
  kind: 'created' | 'changed' | 'deleted' | 'renamed';
  oldPath?: RelPath;
}

/** Platform system appearance snapshot. */
export interface SystemAppearance {
  dark: boolean;
  highContrast: boolean;
  accent?: string;
  foreground?: string;
  background?: string;
  textScale: number;
  monospaceFont?: string;
}

/** Structured error codes used across IPC and application boundaries. */
export type CoreErrorCode =
  | 'invalid-path'
  | 'invalid-input'
  | 'not-found'
  | 'already-exists'
  | 'conflict'
  | 'not-a-note'
  | 'not-active-project'
  | 'open-tasks'
  | 'source-removal-failed'
  | 'io'
  | 'cancelled'
  | 'unauthorized'
  | 'unsupported';

/** Serializable error shape returned by core use cases and IPC handlers. */
export interface CoreError {
  code: CoreErrorCode;
  message: string;
  path?: string;
  detail?: string;
}

/** Result union used by fallible core operations. */
export type CoreResult<T> = { ok: true; value: T } | { ok: false; error: CoreError };

/** Construct a successful result. */
export function ok<T>(value: T): CoreResult<T> {
  return { ok: true, value };
}

/** Construct a failed result. */
export function err<T = never>(error: CoreError): CoreResult<T> {
  return { ok: false, error };
}
