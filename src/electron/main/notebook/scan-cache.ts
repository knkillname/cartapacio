/** Per-workspace metadata cache used by repeated notebook scans. */

import type { RelPath } from '../../../core/model/paths.js';
import type { ScanMetadataCache } from '../../../core/notebook/scan.js';

interface CachedMetadata {
  size: number;
  mtimeMs: number;
  isNote: boolean;
}

/** Create a stat-keyed marker-validity cache for one open workspace. */
export function createScanMetadataCache(): ScanMetadataCache {
  const entries = new Map<string, CachedMetadata>();
  return {
    get(path: RelPath, size: number, mtimeMs: number): boolean | undefined {
      const entry = entries.get(String(path));
      if (!entry || entry.size !== size || entry.mtimeMs !== mtimeMs) return undefined;
      return entry.isNote;
    },
    set(path: RelPath, size: number, mtimeMs: number, isNote: boolean): void {
      entries.set(String(path), { size, mtimeMs, isNote });
    }
  };
}
