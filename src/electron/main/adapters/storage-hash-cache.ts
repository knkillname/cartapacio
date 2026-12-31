/** Bounded stat-keyed content-hash cache owned by one storage adapter. */

import { sep } from 'node:path';

/** File identity fields used to validate a cached content hash. */
export interface HashStatIdentity {
  /** File size in bytes. */
  size: number;
  /** Modification timestamp in milliseconds. */
  mtimeMs: number;
  /** Filesystem inode number (0 when unavailable). */
  ino: number;
}

interface HashCacheEntry extends HashStatIdentity {
  hash: string;
}

/** LRU-like bounded cache keyed by path plus stat identity. */
export class HashCache {
  private readonly entries = new Map<string, HashCacheEntry>();

  constructor(private readonly limit = 512) {}

  /** Return the cached hash only when size, mtime, and inode all match. */
  get(path: string, identity: HashStatIdentity): string | null {
    const entry = this.entries.get(path);
    if (
      !entry ||
      entry.size !== identity.size ||
      entry.mtimeMs !== identity.mtimeMs ||
      entry.ino !== identity.ino
    ) {
      return null;
    }
    this.entries.delete(path);
    this.entries.set(path, entry);
    return entry.hash;
  }

  /** Store one hash and evict the least-recently-used entry past the bound. */
  set(path: string, identity: HashStatIdentity, hash: string): void {
    this.entries.delete(path);
    this.entries.set(path, { ...identity, hash });
    while (this.entries.size > Math.max(1, this.limit)) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  /** Drop one cached path. */
  invalidate(path: string): void {
    this.entries.delete(path);
  }

  /** Drop a path and all descendants, used for directory renames/removals. */
  invalidateTree(path: string): void {
    const prefix = path.endsWith(sep) ? path : `${path}${sep}`;
    for (const key of [...this.entries.keys()]) {
      if (key === path || key.startsWith(prefix)) this.entries.delete(key);
    }
  }

  /** Drop every cached hash, used when watcher events report external changes. */
  clear(): void {
    this.entries.clear();
  }

  /** Current number of cached hashes. */
  get size(): number {
    return this.entries.size;
  }
}
