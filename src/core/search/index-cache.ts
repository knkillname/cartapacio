/** App-cache persistence for the disposable versioned index snapshot. */

import { asRelPath } from '../model/paths.js';
import type { StorageAdapter } from '../ports/storage.js';
import { parseIndexSnapshot, serializeIndexSnapshot, type IndexSnapshot } from './snapshot.js';

/** Cache-relative file path for one workspace index snapshot. */
export function indexCachePath(workspaceKey: string): string {
  return `index/${encodeURIComponent(workspaceKey)}.json`;
}

/** Load a valid cached index snapshot; missing/corrupt/unsupported data returns null. */
export async function loadIndexSnapshot(
  cacheStorage: StorageAdapter,
  workspaceKey: string
): Promise<IndexSnapshot | null> {
  try {
    const path = asRelPath(indexCachePath(workspaceKey));
    const stat = await cacheStorage.stat(path);
    if (!stat || stat.kind !== 'file') return null;
    const text = await cacheStorage.readText(path);
    return parseIndexSnapshot(text);
  } catch {
    return null;
  }
}

/** Atomically save an index snapshot into the app cache outside notebooks. */
export async function saveIndexSnapshot(
  cacheStorage: StorageAdapter,
  workspaceKey: string,
  snapshot: IndexSnapshot
): Promise<void> {
  const path = asRelPath(indexCachePath(workspaceKey));
  await cacheStorage.writeAtomic(path, new TextEncoder().encode(serializeIndexSnapshot(snapshot)), {
    createParents: true
  });
}

/** Remove a cached index snapshot (clear/rebuild). */
export async function clearIndexSnapshot(
  cacheStorage: StorageAdapter,
  workspaceKey: string
): Promise<void> {
  const path = asRelPath(indexCachePath(workspaceKey));
  try {
    const stat = await cacheStorage.stat(path);
    if (stat?.kind === 'file') await cacheStorage.remove(path);
  } catch {
    // cache clearing is best effort
  }
}
