/**
 * Latest-wins crash-recovery capture coordinator. Small snapshots persist
 * through the store fast path; large snapshots serialize/write through a
 * background job. Per-page writes are serialized and stale revisions ignored.
 */

import type { JobRunner } from '../../../core/ports/jobs.js';
import type { RecoverySnapshot } from '../../../core/storage/recovery.js';
import type { RecoveryStore } from '../adapters/recovery-store.js';

/** Options for constructing a RecoveryCoordinator. */
export interface RecoveryCoordinatorOptions {
  store: RecoveryStore;
  jobRunner: JobRunner;
  stateRoot: string;
  largeBodyThreshold?: number;
}

interface RecoveryWaiter {
  resolve(): void;
  reject(error: Error): void;
}

interface PendingRecovery {
  snapshot: RecoverySnapshot;
  revision: number | undefined;
  waiters: RecoveryWaiter[];
}

interface LastRecoveryState {
  revision?: number;
  title?: string;
  body?: string;
  draft?: boolean;
}

const DEFAULT_LARGE_BODY_THRESHOLD = 256 * 1024;

function recoveryKey(snapshot: Pick<RecoverySnapshot, 'notebookRoot' | 'relativePath'>): string {
  return `${snapshot.notebookRoot}\0${snapshot.relativePath}`;
}

/** Coordinates dedup, latest-wins coalescing, offloading, and cleanup. */
export class RecoveryCoordinator {
  private readonly store: RecoveryStore;
  private readonly jobRunner: JobRunner;
  private readonly stateRoot: string;
  private readonly largeBodyThreshold: number;
  private readonly pending = new Map<string, PendingRecovery>();
  private readonly running = new Map<string, Promise<void>>();
  private readonly last = new Map<string, LastRecoveryState>();
  private requestCounter = 0;

  constructor(options: RecoveryCoordinatorOptions) {
    this.store = options.store;
    this.jobRunner = options.jobRunner;
    this.stateRoot = options.stateRoot;
    this.largeBodyThreshold = options.largeBodyThreshold ?? DEFAULT_LARGE_BODY_THRESHOLD;
  }

  /** Capture one snapshot, coalescing to latest pending revision per page. */
  capture(snapshot: RecoverySnapshot, options: { revision?: number } = {}): Promise<void> {
    const key = recoveryKey(snapshot);
    const revision = options.revision;
    const last = this.last.get(key);
    if (revision !== undefined && last?.revision !== undefined) {
      if (revision <= last.revision) return Promise.resolve();
    } else if (
      last &&
      last.title === snapshot.title &&
      last.body === snapshot.body &&
      last.draft === snapshot.draft
    ) {
      return Promise.resolve();
    }
    this.recordRequested(key, snapshot, revision);
    return new Promise<void>((resolve, reject) => {
      const waiter = { resolve, reject };
      const existing = this.pending.get(key);
      if (existing) {
        existing.snapshot = snapshot;
        existing.revision = revision;
        existing.waiters.push(waiter);
      } else {
        this.pending.set(key, { snapshot, revision, waiters: [waiter] });
      }
      if (!this.running.has(key)) this.startDrain(key);
    });
  }

  /** Wait for every queued and in-flight capture to settle. */
  async flush(): Promise<void> {
    for (;;) {
      const active = [...this.running.values()];
      if (active.length === 0) break;
      await Promise.allSettled(active);
    }
  }

  /** List valid snapshots after flushing pending captures (newest first). */
  async listValid(): Promise<RecoverySnapshot[]> {
    await this.flush();
    return this.store.listValid();
  }

  /** Drop pending work, wait for an in-flight write, then remove the snapshot. */
  async discard(notebookRoot: string, relativePath: string): Promise<void> {
    const key = `${notebookRoot}\0${relativePath}`;
    this.last.delete(key);
    const pending = this.pending.get(key);
    if (pending) {
      this.pending.delete(key);
      for (const waiter of pending.waiters) waiter.resolve();
    }
    const active = this.running.get(key);
    if (active) await active.catch(() => undefined);
    await this.store.discard(notebookRoot, relativePath);
  }

  private recordRequested(
    key: string,
    snapshot: RecoverySnapshot,
    revision: number | undefined
  ): void {
    if (revision !== undefined) {
      this.last.set(key, { revision });
    } else {
      this.last.set(key, {
        title: snapshot.title,
        body: snapshot.body,
        draft: snapshot.draft
      });
    }
  }

  private startDrain(key: string): void {
    const run = Promise.resolve()
      .then(async () => {
        for (;;) {
          const item = this.pending.get(key);
          if (!item) break;
          this.pending.delete(key);
          try {
            await this.write(item.snapshot);
            for (const waiter of item.waiters) waiter.resolve();
          } catch (error) {
            const normalized = error instanceof Error ? error : new Error(String(error));
            if (this.pending.has(key)) {
              for (const waiter of item.waiters) waiter.resolve();
            } else {
              this.last.delete(key);
              for (const waiter of item.waiters) waiter.reject(normalized);
            }
          }
        }
      })
      .finally(() => {
        this.running.delete(key);
        if (this.pending.has(key)) this.startDrain(key);
      });
    this.running.set(key, run);
    void run;
  }

  private async write(snapshot: RecoverySnapshot): Promise<void> {
    if (snapshot.body.length <= this.largeBodyThreshold) {
      await this.store.capture(snapshot);
      return;
    }
    this.requestCounter += 1;
    await this.jobRunner.run(
      {
        requestId: `recovery-capture-${this.requestCounter}`,
        kind: 'recovery-capture',
        workspaceId: snapshot.notebookRoot,
        input: { stateRoot: this.stateRoot, snapshot }
      },
      {}
    ).result;
  }
}
