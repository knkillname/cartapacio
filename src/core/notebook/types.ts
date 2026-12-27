/** Shared notebook domain types for management and restore snapshots. */

import type { RelPath } from '../model/paths.js';

/** Exact snapshot of a file inside a deleted page bundle. */
export interface DeletedFile {
  relativePath: RelPath;
  bytes: Uint8Array;
}

/** Exact snapshot of a deleted page subtree for undo/trash restore. */
export interface DeletedPage {
  basePath: RelPath;
  contentBytes: Uint8Array | null;
  directories: RelPath[];
  files: DeletedFile[];
}

/** Result of renaming or moving a page. */
export interface PageChange {
  oldBase: RelPath;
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
    readonly code: NotebookErrorCode,
    message: string,
    readonly path?: string
  ) {
    super(message);
    this.name = 'NotebookError';
  }
}
