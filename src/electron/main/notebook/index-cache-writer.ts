/** Debounced, coalescing off-thread writer for disposable workspace index snapshots. */

import type { JobRunner } from '../../../core/ports/jobs.js';
import type { IndexSnapshot } from '../../../core/search/snapshot.js';
import type { WorkspaceId } from '../../../core/model/types.js';

/** True when a reconcile changed snapshot identity, entries, or page membership. */
export function indexSnapshotChanged(
  previous: IndexSnapshot | null,
  next: IndexSnapshot,
  updatedEntries: number
): boolean {
  return (
    previous === null ||
    updatedEntries > 0 ||
    previous.version !== next.version ||
    previous.workspaceKey !== next.workspaceKey ||
    previous.pages.length !== next.pages.length
  );
}

interface PendingIndexWrite {
  workspaceId: WorkspaceId;
  workspaceKey: string;
  snapshot: IndexSnapshot;
}

/** Serialize/fsync index cache snapshots through background jobs with latest-wins coalescing. */
export class IndexCacheWriter {
  private readonly pending = new Map<string, PendingIndexWrite>();
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly idleWaiters: (() => void)[] = [];

  constructor(
    private readonly jobRunner: JobRunner,
    private readonly cacheRoot: string,
    private readonly delayMs = 25
  ) {}

  /** Queue one workspace's latest snapshot; no-op writes should be filtered by the caller. */
  schedule(workspaceId: WorkspaceId, workspaceKey: string, snapshot: IndexSnapshot): void {
    this.pending.set(String(workspaceId), { workspaceId, workspaceKey, snapshot });
    this.arm();
  }

  /** Resolve after all currently queued index cache writes have settled. */
  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.running && this.pending.size === 0) return Promise.resolve();
    const done = new Promise<void>((resolve) => this.idleWaiters.push(resolve));
    if (!this.running) void this.drain();
    return done;
  }

  private arm(): void {
    if (this.running || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.drain();
    }, this.delayMs);
    this.timer.unref?.();
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (this.pending.size > 0) {
        const batch = [...this.pending.values()];
        this.pending.clear();
        for (const write of batch) {
          try {
            await this.jobRunner.run(
              {
                requestId: `index-cache-${write.workspaceKey}-${Date.now()}`,
                kind: 'index-cache',
                workspaceId: String(write.workspaceId),
                input: {
                  cacheRoot: this.cacheRoot,
                  workspaceKey: write.workspaceKey,
                  snapshot: write.snapshot
                }
              },
              {}
            ).result;
          } catch {
            // Index cache is disposable; failed writes must not affect notebook state.
          }
        }
      }
    } finally {
      this.running = false;
      if (this.pending.size > 0) this.arm();
      else for (const resolve of this.idleWaiters.splice(0)) resolve();
    }
  }
}
