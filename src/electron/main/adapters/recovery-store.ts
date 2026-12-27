/** Crash-recovery snapshot store under app state/recovery. */

import { asRelPath } from '../../../core/model/paths.js';
import {
  compareRecoverySnapshots,
  parseRecoverySnapshot,
  recoverySnapshotFileName,
  serializeRecoverySnapshot,
  type RecoverySnapshot
} from '../../../core/storage/recovery.js';
import type { NodeStorageAdapter } from './node-storage.js';

/** Persistent recovery snapshot store using the versioned binary format. */
export class RecoveryStore {
  constructor(private readonly storage: NodeStorageAdapter) {}

  /** Persist/replace the snapshot for one notebook page atomically. */
  async capture(snapshot: RecoverySnapshot): Promise<void> {
    const name = recoverySnapshotFileName(snapshot.notebookRoot, snapshot.relativePath);
    await this.storage.writeAtomic(
      asRelPath(`recovery/${name}`),
      serializeRecoverySnapshot(snapshot),
      { createParents: true }
    );
  }

  /** List valid snapshots newest first, ignoring malformed files. */
  async listValid(): Promise<RecoverySnapshot[]> {
    let entries;
    try {
      entries = await this.storage.listDir(asRelPath('recovery'));
    } catch {
      return [];
    }
    const snapshots: RecoverySnapshot[] = [];
    for (const entry of entries) {
      if (entry.kind !== 'file') continue;
      try {
        const bytes = await this.storage.readBytes(asRelPath(`recovery/${entry.name}`));
        const snapshot = parseRecoverySnapshot(bytes);
        if (snapshot) snapshots.push(snapshot);
      } catch {
        // ignore malformed/unreadable snapshots
      }
    }
    return snapshots.sort(compareRecoverySnapshots);
  }

  /** Remove a snapshot for one page, ignoring absence. */
  async discard(notebookRoot: string, relativePath: string): Promise<void> {
    const name = recoverySnapshotFileName(notebookRoot, relativePath);
    try {
      const stat = await this.storage.stat(asRelPath(`recovery/${name}`));
      if (stat?.kind === 'file') await this.storage.remove(asRelPath(`recovery/${name}`));
    } catch {
      // ignore
    }
  }
}
