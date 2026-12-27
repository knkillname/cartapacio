/** In-process job runner for tests and fallback execution. */

import type { JobHandle, JobRequest, JobRunner } from '../../../core/ports/jobs.js';
import { executeJob } from './job-core.js';

/** Runs trusted jobs asynchronously in the current process with cancellation flags. */
export class InlineJobRunner implements JobRunner {
  private readonly active = new Map<string, { cancelled: boolean }>();

  run<I, O>(request: JobRequest<I>, opts: { onBatch?: (batch: O) => void } = {}): JobHandle<O> {
    const state = { cancelled: false };
    this.active.set(request.requestId, state);
    const result = executeJob(
      request as JobRequest<unknown>,
      (batch) => opts.onBatch?.(batch as O),
      () => state.cancelled
    )
      .then((value) => value as O)
      .finally(() => {
        this.active.delete(request.requestId);
      });
    return {
      requestId: request.requestId,
      cancel: () => this.cancel(request.requestId),
      result
    };
  }

  cancel(requestId: string): void {
    const state = this.active.get(requestId);
    if (state) state.cancelled = true;
  }
}
