/**
 * Coalesces watcher-driven reconcile requests per active workspace.
 *
 * Normal debounced batches and watcher error/overflow notifications share one
 * serialized queue per workspace: bursts collapse into at most one in-flight
 * reconcile plus one pending rerun. Disposing a workspace cancels queued work
 * and prevents an in-flight completion from scheduling further work.
 */

interface WatchState {
  active: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  running: boolean;
  pending: boolean;
  force: boolean;
}

/** Options for constructing a WatchRecovery queue. */
export interface WatchRecoveryOptions<T extends object> {
  /** Run a full reconcile for the workspace; `force` bypasses own-write suppression. */
  run: (workspace: T, force: boolean) => Promise<void>;
  /** Short coalescing window before a reconcile starts. */
  delayMs?: number;
}

/** Serializes and coalesces watcher-triggered reconciles per workspace. */
export class WatchRecovery<T extends object> {
  private readonly states = new WeakMap<T, WatchState>();
  private readonly run: WatchRecoveryOptions<T>['run'];
  private readonly delayMs: number;

  constructor(options: WatchRecoveryOptions<T>) {
    this.run = options.run;
    this.delayMs = options.delayMs ?? 20;
  }

  /**
   * Queue a reconcile for a workspace, merging with any pending request.
   * A forced request (watcher error/overflow) upgrades a pending normal batch.
   */
  schedule(workspace: T, force = false): void {
    let state = this.states.get(workspace);
    if (!state) {
      state = { active: true, timer: null, running: false, pending: false, force: false };
      this.states.set(workspace, state);
    }
    if (!state.active) return;
    if (force) state.force = true;
    if (state.running || state.timer) {
      state.pending = true;
      return;
    }
    this.arm(workspace, state);
  }

  /** Cancel queued work and ignore later completions for a disposed workspace. */
  dispose(workspace: T): void {
    const state = this.states.get(workspace);
    if (!state) return;
    state.active = false;
    state.pending = false;
    if (state.timer) clearTimeout(state.timer);
    state.timer = null;
  }

  private arm(workspace: T, state: WatchState): void {
    state.timer = setTimeout(() => {
      state.timer = null;
      void this.flush(workspace, state);
    }, this.delayMs);
  }

  private async flush(workspace: T, state: WatchState): Promise<void> {
    if (!state.active) return;
    state.running = true;
    const force = state.force;
    state.force = false;
    state.pending = false;
    try {
      await this.run(workspace, force);
    } finally {
      state.running = false;
      if (state.active && state.pending) {
        state.pending = false;
        this.arm(workspace, state);
      }
    }
  }
}
