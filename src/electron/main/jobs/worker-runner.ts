/** Worker-thread and Electron utilityProcess job runners with crash containment. */

import { Worker } from 'node:worker_threads';
import type { JobHandle, JobRequest, JobRunner } from '../../../core/ports/jobs.js';

/** Runs each job in a fresh Node worker thread; a crash rejects only that job. */
export class WorkerThreadJobRunner implements JobRunner {
  private readonly active = new Map<string, { worker: Worker; reject: (error: Error) => void }>();

  constructor(private readonly workerScript: string) {}

  run<I, O>(request: JobRequest<I>, opts: { onBatch?: (batch: O) => void } = {}): JobHandle<O> {
    let worker: Worker;
    try {
      worker = new Worker(this.workerScript, { workerData: request });
    } catch (error) {
      return {
        requestId: request.requestId,
        cancel: () => undefined,
        result: Promise.reject(error instanceof Error ? error : new Error(String(error)))
      };
    }
    let rejectFn: (error: Error) => void = () => undefined;
    const result = new Promise<O>((resolve, reject) => {
      rejectFn = reject;
      let settled = false;
      const fail = (error: Error): void => {
        if (settled) return;
        settled = true;
        this.active.delete(request.requestId);
        reject(error);
      };
      worker.on('message', (message: unknown) => {
        if (!message || typeof message !== 'object') return;
        const data = message as {
          type?: string;
          requestId?: string;
          batch?: O;
          result?: O;
          message?: string;
        };
        if (data.requestId !== request.requestId) return;
        if (data.type === 'batch' && data.batch !== undefined) opts.onBatch?.(data.batch);
        else if (data.type === 'result') {
          if (settled) return;
          settled = true;
          this.active.delete(request.requestId);
          resolve(data.result as O);
          void worker.terminate();
        } else if (data.type === 'error') {
          fail(new Error(data.message ?? 'Worker job failed'));
          void worker.terminate();
        }
      });
      worker.on('error', (error) =>
        fail(error instanceof Error ? error : new Error(String(error)))
      );
      worker.on('exit', (code) => {
        if (!settled && code !== 0) {
          fail(new Error(`Worker exited with code ${code}`));
        } else if (!settled && code === 0) {
          fail(new Error('Worker exited before returning a result'));
        }
      });
    });
    this.active.set(request.requestId, { worker, reject: rejectFn });
    return {
      requestId: request.requestId,
      cancel: () => this.cancel(request.requestId),
      result
    };
  }

  cancel(requestId: string): void {
    const active = this.active.get(requestId);
    if (!active) return;
    this.active.delete(requestId);
    active.reject(new Error('cancelled'));
    void active.worker.terminate();
  }
}

/** Minimal Electron utilityProcess surface used by the runner adapter. */
export interface UtilityProcessLike {
  postMessage(message: unknown): void;
  on(event: 'message', listener: (message: unknown) => void): unknown;
  on(event: 'exit', listener: (code: number) => void): unknown;
  kill(): void;
}

/** Options for constructing the Electron runner. */
export interface ElectronJobRunnerOptions {
  workerScript: string;
  mode?: 'auto' | 'worker' | 'utility';
  forkUtility?: (script: string) => UtilityProcessLike;
}

/** Electron runner: utilityProcess when available/selected, worker_threads fallback. */
export class ElectronJobRunner implements JobRunner {
  private readonly utilityActive = new Map<
    string,
    {
      process: UtilityProcessLike;
      reject: (error: Error) => void;
      settled: () => boolean;
      markSettled: () => void;
    }
  >();
  private readonly fallback: WorkerThreadJobRunner;
  private useUtility = false;

  constructor(private readonly options: ElectronJobRunnerOptions) {
    this.fallback = new WorkerThreadJobRunner(options.workerScript);
    this.useUtility = options.mode === 'utility';
  }

  setUtilityAvailable(available: boolean): void {
    if (this.options.mode === 'auto')
      this.useUtility = available && Boolean(this.options.forkUtility);
    else if (this.options.mode === 'utility')
      this.useUtility = available && Boolean(this.options.forkUtility);
    else this.useUtility = false;
  }

  run<I, O>(request: JobRequest<I>, opts: { onBatch?: (batch: O) => void } = {}): JobHandle<O> {
    if (!this.useUtility || !this.options.forkUtility) {
      return this.fallback.run(request, opts);
    }
    let child: UtilityProcessLike;
    try {
      child = this.options.forkUtility(this.options.workerScript);
    } catch {
      return this.fallback.run(request, opts);
    }
    let rejectFn: (error: Error) => void = () => undefined;
    let settled = false;
    const result = new Promise<O>((resolve, reject) => {
      rejectFn = reject;
      const markSettled = (): void => {
        settled = true;
        this.utilityActive.delete(request.requestId);
      };
      child.on('message', (message: unknown) => {
        if (!message || typeof message !== 'object') return;
        const data = message as {
          type?: string;
          requestId?: string;
          batch?: O;
          result?: O;
          message?: string;
        };
        if (data.requestId !== request.requestId) return;
        if (data.type === 'batch' && data.batch !== undefined) opts.onBatch?.(data.batch);
        else if (data.type === 'result') {
          if (settled) return;
          markSettled();
          resolve(data.result as O);
          child.kill();
        } else if (data.type === 'error') {
          if (settled) return;
          markSettled();
          reject(new Error(data.message ?? 'Utility job failed'));
          child.kill();
        }
      });
      child.on('exit', (code: number) => {
        if (!settled) {
          markSettled();
          reject(
            new Error(
              code === 0
                ? 'Utility process exited early'
                : `Utility process exited with code ${code}`
            )
          );
        }
      });
    });
    this.utilityActive.set(request.requestId, {
      process: child,
      reject: rejectFn,
      settled: () => settled,
      markSettled: () => {
        settled = true;
      }
    });
    child.postMessage({ type: 'run', request });
    return {
      requestId: request.requestId,
      cancel: () => this.cancel(request.requestId),
      result
    };
  }

  cancel(requestId: string): void {
    const active = this.utilityActive.get(requestId);
    if (active) {
      active.markSettled();
      this.utilityActive.delete(requestId);
      active.reject(new Error('cancelled'));
      active.process.kill();
      return;
    }
    this.fallback.cancel(requestId);
  }
}
