/** Shared notebook domain types for management and restore snapshots. */

import type { PathProblem, RelPath } from '../model/paths.js';

/** Exact snapshot of a file inside a deleted page bundle. */
export interface DeletedFile {
  /** Documented `relativePath` property value. */
  relativePath: RelPath;
  /** Documented `bytes` property value. */
  bytes: Uint8Array;
}

/** Exact snapshot of a deleted page subtree for undo/trash restore. */
export interface DeletedPage {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentBytes` property value. */
  contentBytes: Uint8Array | null;
  /** Documented `directories` property value. */
  directories: RelPath[];
  /** Documented `files` property value. */
  files: DeletedFile[];
}

/** Result of renaming or moving a page. */
export interface PageChange {
  /** Documented `oldBase` property value. */
  oldBase: RelPath;
  /** Documented `newBase` property value. */
  newBase: RelPath;
}

/** Structured notebook error kinds. */
export type NotebookErrorCode =
  | 'invalid-path'
  | 'already-exists'
  | 'not-found'
  | 'empty-title'
  | 'empty-name'
  | 'same-location'
  | 'move-into-descendant'
  | 'unsupported-entry'
  | 'io'
  | 'cancelled'
  | 'blocked';

/** Notebook error with optional path. */
export class NotebookError extends Error {
  constructor(
    /** Structured error code for the failed page operation. */
    readonly code: NotebookErrorCode,
    message: string,
    /** Optional offending notebook-relative page path. */
    readonly path?: string,
    /** Structured path validation problem when a path failed validation. */
    readonly pathProblem?: PathProblem
  ) {
    super(message);
    this.name = 'NotebookError';
  }
}
