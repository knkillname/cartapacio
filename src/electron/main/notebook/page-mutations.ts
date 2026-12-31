/** Grouped rename/move operations committed as one workspace mutation. */

import { asRelPath, type RelPath } from '../../../core/model/paths.js';
import type { NotebookSnapshotDto } from '../../../core/model/app.js';
import { renamePage, movePage } from '../../../core/notebook/index.js';
import { rewriteLinks, type LinkRewriteError } from '../../../core/links/index.js';
import { withStorageTransaction } from '../adapters/storage-transaction.js';
import type { ActiveWorkspace } from './service.js';

interface MutationHooks {
  suppress: (...paths: string[]) => void;
  refresh: () => Promise<void>;
  snapshot: () => NotebookSnapshotDto;
}

export interface PageMutationOutcome {
  oldBase: RelPath;
  newBase: RelPath;
  rewriteErrors: LinkRewriteError[];
  snapshot: NotebookSnapshotDto;
}

/** Rename a page and rewrite links in one grouped archive commit when supported. */
export async function renamePageOperation(
  ws: ActiveWorkspace,
  basePath: string,
  newTitle: string,
  now: string,
  hooks: MutationHooks
): Promise<PageMutationOutcome> {
  const oldBase = asRelPath(basePath);
  return withStorageTransaction(ws.storage, async () => {
    await ws.workspaceIndex.update(ws.storage, ws.pages, ws.ignoredFolders);
    hooks.suppress(String(oldBase), `${oldBase}.md`);
    const change = await renamePage(ws.storage, oldBase, newTitle, now);
    hooks.suppress(
      String(change.oldBase),
      String(change.newBase),
      `${change.oldBase}.md`,
      `${change.newBase}.md`
    );
    const rewriteErrors = await rewriteLinks(
      ws.storage,
      change.oldBase,
      change.newBase,
      now,
      ws.ignoredFolders,
      { cache: ws.scanCache },
      ws.workspaceIndex
    );
    await hooks.refresh();
    return {
      oldBase: change.oldBase,
      newBase: change.newBase,
      rewriteErrors,
      snapshot: hooks.snapshot()
    };
  });
}

/** Move a page and rewrite links in one grouped archive commit when supported. */
export async function movePageOperation(
  ws: ActiveWorkspace,
  basePath: string,
  newParentBase: string | null,
  now: string,
  hooks: MutationHooks
): Promise<PageMutationOutcome> {
  const base = asRelPath(basePath);
  const parent = newParentBase ? asRelPath(newParentBase) : null;
  return withStorageTransaction(ws.storage, async () => {
    await ws.workspaceIndex.update(ws.storage, ws.pages, ws.ignoredFolders);
    hooks.suppress(String(base), `${base}.md`);
    const change = await movePage(ws.storage, base, parent);
    hooks.suppress(
      String(change.oldBase),
      String(change.newBase),
      `${change.oldBase}.md`,
      `${change.newBase}.md`
    );
    const rewriteErrors = await rewriteLinks(
      ws.storage,
      change.oldBase,
      change.newBase,
      now,
      ws.ignoredFolders,
      { cache: ws.scanCache },
      ws.workspaceIndex
    );
    await hooks.refresh();
    return {
      oldBase: change.oldBase,
      newBase: change.newBase,
      rewriteErrors,
      snapshot: hooks.snapshot()
    };
  });
}
