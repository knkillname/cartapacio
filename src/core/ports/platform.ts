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
  root(kind: AppRootKind): StorageAdapter;
  openWorkspace(workspaceId: WorkspaceId): Promise<StorageAdapter>;
  watcher: FileWatcher;
  appearance: ThemeProvider;
  opener: Opener;
  dialogs: DialogProvider;
  jobs: JobRunner;
}
