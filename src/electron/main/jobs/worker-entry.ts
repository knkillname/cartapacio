/**
 * Worker/utilityProcess entrypoint for trusted scan/search/reconcile/tasks jobs.
 * Supports Node worker_threads (workerData + parentPort) and Electron
 * utilityProcess (process.parentPort + run message).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
import { parentPort, workerData } from 'node:worker_threads';
import { executeJob } from './job-core.js';
import type { JobRequest } from '../../../core/ports/jobs.js';

let cancelled = false;
let started = false;

function send(message: unknown): void {
  if (parentPort) {
    parentPort.postMessage(message);
    return;
  }
  const utilityPort = (process as any).parentPort;
  utilityPort?.postMessage(message);
}

async function run(request: JobRequest<unknown>): Promise<void> {
  if (started) return;
  started = true;
  try {
    const result = await executeJob(
      request,
      (batch) => send({ type: 'batch', requestId: request.requestId, batch }),
      () => cancelled
    );
    send({ type: 'result', requestId: request.requestId, result });
  } catch (error) {
    send({
      type: 'error',
      requestId: request.requestId,
      message: error instanceof Error ? error.message : String(error)
    });
  }
}

if (parentPort) {
  parentPort.on('message', (message: unknown) => {
    if (
      message &&
      typeof message === 'object' &&
      (message as { type?: string }).type === 'cancel'
    ) {
      cancelled = true;
    }
  });
  void run(workerData as JobRequest<unknown>);
} else {
  const utilityPort = (process as any).parentPort;
  utilityPort?.on('message', (event: { data?: unknown }) => {
    const message = event.data ?? event;
    if (!message || typeof message !== 'object') return;
    if ((message as { type?: string }).type === 'cancel') {
      cancelled = true;
      return;
    }
    if ((message as { type?: string }).type === 'run') {
      void run((message as { request: JobRequest<unknown> }).request);
    }
  });
}
