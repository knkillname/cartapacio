/** Debounced external filesystem watcher port. */

import type { FileChange, WorkspaceId } from '../model/types.js';

/** Watches one workspace root and emits coalesced change batches. */
export interface FileWatcher {
  /** Whether the host can deliver change notifications for this watcher. */
  readonly available: boolean;
  /**
   * Watch a workspace root, delivering coalesced change batches to `onChange`.
   * When the underlying platform reports an error or cannot deliver reliable
   * events, `onError` (when provided) receives the failure so the caller can
   * schedule a full reconcile. Returns an unsubscribe function.
   */
  watch(
    workspace: WorkspaceId,
    onChange: (batch: FileChange[]) => void,
    onError?: (error: Error) => void
  ): () => void;
}
