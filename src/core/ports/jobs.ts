/** Correlated, cancellable background job port. */

/** Kinds of background jobs supported by core use cases. */
export type JobKind = 'scan' | 'search' | 'tasks' | 'reconcile';

/** Job request correlated by requestId. */
export interface JobRequest<I> {
  requestId: string;
  kind: JobKind;
  workspaceId: string;
  input: I;
}

/** Handle returned for one running background job. */
export interface JobHandle<O> {
  requestId: string;
  cancel(): void;
  result: Promise<O>;
}

/** Host adapter that runs trusted first-party compute off the UI path. */
export interface JobRunner {
  run<I, O>(request: JobRequest<I>, opts?: { onBatch?: (batch: O) => void }): JobHandle<O>;
  cancel(requestId: string): void;
}
