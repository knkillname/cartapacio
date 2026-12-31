import { describe, expect, it } from 'vitest';
import type { JobHandle, JobRequest, JobRunner } from '../../src/core/ports/jobs.js';
import { buildIndexSnapshot, createIndexedPage } from '../../src/core/search/index.js';
import { asRelPath } from '../../src/core/model/index.js';
import { IndexCacheWriter } from '../../src/electron/main/notebook/index-cache-writer.js';

function snapshot(marker: string) {
  return buildIndexSnapshot(
    'ws',
    [
      createIndexedPage({
        basePath: asRelPath('Page'),
        contentPath: asRelPath('Page.md'),
        pending: false,
        title: marker,
        stat: { kind: 'file', size: 1, mtimeMs: 1 },
        contentHash: marker,
        normalizedText: marker
      })
    ],
    1
  );
}

describe('IndexCacheWriter', () => {
  it('coalesces latest snapshots per workspace and queues different workspaces', async () => {
    const requests: JobRequest<unknown>[] = [];
    const runner: JobRunner = {
      run<I, O>(request: JobRequest<I>): JobHandle<O> {
        requests.push(request as JobRequest<unknown>);
        return {
          requestId: request.requestId,
          cancel: () => undefined,
          result: Promise.resolve({ saved: true } as O)
        };
      },
      cancel: () => undefined
    };
    const writer = new IndexCacheWriter(runner, '/tmp/cache', 1);
    writer.schedule('ws-1' as never, 'key-1', snapshot('old'));
    writer.schedule('ws-1' as never, 'key-1', snapshot('new'));
    writer.schedule('ws-2' as never, 'key-2', snapshot('two'));
    await writer.flush();
    expect(requests).toHaveLength(2);
    const firstInput = requests.find((request) => request.workspaceId === 'ws-1')?.input as {
      snapshot: { pages: { title: string }[] };
    };
    expect(firstInput.snapshot.pages[0]?.title).toBe('new');
    expect(requests.some((request) => request.workspaceId === 'ws-2')).toBe(true);
  });

  it('swallows disposable cache write failures and settles flush', async () => {
    const runner: JobRunner = {
      run<I, O>(request: JobRequest<I>): JobHandle<O> {
        return {
          requestId: request.requestId,
          cancel: () => undefined,
          result: Promise.reject(new Error('disk full'))
        };
      },
      cancel: () => undefined
    };
    const writer = new IndexCacheWriter(runner, '/tmp/cache', 1);
    writer.schedule('ws' as never, 'key', snapshot('x'));
    await expect(writer.flush()).resolves.toBeUndefined();
    writer.schedule('ws' as never, 'key', snapshot('y'));
    await writer.flush();
  });
});
