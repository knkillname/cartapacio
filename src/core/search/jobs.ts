/** Correlated background job registry and cancellation contracts. */

import type { JobKind, JobRequest } from '../ports/jobs.js';

/** One active job handle with cancellation state. */
export interface JobRecord {
  /** Documented `requestId` property value. */
  requestId: string;
  /** Documented `kind` property value. */
  kind: JobKind;
  /** Documented `workspaceId` property value. */
  workspaceId: string;
  /** Documented `cancelled` property value. */
  cancelled: boolean;
  /** Documented `completed` property value. */
  completed: boolean;
}

/** Tracks monotonic request ids, active jobs, and cancellation state. */
export class JobRegistry {
  /** Documented `counter` property value. */
  private counter = 0;
  /** Documented `records` property value. */
  private readonly records = new Map<string, JobRecord>();

  /** Create a new request with a unique correlated id and register it active. */
  create<I>(
    kind: JobKind,
    workspaceId: string,
    input: I
  ): {
    /** Documented `request` property value. */
    request: JobRequest<I>;
    /** Documented `record` property value. */
    record: JobRecord;
  } {
    this.counter += 1;
    const requestId = `${kind}-${this.counter}`;
    const request: JobRequest<I> = { requestId, kind, workspaceId, input };
    const record: JobRecord = { requestId, kind, workspaceId, cancelled: false, completed: false };
    this.records.set(requestId, record);
    return { request, record };
  }

  /** Cancel a job if it is still active; returns whether it was active. */
  cancel(requestId: string): boolean {
    const record = this.records.get(requestId);
    if (!record || record.completed) return false;
    record.cancelled = true;
    this.records.delete(requestId);
    return true;
  }

  /** Whether a request id is still active and not cancelled. */
  isActive(requestId: string): boolean {
    const record = this.records.get(requestId);
    return Boolean(record && !record.cancelled && !record.completed);
  }

  /** Mark a job completed; stale/completed/cancelled ids return false. */
  complete(requestId: string): boolean {
    const record = this.records.get(requestId);
    if (!record || record.cancelled || record.completed) return false;
    record.completed = true;
    this.records.delete(requestId);
    return true;
  }

  /** Active request ids in creation order. */
  activeIds(): string[] {
    return [...this.records.values()]
      .filter((r) => !r.cancelled && !r.completed)
      .map((r) => r.requestId);
  }
}

/** Determine whether a batch/result with requestId should be accepted. */
export function acceptsJobResult(
  registry: JobRegistry,
  requestId: string,
  currentRequestId: string
): boolean {
  return requestId === currentRequestId && registry.isActive(requestId);
}
