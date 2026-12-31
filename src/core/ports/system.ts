/** Appearance, opener, and dialog ports supplied by each platform host. */

import type { SystemAppearance, WorkspaceId } from '../model/types.js';
import type { RelPath } from '../model/paths.js';

/** Provides system appearance and appearance change notifications. */
export interface ThemeProvider {
  /** Documented `get` operation. */
  get(): Promise<SystemAppearance>;
  /** Documented `subscribe` operation. */
  subscribe(onChange: (appearance: SystemAppearance) => void): () => void;
}

/** Opens allowlisted URLs or validated notebook assets with OS handlers. */
export interface Opener {
  /** Documented `openExternal` operation. */
  openExternal(url: string): Promise<void>;
  /** Documented `openNotebookAsset` operation. */
  openNotebookAsset(workspace: WorkspaceId, rel: RelPath): Promise<void>;
  /** Open the validated resource bundle directory for one page with the OS file manager. */
  openNotebookResourcesDirectory(workspace: WorkspaceId, basePath: RelPath): Promise<void>;
}

/** Container kind offered by notebook pickers. */
export type NotebookPickerKind = 'folder' | 'zip';

/** Prompts for trusted notebook folders or resource files. */
export interface DialogProvider {
  /** Documented `pickNotebookFolder` operation. */
  pickNotebookFolder(mode: 'open' | 'new'): Promise<WorkspaceId | null>;
  /** Pick a folder or ZIP notebook path for open/new flows when supported. */
  pickNotebook?(mode: 'open' | 'new', kind: NotebookPickerKind): Promise<string | null>;
  /** Documented `pickResourceFiles` operation. */
  pickResourceFiles(): Promise<
    {
      /** Documented `name` property value. */
      name: string;
    }[]
  >;
}
