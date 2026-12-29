/**
 * Electron lifecycle coordination helpers kept independent from Electron APIs
 * for testability: renderer URL resolution, CLI/Finder path forwarding, close/
 * flush guard, and window state.
 */

import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readZipArchive } from './adapters/zip-codec.js';

/** Result of parsing a notebook folder argument from process argv. */
export type OpenPathResult =
  { kind: 'none' } | { kind: 'ok'; path: string } | { kind: 'invalid'; reason: string };

/** Validate one optional notebook folder path argument. */
export function validateOpenPath(raw: string): OpenPathResult {
  if (raw.length === 0 || raw.startsWith('-')) return { kind: 'invalid', reason: 'empty path' };
  const absolute = isAbsolute(raw) ? raw : resolve(process.cwd(), raw);
  if (basename(absolute).startsWith('.')) return { kind: 'invalid', reason: 'hidden path' };
  try {
    if (!existsSync(absolute)) return { kind: 'invalid', reason: 'path does not exist' };
    const link = lstatSync(absolute);
    if (link.isSymbolicLink()) return { kind: 'invalid', reason: 'symlink path' };
    const archive = absolute.toLowerCase().endsWith('.zip');
    if (!link.isDirectory() && !(archive && link.isFile())) {
      return { kind: 'invalid', reason: 'path is not a directory' };
    }
    const real = realpathSync(absolute);
    const realStat = statSync(real);
    const valid = archive ? realStat.isFile() : realStat.isDirectory();
    if (!valid) return { kind: 'invalid', reason: 'path is not a directory' };
    if (archive) {
      try {
        readZipArchive(readFileSync(real));
      } catch {
        return { kind: 'invalid', reason: 'invalid archive' };
      }
    }
    return { kind: 'ok', path: real };
  } catch {
    return { kind: 'invalid', reason: 'unreadable path' };
  }
}

/** Parse the first notebook folder path from argv entries (skipping executable and flags). */
export function parseOpenPathArg(
  argv: readonly string[],
  cwd: string = process.cwd(),
  defaultApp: boolean = false
): OpenPathResult {
  // Unpackaged Electron starts as `electron <app-path> [args...]`; skip the app path too.
  const args = argv.slice(defaultApp ? 2 : 1).filter((arg) => !arg.startsWith('-'));
  if (args.length === 0) return { kind: 'none' };
  const raw = args[0]!;
  const absolute = isAbsolute(raw) ? raw : resolve(cwd, raw);
  return validateOpenPath(absolute);
}

/** Options for resolving the trusted renderer entry URL. */
export interface RendererUrlOptions {
  /** Development renderer URL from electron-vite, when running unpackaged. */
  devUrl?: string | undefined;
  /** Absolute filesystem path to the built renderer index.html. */
  rendererHtmlPath: string;
}

/** Resolve the trusted renderer URL without unsafe path interpolation. */
export function resolveRendererUrl(options: RendererUrlOptions): string {
  const devUrl = options.devUrl?.trim();
  if (devUrl) return devUrl;
  return pathToFileURL(resolve(options.rendererHtmlPath)).href;
}

/** Outcome of validating and queuing one macOS Finder open-file path. */
export type OpenFileHandleResult =
  { kind: 'queued'; path: string } | { kind: 'rejected'; reason: string };

/**
 * Queue/validate macOS Finder open-file folder requests arriving before or after
 * renderer readiness. Invalid paths are queued as errors instead of being opened,
 * so the renderer still authorizes every accepted folder through normal IPC.
 */
export class MacOpenFileQueue {
  private pendingPaths: string[] = [];
  private pendingErrors: string[] = [];
  private pathListener: ((path: string) => void) | null = null;
  private errorListener: ((reason: string) => void) | null = null;
  private ready = false;

  handle(rawPath: string): OpenFileHandleResult {
    const result = validateOpenPath(rawPath);
    if (result.kind === 'ok') {
      this.deliverPath(result.path);
      return { kind: 'queued', path: result.path };
    }
    const reason = result.kind === 'invalid' ? result.reason : 'invalid path';
    this.deliverError(reason);
    return { kind: 'rejected', reason };
  }

  setPathListener(listener: (path: string) => void): void {
    this.pathListener = listener;
    this.flush(this.pendingPaths, listener);
  }

  setErrorListener(listener: (reason: string) => void): void {
    this.errorListener = listener;
    this.flush(this.pendingErrors, listener);
  }

