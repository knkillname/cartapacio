/**
 * Workspace storage factory for folder and ZIP notebook workspaces.
 * Centralizes validation side effects, StorageAdapter creation, Trash area
 * wiring, writer-lock lifecycle, and archive creation.
 */

import { existsSync, statSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { DEFAULT_CONFIG_TEMPLATE } from '../../../core/config/toml.js';
import type { WorkspaceId } from '../../../core/model/types.js';
import type { StorageAdapter } from '../../../core/ports/storage.js';
import { NOTEBOOK_TRASH_ENTRIES_DIR } from '../../../core/storage/trash.js';
import { RouterError } from '../ipc/router.js';
import { FolderTrashArea } from '../adapters/folder-trash-area.js';
import { NodeStorageAdapter } from '../adapters/node-storage.js';
import { TrashStore } from '../adapters/trash-store.js';
import { ZipStorageAdapter } from '../adapters/zip-storage.js';
import { encodeZipEntry, writeZipArchive } from '../adapters/zip-codec.js';

/** Supported notebook workspace container kinds. */
export type WorkspaceKind = 'folder' | 'archive';

/** Serializable workspace descriptor shared with background jobs. */
export interface WorkspaceDescriptor {
  /** Workspace container kind. */
  kind: WorkspaceKind;
  /** Canonical folder or archive file path. */
  path: string;
}

/** Open workspace resources and lifecycle cleanup. */
export interface OpenedWorkspace {
  /** Workspace container kind. */
  kind: WorkspaceKind;
  /** Canonical path. */
  root: string;
  /** Storage adapter behind the core contract. */
  storage: StorageAdapter;
  /** Workspace-local Trash store. */
  trashStore: TrashStore;
  /** Release adapter locks and temporary resources. */
  close: () => void;
}

/** Return the workspace kind implied by a path extension. */
export function workspaceKindForPath(path: string): WorkspaceKind {
  return path.toLowerCase().endsWith('.zip') ? 'archive' : 'folder';
}

/** Display/namesake name for a folder or `.zip` archive path. */
export function workspaceDisplayName(root: string, kind: WorkspaceKind): string {
  const name = basename(root);
  if (kind !== 'archive') return name;
  return name.toLowerCase().endsWith('.zip') ? name.slice(0, -4) : name;
}

/** Return whether a persisted recent notebook path still exists as folder or `.zip` file. */
export function recentNotebookExists(root: string): boolean {
  try {
    const stats = statSync(root);
    return stats.isDirectory() || (stats.isFile() && root.toLowerCase().endsWith('.zip'));
  } catch {
    return false;
  }
}

/** Build the recent-picker display row for an existing folder or `.zip` path. */
export function recentNotebookEntry(root: string): { root: string; name: string } {
  return { root, name: workspaceDisplayName(root, workspaceKindForPath(root)) };
}

/** Validate and open an existing folder workspace. */
export async function openFolderWorkspace(root: string): Promise<OpenedWorkspace> {
  const storage = new NodeStorageAdapter(root);
  const trashStore = new TrashStore(new FolderTrashArea(root), NOTEBOOK_TRASH_ENTRIES_DIR);
  return { kind: 'folder', root, storage, trashStore, close: () => undefined };
}

/** Validate and open an existing `.zip` workspace with writer locking. */
export async function openArchiveWorkspace(filePath: string): Promise<OpenedWorkspace> {
  try {
    const adapter = ZipStorageAdapter.open(filePath, { lock: true });
    const trashStore = new TrashStore(adapter.trashArea, NOTEBOOK_TRASH_ENTRIES_DIR);
    return {
      kind: 'archive',
      root: filePath,
      storage: adapter,
      trashStore,
      close: () => adapter.close()
    };
  } catch (error) {
    throw new RouterError(
      'invalid-path',
      error instanceof Error ? error.message : 'Could not open ZIP notebook',
      filePath
    );
  }
}

/** Create a new `.zip` notebook with default configuration and open it. */
export async function createArchiveWorkspace(filePath: string): Promise<OpenedWorkspace> {
  if (existsSync(filePath)) {
    throw new RouterError('already-exists', 'Target path already exists', filePath);
  }
  const archive = writeZipArchive([
    encodeZipEntry('cartapacio.toml', new TextEncoder().encode(DEFAULT_CONFIG_TEMPLATE))
  ]);
  writeFileSync(filePath, archive, { mode: 0o644, flag: 'wx' });
  return openArchiveWorkspace(filePath);
}

/** Open read-only job storage for folder or archive workspaces. */
export async function openJobStorage(
  kind: WorkspaceKind,
  root: string
): Promise<{ storage: StorageAdapter; close: () => void }> {
  if (kind === 'archive') {
    const adapter = ZipStorageAdapter.open(root, { readOnly: true, lock: false });
    return { storage: adapter, close: () => adapter.close() };
  }
  return { storage: new NodeStorageAdapter(root), close: () => undefined };
}

export type { WorkspaceId };
