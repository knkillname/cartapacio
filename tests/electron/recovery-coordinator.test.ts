import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { JobHandle, JobRequest, JobRunner } from '../../src/core/ports/jobs.js';
import type { RecoverySnapshot } from '../../src/core/storage/recovery.js';
import { NodeStorageAdapter } from '../../src/electron/main/adapters/node-storage.js';
import { RecoveryStore } from '../../src/electron/main/adapters/recovery-store.js';
import { executeJob } from '../../src/electron/main/jobs/job-core.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { RecoveryCoordinator } from '../../src/electron/main/notebook/recovery-coordinator.js';

const temps: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cartapacio-recovery-')));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function snapshot(body: string, capturedAt = '2026-12-30T12:00:00+00:00'): RecoverySnapshot {
  return {
    notebookRoot: '/notebook',
    relativePath: 'Page.md',
    draft: false,
    title: 'Draft',
    body,
    capturedAt
  };
}

class CountingRecoveryStore extends RecoveryStore {
  captures = 0;
  override capture(value: RecoverySnapshot): Promise<void> {
    this.captures += 1;
    return super.capture(value);
  }
}

describe('RecoveryCoordinator', () => {
  it('deduplicates unchanged drafts by revision/content and persists exact bytes', async () => {
    const base = tempDir();
    const stateRoot = join(base, 'state');
    const storage = new NodeStorageAdapter(stateRoot, { create: true });
    const store = new CountingRecoveryStore(storage);
    const coordinator = new RecoveryCoordinator({
      store,
      jobRunner: new InlineJobRunner(),
      stateRoot
    });
    await coordinator.capture(snapshot('same body', '2026-12-30T12:00:00+00:00'));
    expect(store.captures).toBe(1);
    await coordinator.capture(snapshot('same body', '2026-12-30T12:00:01+00:00'));
    expect(store.captures).toBe(1);
    const listed = await coordinator.listValid();
    expect(listed).toEqual([snapshot('same body', '2026-12-30T12:00:00+00:00')]);

    await coordinator.capture(snapshot('revision one'), { revision: 1 });
    expect(store.captures).toBe(2);
    await coordinator.capture(snapshot('revision one'), { revision: 1 });
    expect(store.captures).toBe(2);
    await coordinator.capture(snapshot('revision two'), { revision: 2 });
    expect(store.captures).toBe(3);
    await coordinator.capture(snapshot('stale revision'), { revision: 1 });
    expect(store.captures).toBe(3);
    await storage.close();
  });

  it('coalesces large captures latest-wins through jobs and ignores stale discard races', async () => {
    const base = tempDir();
    const stateRoot = join(base, 'state');
    const storage = new NodeStorageAdapter(stateRoot, { create: true });
    const store = new RecoveryStore(storage);
    const requests: JobRequest<unknown>[] = [];
    let releaseFirst: (() => void) | null = null;
    let markStarted: (() => void) | null = null;
    const firstStarted = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const runner: JobRunner = {
      run<I, O>(request: JobRequest<I>): JobHandle<O> {
        requests.push(request as unknown as JobRequest<unknown>);
        let result: Promise<unknown>;
        if (requests.length === 1) {
          result = new Promise((resolve, reject) => {
            releaseFirst = () => {
              executeJob(request).then(resolve, reject);
            };
            markStarted?.();
          });
        } else {
          result = executeJob(request);
        }
        return {
          requestId: request.requestId,
          cancel: () => undefined,
          result: result as Promise<O>
        };
      },
      cancel: () => undefined
    };
    const coordinator = new RecoveryCoordinator({ store, jobRunner: runner, stateRoot });
    const largeOne = `one:${'a'.repeat(300_000)}`;
    const largeTwo = `two:${'b'.repeat(300_000)}`;
    const largeThree = `three:${'c'.repeat(300_000)}`;
    const first = coordinator.capture(snapshot(largeOne), { revision: 1 });
    await firstStarted;
    const second = coordinator.capture(snapshot(largeTwo), { revision: 2 });
    const third = coordinator.capture(snapshot(largeThree), { revision: 3 });
    releaseFirst!();
    await Promise.all([first, second, third]);
    expect(requests).toHaveLength(2);
    expect(requests.every((request) => request.kind === 'recovery-capture')).toBe(true);
    expect((requests[1]!.input as { snapshot: RecoverySnapshot }).snapshot.body).toBe(largeThree);
    expect((await coordinator.listValid())[0]?.body).toBe(largeThree);

    let releaseDiscard: (() => void) | null = null;
    let markDiscardStarted: (() => void) | null = null;
    const discardStarted = new Promise<void>((resolve) => {
      markDiscardStarted = resolve;
    });
    const slowRunner: JobRunner = {
      run<I, O>(request: JobRequest<I>): JobHandle<O> {
        const result = new Promise<unknown>((resolve, reject) => {
          releaseDiscard = () => {
            executeJob(request).then(resolve, reject);
          };
          markDiscardStarted?.();
        });
        return {
          requestId: request.requestId,
          cancel: () => undefined,
          result: result as Promise<O>
        };
      },
      cancel: () => undefined
    };
    const discardCoordinator = new RecoveryCoordinator({
      store,
      jobRunner: slowRunner,
      stateRoot
    });
    const pendingCapture = discardCoordinator.capture(snapshot(largeOne), { revision: 4 });
    await discardStarted;
    const discarded = discardCoordinator.discard('/notebook', 'Page.md');
    releaseDiscard!();
    await pendingCapture;
    await discarded;
    expect(await discardCoordinator.listValid()).toEqual([]);
    await storage.close();
  });

  it('uses the store fast path for small snapshots without starting a job', async () => {
    const base = tempDir();
    const stateRoot = join(base, 'state');
    const storage = new NodeStorageAdapter(stateRoot, { create: true });
    const store = new RecoveryStore(storage);
    let jobs = 0;
    const runner: JobRunner = {
      run<I, O>(request: JobRequest<I>): JobHandle<O> {
        jobs += 1;
        return {
          requestId: request.requestId,
          cancel: () => undefined,
          result: Promise.resolve({} as O)
        };
      },
      cancel: () => undefined
    };
    const coordinator = new RecoveryCoordinator({ store, jobRunner: runner, stateRoot });
    await coordinator.capture(snapshot('small'));
    expect(jobs).toBe(0);
    expect(await coordinator.listValid()).toEqual([snapshot('small')]);
    await storage.close();
  });
});
