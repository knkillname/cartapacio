/**
 * Reconcile notebook state and the disposable search index from current disk
 * contents through StorageAdapter. Watcher events trigger this; snapshot is
 * authoritative for the caller after completion.
 */

import { loadSearchDocuments } from '../search/search.js';
import type { IndexedPage, IndexSnapshot } from '../search/snapshot.js';
import { reconcileIndex } from '../search/snapshot.js';
import { normalizeText } from '../search/normalize.js';
import { asRelPath, pageContentPath, type RelPath } from '../model/paths.js';
import type { PageNode } from '../model/types.js';
import type { StorageAdapter } from '../ports/storage.js';
import { scanNotebook, type ScanOptions } from './scan.js';
import { pageDisplayTitle } from './slug.js';

/** Result of reconciling one workspace. */
export interface ReconcileResult {
  /** Documented `pages` property value. */
  pages: PageNode[];
  /** Documented `index` property value. */
  index: IndexSnapshot;
  /** Documented `reusedEntries` property value. */
  reusedEntries: number;
  /** Documented `updatedEntries` property value. */
  updatedEntries: number;
  /** Documented `pageCount` property value. */
  pageCount: number;
}

/** Scan pages and rebuild/reconcile the disposable index snapshot. */
export async function reconcileNotebook(
  storage: StorageAdapter,
  workspaceKey: string,
  ignoredFolders: readonly RelPath[],
  previousIndex: IndexSnapshot | null,
  now: number,
  options: ScanOptions = {}
): Promise<ReconcileResult> {
  const pages = await scanNotebook(storage, ignoredFolders, options);
  const documents = await loadSearchDocuments(storage, pages);
  const fresh: IndexedPage[] = [];
  for (const doc of documents) {
    const contentPath = pageContentPath(doc.basePath);
    const stat = doc.pending ? null : await storage.stat(contentPath);
    const hash = doc.pending ? '' : ((await storage.hash(contentPath)) ?? '');
    fresh.push({
      basePath: asRelPath(doc.basePath),
      contentPath,
      pending: doc.pending,
      title: doc.pending ? pageDisplayTitle(doc.title, doc.basePath) : doc.title,
      size: stat?.size ?? 0,
      mtimeMs: stat?.mtimeMs ?? 0,
      contentHash: hash,
      normalizedText: normalizeText(doc.body)
    });
  }
  const reconciled = reconcileIndex(previousIndex, workspaceKey, fresh, now);
  return {
    pages,
    index: reconciled.snapshot,
    reusedEntries: reconciled.reused,
    updatedEntries: reconciled.updated,
    pageCount: pages.length
  };
}
