import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import { NOTE_MIME } from '../../src/core/document/index.js';
import {
  buildIndexSnapshot,
  clearIndexSnapshot,
  createIndexedPage,
  loadIndexSnapshot,
  saveIndexSnapshot,
  serializeIndexSnapshot
} from '../../src/core/search/index.js';
import type { JobRequest } from '../../src/core/ports/jobs.js';
import { executeJob, type NotebookJobResult } from '../../src/electron/main/jobs/job-core.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import {
  ElectronJobRunner,
  WorkerThreadJobRunner,
  type UtilityProcessLike
} from '../../src/electron/main/jobs/worker-runner.js';
import { NodeStorageAdapter } from '../../src/electron/main/adapters/node-storage.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];
function tempDir(label = 'jobs'): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body: string): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

describe('persistent index cache', () => {
  it('round-trips, rejects corrupt/unknown versions, and clears snapshots', async () => {
    const cache = new MemoryStorageAdapter();
    const page = createIndexedPage({
      basePath: asRelPath('Plan'),
      contentPath: asRelPath('Plan.md'),
      pending: false,
      title: 'Plan',
      stat: { kind: 'file', size: 10, mtimeMs: 1 },
      contentHash: 'abc',
      normalizedText: 'plan body'
    });
    const snapshot = buildIndexSnapshot('workspace/one & two', [page], 100);
    expect(await loadIndexSnapshot(cache, 'workspace/one & two')).toBeNull();
    await saveIndexSnapshot(cache, 'workspace/one & two', snapshot);
    expect(await loadIndexSnapshot(cache, 'workspace/one & two')).toEqual(snapshot);
    const file = serializeIndexSnapshot(snapshot);
    expect(JSON.parse(file).version).toBe(1);
    await cache.writeAtomic(
      asRelPath('index/workspace%2Fone%20%26%20two.json'),
      new TextEncoder().encode('{bad'),
      {
        createParents: true
      }
    );
    expect(await loadIndexSnapshot(cache, 'workspace/one & two')).toBeNull();
    await clearIndexSnapshot(cache, 'workspace/one & two');
    expect(await loadIndexSnapshot(cache, 'workspace/one & two')).toBeNull();
    expect(await clearIndexSnapshot(cache, 'missing')).toBeUndefined();
  });

  it('persists index snapshots through the background index-cache job', async () => {
    const cacheRoot = tempDir('cache-job');
    const page = createIndexedPage({
      basePath: asRelPath('Plan'),
      contentPath: asRelPath('Plan.md'),
      pending: false,
      title: 'Plan',
      stat: { kind: 'file', size: 10, mtimeMs: 1 },
      contentHash: 'abc',
      normalizedText: 'plan body'
    });
    const snapshot = buildIndexSnapshot('ws-cache', [page], 100);
    expect(
      await executeJob({
        requestId: 'cache-1',
        kind: 'index-cache',
        workspaceId: 'ws',
        input: { cacheRoot, workspaceKey: 'ws-cache', snapshot }
      })
    ).toEqual({ saved: true });
    const cache = new NodeStorageAdapter(cacheRoot);
    expect(await loadIndexSnapshot(cache, 'ws-cache')).toEqual(snapshot);
  });
});

