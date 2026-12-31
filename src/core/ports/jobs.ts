/** Correlated, cancellable background job port. */

/** Kinds of background jobs supported by core use cases. */
export type JobKind =
  'scan' | 'search' | 'tasks' | 'reconcile' | 'index-cache' | 'recovery-capture';

/** Job request correlated by requestId. */
export interface JobRequest<I> {
  /** Documented `requestId` property value. */
  requestId: string;
  /** Documented `kind` property value. */
  kind: JobKind;
  /** Documented `workspaceId` property value. */
  workspaceId: string;
  /** Documented `input` property value. */
  input: I;
}

/** Handle returned for one running background job. */
export interface JobHandle<O> {
  /** Documented `requestId` property value. */
  requestId: string;
  /** Documented `cancel` operation. */
  cancel(): void;
  /** Documented `result` property value. */
  result: Promise<O>;
}

/** Host adapter that runs trusted first-party compute off the UI path. */
export interface JobRunner {
  /** Documented `run` operation. */
  run<I, O>(
    request: JobRequest<I>,
    opts?: {
      /** Documented `onBatch` property value. */
      onBatch?: (batch: O) => void;
    }
  ): JobHandle<O>;
  /** Documented `cancel` operation. */
  cancel(requestId: string): void;
}
