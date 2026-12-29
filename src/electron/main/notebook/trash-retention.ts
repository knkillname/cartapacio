/**
 * Per-workspace scheduler for discrete automatic Trash retention.
 *
 * Runs one check when a workspace opens, then at most once every 30 minutes
 * while it remains open (twice the shortest 1-hour retention period). Runs are
 * serialized per workspace and timers are cleaned up on dispose.
 */

import { TRASH_RETENTION_CHECK_INTERVAL_MS } from '../../../core/storage/trash-retention.js';

/** Injectable timing behavior for deterministic scheduler tests. */
export interface TrashRetentionSchedulerOptions {
  /** Current wall clock in milliseconds. */
  now?: () => number;
  /** Maximum interval between checks while a workspace remains open. */
  intervalMs?: number;
}

/** Coordinates retention runs and periodic timers per workspace id. */
export class TrashRetentionScheduler {
  private readonly now: () => number;
  private readonly intervalMs: number;
  private readonly lastRun = new Map<string, number>();
  private readonly timers = new Map<string, ReturnType<typeof setInterval>>();
  private readonly queues = new Map<string, Promise<void>>();

  constructor(options: TrashRetentionSchedulerOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.intervalMs = options.intervalMs ?? TRASH_RETENTION_CHECK_INTERVAL_MS;
  }

  private enqueue(id: string, run: () => Promise<void>): Promise<void> {
    const previous = this.queues.get(id) ?? Promise.resolve();
    const next = previous.then(run, run).catch(() => undefined);
    this.queues.set(id, next);
    void next.finally(() => {
      if (this.queues.get(id) === next) this.queues.delete(id);
    });
    return next;
  }

  /** Run immediately on workspace open and start the periodic 30-minute timer. */
  async onOpen(id: string, run: () => Promise<void>): Promise<void> {
    this.stop(id);
    this.lastRun.set(id, this.now());
    await this.enqueue(id, run);
    const timer = setInterval(() => {
      const last = this.lastRun.get(id);
      const now = this.now();
      if (last !== undefined && now - last < this.intervalMs) return;
      this.lastRun.set(id, now);
      void this.enqueue(id, run);
    }, this.intervalMs);
    timer.unref?.();
    this.timers.set(id, timer);
  }

  /** Run at most once per interval unless forced (primarily for tests/removal). */
  maybeRun(id: string, run: () => Promise<void>, force = false): Promise<void> {
    const now = this.now();
    const last = this.lastRun.get(id);
    if (!force && last !== undefined && now - last < this.intervalMs) {
      return Promise.resolve();
    }
    this.lastRun.set(id, now);
    return this.enqueue(id, run);
  }

  /** Stop timers and forget per-workspace cadence for a disposed workspace. */
  stop(id: string): void {
    const timer = this.timers.get(id);
    if (timer) clearInterval(timer);
    this.timers.delete(id);
    this.lastRun.delete(id);
    this.queues.delete(id);
  }
}
