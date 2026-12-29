/**
 * Polling watcher for open ZIP notebook files. Debounces and coalesces
 * external change events, ignores the adapter's own committed fingerprint,
 * suppresses writes during the service echo window, and serializes reloads.
 */

import { statSync } from 'node:fs';
import type { ZipStorageAdapter } from '../adapters/zip-storage.js';
import type { ActiveWorkspace } from './service.js';

const POLL_MS = 120;
const DEBOUNCE_MS = 150;

/** Start watching one open archive workspace and return its cleanup function. */
export function watchArchiveWorkspace(
  ws: ActiveWorkspace,
  onExternalChange: (ws: ActiveWorkspace) => Promise<void>,
  onError?: (message: string) => void
): () => void {
  const archive = ws.storage as ZipStorageAdapter;
  const initial = archive.currentFingerprint();
  let observedSize = initial.size;
  let observedMtime = initial.mtimeMs;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let pending = false;
  let stopped = false;

  const run = async (): Promise<void> => {
    timer = null;
    if (stopped) return;
    if (running) {
      pending = true;
      return;
    }
    running = true;
    try {
      await onExternalChange(ws);
    } catch {
      onError?.('Notebook archive became unreadable; keeping the previous snapshot');
    } finally {
      running = false;
    }
    if (pending && !stopped) {
      pending = false;
      schedule();
    }
  };

  const schedule = (): void => {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void run(), DEBOUNCE_MS);
  };

  const poll = (): void => {
    if (stopped) return;
    if (Date.now() < ws.suppressUntil) return;
    let size: number;
    let mtimeMs: number;
    try {
      const stats = statSync(ws.root);
      size = stats.size;
      mtimeMs = stats.mtimeMs;
    } catch {
      size = -1;
      mtimeMs = -1;
    }
    if (size === observedSize && Math.abs(mtimeMs - observedMtime) < 20) return;
    observedSize = size;
    observedMtime = mtimeMs;
    const fingerprint = archive.currentFingerprint();
    if (size === fingerprint.size && Math.abs(mtimeMs - fingerprint.mtimeMs) < 20) return;
    schedule();
  };

  const interval = setInterval(poll, POLL_MS);
  interval.unref?.();
  return () => {
    stopped = true;
    clearInterval(interval);
    if (timer) clearTimeout(timer);
    timer = null;
  };
}
