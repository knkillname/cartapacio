/** Aggregate platform host ports and rooted storage access. */

import type { WorkspaceId } from '../model/types.js';
import type { StorageAdapter } from './storage.js';
import type { FileWatcher } from './watcher.js';
import type { DialogProvider, Opener, ThemeProvider } from './system.js';
import type { JobRunner } from './jobs.js';

/** Named app storage roots resolved by a platform path adapter. */
export type AppRootKind = 'config' | 'state' | 'data' | 'cache';

/** Root resolvers and OS service ports available to application use cases. */
export interface PlatformHost {
  /** Documented `root` operation. */
  root(kind: AppRootKind): StorageAdapter;
  /** Documented `openWorkspace` operation. */
  openWorkspace(workspaceId: WorkspaceId): Promise<StorageAdapter>;
  /** Documented `watcher` property value. */
  watcher: FileWatcher;
  /** Documented `appearance` property value. */
  appearance: ThemeProvider;
  /** Documented `opener` property value. */
  opener: Opener;
  /** Documented `dialogs` property value. */
  dialogs: DialogProvider;
  /** Documented `jobs` property value. */
  jobs: JobRunner;
}
