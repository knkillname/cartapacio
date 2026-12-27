/** Appearance, opener, and dialog ports supplied by each platform host. */

import type { SystemAppearance, WorkspaceId } from '../model/types.js';
import type { RelPath } from '../model/paths.js';

/** Provides system appearance and appearance change notifications. */
export interface ThemeProvider {
  get(): Promise<SystemAppearance>;
  subscribe(onChange: (appearance: SystemAppearance) => void): () => void;
}

/** Opens allowlisted URLs or validated notebook assets with OS handlers. */
export interface Opener {
  openExternal(url: string): Promise<void>;
  openNotebookAsset(workspace: WorkspaceId, rel: RelPath): Promise<void>;
}

/** Prompts for trusted notebook folders or resource files. */
export interface DialogProvider {
  pickNotebookFolder(mode: 'open' | 'new'): Promise<WorkspaceId | null>;
  pickResourceFiles(): Promise<{ name: string }[]>;
}
