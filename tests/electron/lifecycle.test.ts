import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CloseCoordinator,
  DEFAULT_WINDOW_STATE,
  MacOpenFileQueue,
  OpenPathQueue,
  WindowStateTracker,
  normalizeWindowState,
  parseOpenPathArg,
  resolveRendererUrl,
  validateOpenPath
} from '../../src/electron/main/lifecycle.js';

const temp: string[] = [];
function makeTemp(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cartapacio-lifecycle-')));
  temp.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temp.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('Electron lifecycle helpers', () => {
  it('parses and validates optional folder paths, rejecting invalid/hidden/symlink targets', () => {
    const root = makeTemp();
    const notebook = join(root, 'notebook');
    mkdirSync(notebook);
    const hidden = join(root, '.hidden');
    mkdirSync(hidden);
    const link = join(root, 'link');
    symlinkSync(notebook, link, process.platform === 'win32' ? 'junction' : 'dir');
    expect(parseOpenPathArg(['electron', '.'], root)).toEqual({ kind: 'ok', path: root });
    expect(parseOpenPathArg(['electron', '.'], root, true)).toEqual({ kind: 'none' });
    expect(parseOpenPathArg(['electron', '.', 'notebook'], root, true)).toEqual({
      kind: 'ok',
      path: notebook
    });
    expect(parseOpenPathArg(['electron', '--flag', 'notebook'], root)).toEqual({
      kind: 'ok',
      path: notebook
    });
    expect(parseOpenPathArg(['electron'], root)).toEqual({ kind: 'none' });
    expect(parseOpenPathArg(['electron', hidden], root).kind).toBe('invalid');
    expect(parseOpenPathArg(['electron', join(root, 'missing')], root).kind).toBe('invalid');
    expect(parseOpenPathArg(['electron', link], root).kind).toBe('invalid');
    expect(validateOpenPath('')).toEqual({ kind: 'invalid', reason: 'empty path' });
  });

  it('resolves renderer URLs with pathToFileURL for spaced and Unicode paths', () => {
    const root = makeTemp();
    const renderer = join(root, 'My App', 'renderer', 'index.html');
    expect(resolveRendererUrl({ rendererHtmlPath: renderer })).toBe(pathToFileURL(renderer).href);
    expect(resolveRendererUrl({ rendererHtmlPath: renderer })).toContain('My%20App');
    expect(
      resolveRendererUrl({ devUrl: 'http://localhost:5173', rendererHtmlPath: renderer })
    ).toBe('http://localhost:5173');
    expect(resolveRendererUrl({ devUrl: '  ', rendererHtmlPath: renderer })).toBe(
      pathToFileURL(renderer).href
    );
  });

  it('queues macOS open-file folders before readiness and rejects invalid targets safely', () => {
    const root = makeTemp();
    const notebook = join(root, 'notebook');
    mkdirSync(notebook);
    const hidden = join(root, '.hidden');
    mkdirSync(hidden);
    const link = join(root, 'link');
    symlinkSync(notebook, link, process.platform === 'win32' ? 'junction' : 'dir');
    const file = join(root, 'note.md');
    writeFileSync(file, '# note\n');
    const queue = new MacOpenFileQueue();
    const accepted: string[] = [];
    const rejected: string[] = [];
    queue.setPathListener((path) => accepted.push(path));
    queue.setErrorListener((reason) => rejected.push(reason));

    expect(queue.handle(notebook)).toEqual({ kind: 'queued', path: notebook });
    expect(queue.handle(hidden)).toMatchObject({ kind: 'rejected', reason: 'hidden path' });
    expect(queue.handle(link)).toMatchObject({ kind: 'rejected', reason: 'symlink path' });
    expect(queue.handle(file)).toMatchObject({
      kind: 'rejected',
      reason: 'path is not a directory'
    });
    expect(queue.handle(join(root, 'missing'))).toMatchObject({
      kind: 'rejected',
      reason: 'path does not exist'
    });
    expect(accepted).toEqual([]);
    expect(rejected).toEqual([]);
    expect(queue.pendingPathCount()).toBe(1);
    expect(queue.pendingErrorCount()).toBe(4);

    queue.setReady(true);
    expect(accepted).toEqual([notebook]);
    expect(rejected).toHaveLength(4);
    expect(queue.handle(notebook)).toEqual({ kind: 'queued', path: notebook });
    expect(accepted).toEqual([notebook, notebook]);
    expect(queue.pendingPathCount()).toBe(0);
    expect(queue.pendingErrorCount()).toBe(0);
  });

  it('queues second-instance paths until the renderer is ready and forwards them in order', () => {
    const queue = new OpenPathQueue();
    const seen: string[] = [];
    queue.submit('/one');
    queue.submit('/two');
    expect(queue.pendingCount()).toBe(2);
    queue.setListener((path) => seen.push(path));
    expect(seen).toEqual([]);
    queue.setReady(true);
    expect(seen).toEqual(['/one', '/two']);
    expect(queue.pendingCount()).toBe(0);
    queue.submit('/three');
    expect(seen).toEqual(['/one', '/two', '/three']);
  });

  it('blocks close until flush resolves and allows retry after failure', async () => {
    const coordinator = new CloseCoordinator();
    let flushRequests = 0;
    let resolved: boolean | null = null;
    const pending = coordinator.requestClose(false, () => {
      flushRequests += 1;
    });
    void pending.then((allowed) => {
      resolved = allowed;
    });
    expect(flushRequests).toBe(1);
    expect(coordinator.isWaiting()).toBe(true);
    expect(coordinator.isClosing()).toBe(false);
    coordinator.resolveClose(false);
    await pending;
    expect(resolved).toBe(false);
    expect(coordinator.isClosing()).toBe(false);
    expect(coordinator.isWaiting()).toBe(false);
    const retry = coordinator.requestClose(true, () => {
      flushRequests += 2;
    });
    coordinator.resolveClose(true);
    await expect(retry).resolves.toBe(true);
    expect(coordinator.isClosing()).toBe(true);
    expect(coordinator.isWaiting()).toBe(false);
    expect(flushRequests).toBe(3);
    coordinator.reset();
    expect(coordinator.isClosing()).toBe(false);
  });

  it('normalizes and debounces window state persistence with clamped bounds', async () => {
    expect(normalizeWindowState(null)).toEqual(DEFAULT_WINDOW_STATE);
    expect(normalizeWindowState({ width: 10, height: 99999, maximized: true })).toEqual({
      width: 320,
      height: 16384,
      maximized: true
    });
    const saved: { width: number; height: number; maximized: boolean }[] = [];
    const tracker = new WindowStateTracker(null, (state) => saved.push(state), 10);
    expect(tracker.get()).toEqual(DEFAULT_WINDOW_STATE);
    tracker.update({ width: 1280, height: 800 }, false);
    tracker.update({ width: 1400, height: 900 }, false);
    expect(saved).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(saved).toEqual([{ width: 1400, height: 900, maximized: false }]);
    tracker.update({ width: 1400, height: 900 }, true);
    tracker.flush();
    expect(saved.at(-1)).toEqual({ width: 1400, height: 900, maximized: true });
  });
});