  setReady(ready: boolean): void {
    this.ready = ready;
    if (ready) {
      if (this.pathListener) this.flush(this.pendingPaths, this.pathListener);
      if (this.errorListener) this.flush(this.pendingErrors, this.errorListener);
    }
  }

  pendingPathCount(): number {
    return this.pendingPaths.length;
  }

  pendingErrorCount(): number {
    return this.pendingErrors.length;
  }

  private deliverPath(path: string): void {
    if (this.ready && this.pathListener) this.pathListener(path);
    else this.pendingPaths.push(path);
  }

  private deliverError(reason: string): void {
    if (this.ready && this.errorListener) this.errorListener(reason);
    else this.pendingErrors.push(reason);
  }

  private flush<T>(pending: T[], listener: (value: T) => void): void {
    if (!this.ready) return;
    for (const item of pending.splice(0)) listener(item);
  }
}

/** Queue/forward notebook open requests received while the window/renderer is busy. */
export class OpenPathQueue {
  private pending: string[] = [];
  private listener: ((path: string) => void) | null = null;
  private ready = false;

  setListener(listener: (path: string) => void): void {
    this.listener = listener;
    if (this.ready) this.flush();
  }

  setReady(ready: boolean): void {
    this.ready = ready;
    if (ready) this.flush();
  }

  submit(path: string): void {
    if (this.ready && this.listener) this.listener(path);
    else this.pending.push(path);
  }

  private flush(): void {
    if (!this.listener) return;
    const paths = this.pending.splice(0);
    for (const path of paths) this.listener(path);
  }

  pendingCount(): number {
    return this.pending.length;
  }
}

/** Coordinates close requests with the renderer flush handshake. */
export class CloseCoordinator {
  private closing = false;
  private waitingForFlush = false;
  private allowedWhenQuitting = false;
  private resolver: ((allowed: boolean) => void) | null = null;

  /** Begin a close request; returns a promise resolving to whether close may proceed. */
  requestClose(isQuitting: boolean, requestFlush: () => void): Promise<boolean> {
    if (this.closing) return Promise.resolve(this.allowedWhenQuitting);
    this.closing = true;
    this.allowedWhenQuitting = isQuitting;
    this.waitingForFlush = true;
    requestFlush();
    return new Promise<boolean>((resolveClose) => {
      this.resolver = resolveClose;
    });
  }

  /** Resolve pending flush result from renderer. */
  resolveClose(allowed: boolean): void {
    if (!this.waitingForFlush) return;
    this.waitingForFlush = false;
    this.closing = allowed;
    this.allowedWhenQuitting = allowed;
    const resolver = this.resolver;
    this.resolver = null;
    resolver?.(allowed);
  }

  isClosing(): boolean {
    return this.closing && !this.waitingForFlush;
  }

  isWaiting(): boolean {
    return this.waitingForFlush;
  }

  reset(): void {
    this.closing = false;
    this.waitingForFlush = false;
    this.allowedWhenQuitting = false;
    this.resolver = null;
  }
}

/** Persisted window dimensions and maximized flag. */
export interface WindowState {
  width: number;
  height: number;
  maximized: boolean;
}

/** Default window state. */
export const DEFAULT_WINDOW_STATE: WindowState = { width: 1024, height: 680, maximized: false };

/** Clamp and normalize restored window state. */
export function normalizeWindowState(state: Partial<WindowState> | null | undefined): WindowState {
  const clamp = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.min(16384, Math.max(320, Math.round(value)))
      : fallback;
  return {
    width: clamp(state?.width, DEFAULT_WINDOW_STATE.width),
    height: clamp(state?.height, DEFAULT_WINDOW_STATE.height),
    maximized: state?.maximized === true
  };
}

/** Tracks window bounds/maximized state and debounces persistence callbacks. */
export class WindowStateTracker {
  private state: WindowState;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    initial: Partial<WindowState> | null | undefined,
    private readonly save: (state: WindowState) => void,
    private readonly debounceMs = 400
  ) {
    this.state = normalizeWindowState(initial);
  }

  get(): WindowState {
    return { ...this.state };
  }

  update(bounds: { width: number; height: number }, maximized: boolean): void {
    if (maximized) {
      this.state = { ...this.state, maximized: true };
    } else {
      this.state = normalizeWindowState({
        width: bounds.width,
        height: bounds.height,
        maximized: false
      });
    }
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.save(this.get());
    }, this.debounceMs);
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.save(this.get());
  }
}
