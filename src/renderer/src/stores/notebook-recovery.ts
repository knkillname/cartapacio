/** Recovery snapshot actions for the notebook store. */

import type { Ref } from 'vue';
import type { NotebookSnapshotDto, RecoverySnapshotDto } from '@core/model/app';
import type { IpcChannel } from '@core/model/ipc';
import type { WorkspaceId } from '@core/model/types';

interface RecoveryDeps {
  call: <T>(channel: IpcChannel, payload?: unknown, workspaceId?: WorkspaceId | null) => Promise<T>;
  snapshot: Ref<NotebookSnapshotDto | null>;
  titleDraft: Ref<string>;
  bodyDraft: Ref<string>;
  recoverySnapshots: Ref<RecoverySnapshotDto[]>;
  recoveryDialogOpen: Ref<boolean>;
  openContentPath: (
    contentPath: string,
    draftTitle?: string,
    edit?: boolean,
    recordHistory?: boolean
  ) => Promise<boolean>;
}

/** Create recovery list/restore/discard actions bound to notebook store refs. */
export function createRecoveryActions(deps: RecoveryDeps) {
  async function loadRecovery(): Promise<void> {
    try {
      const result = await deps.call<{ snapshots: RecoverySnapshotDto[] }>('recovery:list');
      deps.recoverySnapshots.value = result.snapshots;
    } catch {
      deps.recoverySnapshots.value = [];
    }
  }

  async function restoreRecovery(snap: RecoverySnapshotDto): Promise<void> {
    deps.recoveryDialogOpen.value = false;
    const opened = await deps.openContentPath(snap.relativePath, undefined, true);
    if (!opened) return;
    deps.titleDraft.value = snap.title;
    deps.bodyDraft.value = snap.body;
  }

  async function discardRecovery(snap: RecoverySnapshotDto): Promise<void> {
    try {
      await deps.call(
        'recovery:discard',
        { notebookRoot: snap.notebookRoot, relativePath: snap.relativePath },
        null
      );
    } finally {
      await loadRecovery();
    }
  }

  return { loadRecovery, restoreRecovery, discardRecovery };
}
