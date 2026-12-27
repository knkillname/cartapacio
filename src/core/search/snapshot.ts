/**
 * Versioned disposable persistent index snapshot stored in the platform app
 * cache outside notebooks. The index is an accelerator, never source truth;
 * invalid/corrupt snapshots return null and are rebuilt by callers.
 */

import { isRelPath, type RelPath } from '../model/paths.js';
import type { FileStat } from '../model/types.js';

/** Current index snapshot schema version. */
export const INDEX_VERSION = 1;

/** Cached metadata and normalized search text for one page. */
export interface IndexedPage {
  basePath: RelPath;
  contentPath: RelPath;
  pending: boolean;
  title: string;
  size: number;
  mtimeMs: number;
  contentHash: string;
  normalizedText: string;
}

/** Disposable per-workspace index snapshot. */
export interface IndexSnapshot {
  version: typeof INDEX_VERSION;
  workspaceKey: string;
  generatedAt: number;
  pages: IndexedPage[];
}

/** Create an empty index snapshot for a workspace. */
export function emptyIndexSnapshot(workspaceKey: string, generatedAt: number): IndexSnapshot {
  return { version: INDEX_VERSION, workspaceKey, generatedAt, pages: [] };
}

/** Serialize an index snapshot to deterministic JSON text. */
export function serializeIndexSnapshot(snapshot: IndexSnapshot): string {
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

/** Parse an index snapshot, returning null for malformed or unsupported data. */
export function parseIndexSnapshot(contents: string): IndexSnapshot | null {
  let value: unknown;
  try {
    value = JSON.parse(contents);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Record<string, unknown>;
  if (candidate.version !== INDEX_VERSION) return null;
  if (typeof candidate.workspaceKey !== 'string' || candidate.workspaceKey === '') return null;
  if (typeof candidate.generatedAt !== 'number' || !Number.isFinite(candidate.generatedAt)) {
    return null;
  }
  if (!Array.isArray(candidate.pages)) return null;
  const pages: IndexedPage[] = [];
  for (const raw of candidate.pages) {
    if (!raw || typeof raw !== 'object') return null;
    const page = raw as Record<string, unknown>;
    if (typeof page.basePath !== 'string' || !isRelPath(page.basePath)) return null;
    if (typeof page.contentPath !== 'string' || !isRelPath(page.contentPath)) return null;
    if (typeof page.pending !== 'boolean') return null;
    if (typeof page.title !== 'string' || typeof page.normalizedText !== 'string') return null;
    if (
      typeof page.size !== 'number' ||
      typeof page.mtimeMs !== 'number' ||
      typeof page.contentHash !== 'string'
    ) {
      return null;
    }
    pages.push({
      basePath: page.basePath as RelPath,
      contentPath: page.contentPath as RelPath,
      pending: page.pending,
      title: page.title,
      size: page.size,
      mtimeMs: page.mtimeMs,
      contentHash: page.contentHash,
      normalizedText: page.normalizedText
    });
  }
  return {
    version: INDEX_VERSION,
    workspaceKey: candidate.workspaceKey,
    generatedAt: candidate.generatedAt,
    pages
  };
}

/** Build an indexed page record from file stat and normalized text. */
export function createIndexedPage(input: {
  basePath: RelPath;
  contentPath: RelPath;
  pending: boolean;
  title: string;
  stat: FileStat | null;
  contentHash: string;
  normalizedText: string;
}): IndexedPage {
  return {
    basePath: input.basePath,
    contentPath: input.contentPath,
    pending: input.pending,
    title: input.title,
    size: input.stat?.size ?? 0,
    mtimeMs: input.stat?.mtimeMs ?? 0,
    contentHash: input.contentHash,
    normalizedText: input.normalizedText
  };
}

/** Return whether a cached entry can be reused for unchanged file stat/hash. */
export function canReuseIndexedPage(
  entry: IndexedPage,
  stat: FileStat | null,
  contentHash: string | null
): boolean {
  if (entry.pending) return stat === null;
  if (!stat || stat.kind !== 'file') return false;
  if (entry.size !== stat.size || entry.mtimeMs !== stat.mtimeMs) return false;
  return contentHash === null || entry.contentHash === contentHash;
}

/** Build a snapshot from fresh entries. */
export function buildIndexSnapshot(
  workspaceKey: string,
  pages: readonly IndexedPage[],
  generatedAt: number
): IndexSnapshot {
  return {
    version: INDEX_VERSION,
    workspaceKey,
    generatedAt,
    pages: pages.map((page) => ({ ...page }))
  };
}

/** Reconcile a previous snapshot with fresh entries, reporting reuse counts. */
export function reconcileIndex(
  previous: IndexSnapshot | null,
  workspaceKey: string,
  fresh: readonly IndexedPage[],
  now: number
): { snapshot: IndexSnapshot; reused: number; updated: number } {
  const previousByPath = new Map<string, IndexedPage>();
  if (previous && previous.version === INDEX_VERSION && previous.workspaceKey === workspaceKey) {
    for (const page of previous.pages) previousByPath.set(page.basePath, page);
  }
  let reused = 0;
  let updated = 0;
  const pages = fresh.map((entry) => {
    const before = previousByPath.get(entry.basePath);
    if (before && JSON.stringify(before) === JSON.stringify(entry)) {
      reused += 1;
      return before;
    }
    updated += 1;
    return { ...entry };
  });
  return {
    snapshot: { version: INDEX_VERSION, workspaceKey, generatedAt: now, pages },
    reused,
    updated
  };
}
