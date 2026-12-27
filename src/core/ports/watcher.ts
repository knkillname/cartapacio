/** Debounced external filesystem watcher port. */

import type { FileChange, WorkspaceId } from '../model/types.js';

/** Watches one workspace root and emits coalesced change batches. */
export interface FileWatcher {
  readonly available: boolean;
  watch(workspace: WorkspaceId, onChange: (batch: FileChange[]) => void): () => void;
}
