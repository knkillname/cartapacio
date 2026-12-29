/** Native folder/file dialog adapter issuing trusted workspace ids. */

import type { WorkspaceId } from '../../../core/model/types.js';
import type { DialogProvider, NotebookPickerKind } from '../../../core/ports/system.js';

/** Minimal Electron dialog result shape used by the adapter. */
export interface FolderDialogResult {
  canceled: boolean;
  filePaths: string[];
}

/** Options for ElectronDialogProvider. */
export interface DialogProviderOptions {
  chooseFolder: (mode: 'open' | 'new') => Promise<FolderDialogResult>;
  registerFolder: (root: string) => Promise<WorkspaceId>;
  chooseFiles?: () => Promise<FolderDialogResult>;
  chooseNotebook?: (mode: 'open' | 'new', kind: NotebookPickerKind) => Promise<FolderDialogResult>;
}

/** Native dialog provider implementing core DialogProvider. */
export class ElectronDialogProvider implements DialogProvider {
  constructor(private readonly options: DialogProviderOptions) {}

  async pickNotebookFolder(mode: 'open' | 'new'): Promise<WorkspaceId | null> {
    const result = await this.options.chooseFolder(mode);
    const selected = result.filePaths[0];
    if (result.canceled || !selected) return null;
    return this.options.registerFolder(selected);
  }

  async pickNotebook(mode: 'open' | 'new', kind: NotebookPickerKind): Promise<string | null> {
    if (!this.options.chooseNotebook) {
      if (kind !== 'folder') return null;
      const result = await this.options.chooseFolder(mode);
      return result.canceled ? null : (result.filePaths[0] ?? null);
    }
    const result = await this.options.chooseNotebook(mode, kind);
    return result.canceled ? null : (result.filePaths[0] ?? null);
  }

  async pickResourceFiles(): Promise<{ name: string }[]> {
    if (!this.options.chooseFiles) return [];
    const result = await this.options.chooseFiles();
    if (result.canceled) return [];
    return result.filePaths.map((path) => ({
      name: path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
    }));
  }
}
