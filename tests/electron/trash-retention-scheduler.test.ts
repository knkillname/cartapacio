import { afterEach, describe, expect, it, vi } from 'vitest';
import { TrashRetentionScheduler } from '../../src/electron/main/notebook/trash-retention.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('Trash retention scheduler cadence', () => {
  it('runs on open and at most once every 30 minutes, serializing runs and cleaning up on stop', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-29T12:00:00Z'));
    const scheduler = new TrashRetentionScheduler();
    let runs = 0;
    let active = 0;
    let maxActive = 0;
    await scheduler.onOpen('ws-1', async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      runs += 1;
      await Promise.resolve();
      active -= 1;
    });
    expect(runs).toBe(1);
    await vi.advanceTimersByTimeAsync(29 * 60 * 1000);
    expect(runs).toBe(1);
    await vi.advanceTimersByTimeAsync(60 * 1000);
    expect(runs).toBe(2);
    await vi.advanceTimersByTimeAsync(30 * 60 * 1000);
    expect(runs).toBe(3);
    expect(maxActive).toBe(1);
    await scheduler.maybeRun(
      'ws-1',
      async () => {
        runs += 1;
      },
      false
    );
    expect(runs).toBe(3);
    await scheduler.maybeRun(
      'ws-1',
      async () => {
        runs += 1;
      },
      true
    );
    expect(runs).toBe(4);
    scheduler.stop('ws-1');
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(runs).toBe(4);
  });
});
