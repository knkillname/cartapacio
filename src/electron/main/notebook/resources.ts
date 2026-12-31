/** Host resource operations: list/add/rename/delete with trash and link rewrites. */

import {
  addPageResources,
  listPageResources,
  removeResourceFile,
  renameResourceFile,
  snapshotResourceFile,
  type PageResource
} from '../../../core/notebook/resources.js';
import { rewriteAssetLinks } from '../../../core/links/index.js';
import { asRelPath, validateRelPath, type RelPath } from '../../../core/model/paths.js';
import type {
  NotebookSnapshotDto,
  ResourceDeleteResultDto,
  ResourceMutationResultDto
} from '../../../core/model/app.js';
import type { ActiveWorkspace } from './service.js';
import type { TrashStore } from '../adapters/trash-store.js';
import { RouterError } from '../ipc/router.js';

function resourceBase(basePath: string): RelPath {
  try {
    return asRelPath(basePath);
  } catch {
    throw new RouterError(
      'invalid-path',
      'Invalid page path',
      basePath,
      undefined,
      validateRelPath(basePath) ?? undefined
    );
  }
}

function resourcePathFor(pageBase: RelPath, relativePath: string): RelPath {
  let relative: RelPath;
  try {
    relative = asRelPath(relativePath);
  } catch {
    throw new RouterError(
      'invalid-path',
      'Invalid resource path',
      relativePath,
      undefined,
      validateRelPath(relativePath) ?? undefined
    );
  }
  return asRelPath(`${pageBase}/${relative}`);
}

/** List managed assets for one page bundle. */
export async function listResourcesOperation(
  ws: ActiveWorkspace,
  basePath: string
): Promise<PageResource[]> {
  const base = resourceBase(basePath);
  return listPageResources(ws.storage, base, {
    pages: ws.pages,
    ignoredFolders: ws.ignoredFolders
  });
}

/** Add selected resource files, materializing a pending page when needed. */
export async function addResourcesOperation(
  ws: ActiveWorkspace,
  basePath: string,
  files: readonly { name: string; bytes: Uint8Array }[],
  title: string | undefined,
  now: string,
  hooks: {
    suppress: (...paths: string[]) => void;
    refresh: () => Promise<void>;
    snapshot: () => NotebookSnapshotDto;
  }
): Promise<ResourceMutationResultDto & { cancelled?: boolean }> {
  const base = resourceBase(basePath);
  if (files.length === 0) {
    return {
      resources: await listResourcesOperation(ws, basePath),
      snapshot: hooks.snapshot(),
      cancelled: true
    };
  }
  hooks.suppress(String(base), `${base}.md`);
  const resources = await addPageResources(ws.storage, base, files, {
    pages: ws.pages,
    ignoredFolders: ws.ignoredFolders,
    ...(title !== undefined ? { title } : {}),
    now
  });
  await hooks.refresh();
  return { resources, snapshot: hooks.snapshot() };
}

/** Rename one bundle resource and rewrite referencing Markdown links. */
export async function renameResourceOperation(
  ws: ActiveWorkspace,
  basePath: string,
  relativePath: string,
  newName: string,
  now: string,
  hooks: {
    suppress: (...paths: string[]) => void;
    refresh: () => Promise<void>;
    snapshot: () => NotebookSnapshotDto;
  }
): Promise<ResourceMutationResultDto> {
  const base = resourceBase(basePath);
  const oldPath = resourcePathFor(base, relativePath);
  await ws.workspaceIndex.update(ws.storage, ws.pages, ws.ignoredFolders);
  hooks.suppress(String(oldPath));
  const change = await renameResourceFile(ws.storage, oldPath, newName);
  hooks.suppress(String(change.oldPath), String(change.newPath));
  const rewriteErrors = await rewriteAssetLinks(
    ws.storage,
    change.oldPath,
    change.newPath,
    now,
    ws.ignoredFolders,
    { cache: ws.scanCache },
    ws.workspaceIndex
  );
  await hooks.refresh();
  return {
    resources: await listResourcesOperation(ws, basePath),
    snapshot: hooks.snapshot(),
    rewriteErrors: rewriteErrors.map((error) => ({
      notePath: String(error.notePath),
      message: error.message
    }))
  };
}

/** Snapshot to notebook Trash when enabled, then remove one resource with Undo data. */
export async function deleteResourceOperation(
  ws: ActiveWorkspace,
  trashStore: TrashStore | null,
  basePath: string,
  relativePath: string,
  now: string,
  hooks: {
    suppress: (...paths: string[]) => void;
    refresh: () => Promise<void>;
    snapshot: () => NotebookSnapshotDto;
  }
): Promise<ResourceDeleteResultDto> {
  const base = resourceBase(basePath);
  const filePath = resourcePathFor(base, relativePath);
  const bytes = await snapshotResourceFile(ws.storage, filePath);
  let trashId: string | null = null;
  if (trashStore) {
    try {
      trashId = await trashStore.persistResource(
        ws.root,
        String(base),
        String(filePath),
        bytes,
        relativePath,
        now
      );
    } catch (error) {
      throw new RouterError(
        'io',
        `Could not persist deleted resource to Trash: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }
  hooks.suppress(String(filePath));
  await removeResourceFile(ws.storage, filePath);
  await hooks.refresh();
  return {
    id: trashId,
    relativePath: asRelPath(relativePath),
    deleted: { path: filePath, bytes },
    resources: await listResourcesOperation(ws, basePath),
    snapshot: hooks.snapshot()
  };
}
