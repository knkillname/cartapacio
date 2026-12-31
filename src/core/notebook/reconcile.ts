/**
 * Reconcile notebook state and the disposable search index from current disk
 * contents through StorageAdapter. Watcher events trigger this; snapshot is
 * authoritative for the caller after completion.
 */

import type { IndexedPage, IndexSnapshot } from '../search/snapshot.js';
import { INDEX_VERSION, reconcileIndex } from '../search/snapshot.js';
import { flattenPages, loadSearchDocument } from '../search/search.js';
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
  const previousByPath = new Map<string, IndexedPage>();
  if (
    previousIndex &&
    previousIndex.version === INDEX_VERSION &&
    previousIndex.workspaceKey === workspaceKey
  ) {
    for (const page of previousIndex.pages) previousByPath.set(page.basePath, page);
  }
  const fresh: IndexedPage[] = [];
  for (const page of flattenPages(pages)) {
    if (options.shouldCancel?.()) throw new Error('cancelled');
    const basePath = asRelPath(page.basePath);
    const contentPath = pageContentPath(basePath);
    const title = pageDisplayTitle(basePath);
    if (!page.hasContentFile) {
      fresh.push({
        basePath,
        contentPath,
        pending: true,
        title,
        size: 0,
        mtimeMs: 0,
        contentHash: '',
        normalizedText: ''
      });
      continue;
    }
    let stat;
    try {
      stat = await storage.stat(contentPath);
    } catch {
      continue;
    }
    if (!stat || stat.kind !== 'file') continue;
    const previous = previousByPath.get(String(basePath));
    if (
      previous &&
      !previous.pending &&
      previous.size === stat.size &&
      previous.mtimeMs === stat.mtimeMs
    ) {
      fresh.push(previous.title === title ? previous : { ...previous, title });
      continue;
    }
    try {
      const doc = await loadSearchDocument(storage, page);
      if (!doc) continue;
      const contentHash = (await storage.hash(contentPath)) ?? '';
      fresh.push({
        basePath,
        contentPath,
        pending: false,
        title,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        contentHash,
        normalizedText: normalizeText(doc.body)
      });
    } catch {
      // skip unreadable or malformed pages
    }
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
