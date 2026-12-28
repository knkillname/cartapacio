/** Shared serializable core DTOs and capability declarations. */

import type { PathProblem } from './paths.js';
import type { RelPath } from './paths.js';

/** Opaque workspace identifier issued by a platform host after trusted selection. */
export type WorkspaceId = string & {
  /** Documented `__brand` property value. */
  readonly __brand: 'WorkspaceId';
};

/** Filesystem entry kind exposed by storage adapters. */
export type EntryKind = 'file' | 'dir' | 'symlink' | 'other';

/** One directory entry without following symlinks. */
export interface DirEntry {
  /** Documented `name` property value. */
  name: string;
  /** Documented `kind` property value. */
  kind: EntryKind;
}

/** File metadata required by core use cases. */
export interface FileStat {
  /** Documented `kind` property value. */
  kind: EntryKind;
  /** Documented `size` property value. */
  size: number;
  /** Documented `mtimeMs` property value. */
  mtimeMs: number;
  /** Documented `mode` property value. */
  mode?: number;
}

/** Baseline captured at load/last save and checked before overwriting. */
export interface FileBaseline {
  /** Documented `hash` property value. */
  hash: string;
  /** Documented `size` property value. */
  size: number;
  /** Documented `mtimeMs` property value. */
  mtimeMs: number;
  /** Documented `exists` property value. */
  exists: boolean;
}

/** Conflict classification for a save target. */
export type SaveConflict = 'unchanged' | 'modified-note' | 'missing' | 'non-note';

/** Capabilities advertised by a storage adapter implementation. */
export interface StorageCapabilities {
  /** Documented `atomicRename` property value. */
  atomicRename: boolean;
  /** Documented `fsyncFile` property value. */
  fsyncFile: boolean;
  /** Documented `fsyncDir` property value. */
  fsyncDir: boolean;
  /** Documented `preserveMode` property value. */
  preserveMode: boolean;
  /** Documented `symlinks` property value. */
  symlinks: boolean;
  /** Documented `exclusiveCreate` property value. */
  exclusiveCreate: boolean;
  /** Documented `moveDirectory` property value. */
  moveDirectory: boolean;
  /** Documented `contentHash` property value. */
  contentHash: 'sha256' | 'none';
}

/** Result of an atomic or exclusive write. */
export interface WriteResult {
  /** Documented `stat` property value. */
  stat: FileStat;
  /** Documented `hash` property value. */
  hash: string;
}

/** Options governing write conflict checks and metadata preservation. */
export interface WriteOptions {
  /** Documented `expected` property value. */
  expected?: FileBaseline;
  /** Documented `exclusive` property value. */
  exclusive?: boolean;
  /** Documented `createParents` property value. */
  createParents?: boolean;
  /** Documented `preserveMode` property value. */
  preserveMode?: boolean;
}

/** One notebook page discovered by scanning or tree assembly. */
export interface PageNode {
  /** Documented `name` property value. */
  name: string;
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `hasContentFile` property value. */
  hasContentFile: boolean;
  /** Documented `subpages` property value. */
  subpages: PageNode[];
}

/** Serializable notebook snapshot delivered to the renderer. */
export interface NotebookSnapshot {
  /** Documented `workspaceId` property value. */
  workspaceId: WorkspaceId;
  /** Documented `rootDisplayPath` property value. */
  rootDisplayPath: string;
  /** Documented `pages` property value. */
  pages: PageNode[];
  /** Documented `generatedAt` property value. */
  generatedAt: number;
}

/** File change kind emitted by a watcher adapter. */
export interface FileChange {
  /** Documented `path` property value. */
  path: RelPath;
  /** Documented `kind` property value. */
  kind: 'created' | 'changed' | 'deleted' | 'renamed';
  /** Documented `oldPath` property value. */
  oldPath?: RelPath;
}

/** Platform system appearance snapshot. */
export interface SystemAppearance {
  /** Documented `dark` property value. */
  dark: boolean;
  /** Documented `highContrast` property value. */
  highContrast: boolean;
  /** Documented `accent` property value. */
  accent?: string;
  /** Documented `foreground` property value. */
  foreground?: string;
  /** Documented `background` property value. */
  background?: string;
  /** Documented `textScale` property value. */
  textScale: number;
  /** Documented `monospaceFont` property value. */
  monospaceFont?: string;
}

/** Structured error codes used across IPC and application boundaries. */
export type CoreErrorCode =
  | 'invalid-path'
  | 'empty-title'
  | 'empty-name'
  | 'same-location'
  | 'move-into-descendant'
  | 'unsupported-entry'
  | 'blocked'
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
  /** Documented `code` property value. */
  code: CoreErrorCode;
  /** Documented `message` property value. */
  message: string;
  /** Documented `path` property value. */
  path?: string;
  /** Documented `detail` property value. */
  detail?: string;
  /** Documented `pathProblem` property value. */
  pathProblem?: PathProblem;
}

/** Result union used by fallible core operations. */
export type CoreResult<T> =
  | {
      /** Documented `ok` property value. */
      ok: true;
      /** Documented `value` property value. */
      value: T;
    }
  | {
      /** Documented `ok` property value. */
      ok: false;
      /** Documented `error` property value. */
      error: CoreError;
    };

/** Construct a successful result. */
export function ok<T>(value: T): CoreResult<T> {
  return { ok: true, value };
}

/** Construct a failed result. */
export function err<T = never>(error: CoreError): CoreResult<T> {
  return { ok: false, error };
}