describe('job core and runners', () => {
  it('executes reconcile, search batches, tasks, and cache reuse through Node storage', async () => {
    const root = tempDir('notebook');
    const cacheRoot = tempDir('cache');
    writeFileSync(
      join(root, 'Plan.md'),
      note('Plan', 'needle body\n\n- [ ] Buy milk\n- [x] Done\n')
    );
    writeFileSync(join(root, 'Other.md'), note('Other', 'ordinary body'));

    const reconcileRequest: JobRequest<unknown> = {
      requestId: 'job-1',
      kind: 'reconcile',
      workspaceId: 'ws',
      input: { root, workspaceKey: 'ws', cacheRoot, ignoredFolders: [] }
    };
    const first = (await executeJob(reconcileRequest)) as NotebookJobResult;
    expect(first.pageCount).toBe(2);
    expect(first.updatedEntries).toBe(2);
    const cache = new NodeStorageAdapter(cacheRoot);
    expect(await loadIndexSnapshot(cache, 'ws')).toMatchObject({ workspaceKey: 'ws' });

    const second = (await executeJob({
      ...reconcileRequest,
      requestId: 'job-2'
    })) as NotebookJobResult;
    expect(second.reusedEntries).toBe(2);
    expect(second.updatedEntries).toBe(0);

    writeFileSync(join(cacheRoot, 'index', 'ws.json'), '{corrupt');
    const rebuilt = (await executeJob({
      ...reconcileRequest,
      requestId: 'job-3'
    })) as NotebookJobResult;
    expect(rebuilt.updatedEntries).toBe(2);
    expect(await loadIndexSnapshot(cache, 'ws')).not.toBeNull();

    const batches: unknown[] = [];
    const searchStarted = performance.now();
    const searchResult = (await executeJob(
      {
        requestId: 'job-4',
        kind: 'search',
        workspaceId: 'ws',
        input: { root, query: 'needle', generation: 7, ignoredFolders: [], batchPages: 1 }
      },
      (batch) => batches.push(batch)
    )) as { count: number };
    const searchMs = performance.now() - searchStarted;
    expect(searchResult.count).toBe(1);
    expect(batches.length).toBeGreaterThan(0);
    expect(batches.at(-1)).toMatchObject({ generation: 7, isFinal: true });

    const tasks = (await executeJob({
      requestId: 'job-5',
      kind: 'tasks',
      workspaceId: 'ws',
      input: { root, ignoredFolders: [] }
    })) as { tasks: { text: string }[] };
    expect(tasks.tasks.map((task) => task.text)).toEqual(['Buy milk']);
    console.log(`job core search timing: ${searchMs.toFixed(1)}ms`);
  });

  it('streams search batches and cancels large inline jobs', async () => {
    const root = tempDir('inline');
    for (let index = 0; index < 400; index += 1) {
      writeFileSync(join(root, `Page-${index}.md`), note(`Title ${index}`, `needle ${index}`));
    }
    const runner = new InlineJobRunner();
    const seen: unknown[] = [];
    const handle = runner.run<unknown, { count: number }>(
      {
        requestId: 'inline-search',
        kind: 'search',
        workspaceId: 'ws',
        input: { root, query: 'needle', generation: 1, ignoredFolders: [], batchPages: 25 }
      },
      { onBatch: (batch) => seen.push(batch) }
    );
    const result = await handle.result;
    expect(result.count).toBe(400);
    expect(seen.length).toBeGreaterThan(1);

    const cancelHandle = runner.run({
      requestId: 'inline-cancel',
      kind: 'tasks',
      workspaceId: 'ws',
      input: { root, ignoredFolders: [] }
    });
    cancelHandle.cancel();
    await expect(cancelHandle.result).rejects.toThrow('cancelled');
  });

  it('cancels superseded streaming search early and keeps only the latest generation result', async () => {
    const root = tempDir('search-cancel');
    for (let index = 0; index < 300; index += 1) {
      writeFileSync(join(root, `Page-${index}.md`), note(`Title ${index}`, `needle ${index}`));
    }
    const runner = new InlineJobRunner();
    const batches: unknown[] = [];
    let handle: ReturnType<InlineJobRunner['run']> | null = null;
    handle = runner.run<unknown, { count: number }>(
      {
        requestId: 'search-gen-1',
        kind: 'search',
        workspaceId: 'ws',
        input: { root, query: 'needle', generation: 1, ignoredFolders: [], batchPages: 10 }
      },
      {
        onBatch: (batch) => {
          batches.push(batch);
          if (batches.length === 1) handle?.cancel();
        }
      }
    );
    await expect(handle.result).rejects.toThrow('cancelled');
    expect(batches.length).toBeLessThan(20);

    const latestBatches: { generation: number; isFinal: boolean; results: unknown[] }[] = [];
    const latestHandle = runner.run<unknown, { count: number }>(
      {
        requestId: 'search-gen-2',
        kind: 'search',
        workspaceId: 'ws',
        input: { root, query: 'needle', generation: 2, ignoredFolders: [], batchPages: 50 }
      },
      { onBatch: (batch) => latestBatches.push(batch as never) }
    );
    const latest = await latestHandle.result;
    expect(latest.count).toBe(300);
    expect(latestBatches.every((batch) => batch.generation === 2)).toBe(true);
    expect(latestBatches.at(-1)?.isFinal).toBe(true);
    expect(latestBatches.reduce((total, batch) => total + batch.results.length, 0)).toBe(300);
  });

  it('keeps worker crashes isolated and restarts a fresh worker for the next job', async () => {
    const dir = tempDir('worker');
    const script = join(dir, 'worker.mjs');
    writeFileSync(
      script,
      `import { parentPort, workerData } from 'node:worker_threads';
       if (workerData.input?.crash) { throw new Error('boom'); }
       parentPort.postMessage({ type: 'batch', requestId: workerData.requestId, batch: { n: 1 } });
       parentPort.postMessage({ type: 'result', requestId: workerData.requestId, result: { ok: workerData.requestId } });
      `
    );
    const runner = new WorkerThreadJobRunner(script);
    const batches: unknown[] = [];
    const crashed = runner.run(
      { requestId: 'crash-1', kind: 'scan', workspaceId: 'ws', input: { crash: true } },
      {}
    );
    await expect(crashed.result).rejects.toThrow();
    const ok = runner.run(
      { requestId: 'ok-1', kind: 'scan', workspaceId: 'ws', input: {} },
      { onBatch: (batch) => batches.push(batch) }
    );
    await expect(ok.result).resolves.toEqual({ ok: 'ok-1' });
    expect(batches).toEqual([{ n: 1 }]);
    expect(runner.cancel('unknown')).toBeUndefined();
  });

  it('uses utilityProcess when supplied and falls back to worker_threads otherwise', async () => {
    const root = tempDir('utility');
    const script = join(root, 'worker.mjs');
    writeFileSync(
      script,
      `import { parentPort, workerData } from 'node:worker_threads';
       parentPort.postMessage({ type: 'result', requestId: workerData.requestId, result: { via: 'worker' } });
      `
    );
    let killed = false;
    const fakeUtility = (forkScript: string): UtilityProcessLike => {
      const listeners = new Map<string, (value: unknown) => void>();
      let runMessage: { request: JobRequest<unknown> } | null = null;
      const process: UtilityProcessLike = {
        postMessage: (message: unknown) => {
          runMessage = message as { request: JobRequest<unknown> };
          setTimeout(() => {
            if (runMessage) {
              listeners.get('message')?.({
                type: 'result',
                requestId: runMessage.request.requestId,
                result: { via: 'utility', script: forkScript }
              });
            }
          }, 0);
        },
        on: (event: string, listener: (value: never) => void) => {
          listeners.set(event, listener as (value: unknown) => void);
          return process;
        },
        kill: () => {
          killed = true;
        }
      };
      return process;
    };
    const electron = new ElectronJobRunner({
      workerScript: script,
      mode: 'auto',
      forkUtility: fakeUtility
    });
    electron.setUtilityAvailable(false);
    const fallback = await electron.run({
      requestId: 'fallback',
      kind: 'scan',
      workspaceId: 'ws',
      input: {}
    }).result;
    expect(fallback).toEqual({ via: 'worker' });
    electron.setUtilityAvailable(true);
    const viaUtility = await electron.run({
      requestId: 'utility',
      kind: 'scan',
      workspaceId: 'ws',
      input: {}
    }).result;
    expect(viaUtility).toEqual({ via: 'utility', script });
    expect(killed).toBe(true);
  });
});
