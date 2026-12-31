/**
 * Debounced recursive filesystem watcher for Electron workspaces.
 * Uses one discovery pass and platform recursive watching when available,
 * falling back to per-directory watchers; emits coalesced batches and filters
 * hidden/temp files while supporting own-write suppression.
 */

import { existsSync, readdirSync, statSync, watch, type FSWatcher } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import type { FileChange, WorkspaceId } from '../../../core/model/types.js';
import type { FileWatcher } from '../../../core/ports/watcher.js';
import { asRelPath } from '../../../core/model/paths.js';

/** Options for constructing a NodeFileWatcher. */
export interface NodeFileWatcherOptions {
  debounceMs?: number;
  suppressMs?: number;
  onError?: (error: Error) => void;
  /** Injected watch implementation, used by tests to simulate watcher failures. */
  watchImpl?: typeof watch;
}

interface ActiveWatch {
  watchers: FSWatcher[];
  watchedDirs: Set<string>;
  known: Set<string>;
  recursive: boolean;
  suppressed: Map<string, number>;
  pending: Map<string, FileChange>;
  timer: ReturnType<typeof setTimeout> | null;
  listener: (batch: FileChange[]) => void;
  onError: ((error: Error) => void) | undefined;
}

interface TreeDiscovery {
  directories: string[];
  known: Set<string>;
}

type WatchCall = (
  dir: string,
  listener: (event: string, filename: string | Buffer | null) => void,
  options?: { recursive?: boolean }
) => FSWatcher;

function recursiveUnsupported(error: Error): boolean {
  const code = (error as NodeJS.ErrnoException).code ?? '';
  return (
    ['ERR_FEATURE_UNAVAILABLE_ON_PLATFORM', 'ENOSYS', 'ENOTSUP', 'EINVAL'].includes(code) ||
    /recursive/i.test(error.message)
  );
}

/** Node recursive watcher implementing the core FileWatcher port. */
export class NodeFileWatcher implements FileWatcher {
  readonly available = true;
  private readonly roots = new Map<string, string>();
  private readonly active = new Map<string, ActiveWatch>();
  private readonly debounceMs: number;
  private readonly suppressMs: number;
  private readonly onError?: (error: Error) => void;
  private readonly watchImpl: WatchCall;

  constructor(options: NodeFileWatcherOptions = {}) {
    this.debounceMs = options.debounceMs ?? 350;
    this.suppressMs = options.suppressMs ?? 600;
    if (options.onError) this.onError = options.onError;
    this.watchImpl = (options.watchImpl ?? watch) as unknown as WatchCall;
  }

  /** Associate a workspace id with its root directory before watching. */
  registerWorkspace(workspaceId: WorkspaceId, root: string): void {
    this.roots.set(workspaceId, root);
  }

  /** Suppress events for a relative path after an own atomic write. */
  suppress(workspaceId: WorkspaceId, relPath: string, durationMs = this.suppressMs): void {
    const active = this.active.get(workspaceId as string);
    if (!active) return;
    active.suppressed.set(relPath, Date.now() + durationMs);
  }

  private isHidden(relPath: string): boolean {
    return relPath.split('/').some((segment) => segment.startsWith('.'));
  }

  /** Discover known files and directories in one traversal. */
  private discoverTree(root: string): TreeDiscovery {
    const directories: string[] = [];
    const known = new Set<string>();
    const walk = (dir: string): void => {
      directories.push(dir);
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile()) {
          const rel = relative(root, full).split(sep).join('/');
          if (!this.isHidden(rel)) known.add(rel);
        }
      }
    };
    walk(root);
    return { directories, known };
  }

  watch(
    workspace: WorkspaceId,
    onChange: (batch: FileChange[]) => void,
    onError?: (error: Error) => void
  ): () => void {
    this.stop(workspace);
    const root = this.roots.get(workspace as string);
    if (!root || !existsSync(root)) return () => undefined;
    const discovered = this.discoverTree(root);

    const active: ActiveWatch = {
      watchers: [],
      watchedDirs: new Set(),
      known: discovered.known,
      recursive: false,
      suppressed: new Map(),
      pending: new Map(),
      timer: null,
      listener: onChange,
      onError
    };

    const notifyError = (error: unknown): void => {
      const normalized = error instanceof Error ? error : new Error(String(error));
      active.onError?.(normalized);
      this.onError?.(normalized);
    };

    const flush = (): void => {
      active.timer = null;
      if (active.pending.size === 0) return;
      const now = Date.now();
      for (const [path, until] of active.suppressed) {
        if (until <= now) active.suppressed.delete(path);
      }
      const batch = [...active.pending.values()].filter(
        (change) => !active.suppressed.has(change.path)
      );
      active.pending.clear();
      if (batch.length > 0) active.listener(batch);
    };

    const enqueue = (rel: string): void => {
      if (rel === '' || this.isHidden(rel)) return;
      const full = join(root, rel);
      let nextKind: FileChange['kind'];
      if (!existsSync(full)) {
        // macOS FSEvents can replay phantom paths for the watched directory itself;
        // only report deletion for files previously known or queued in this workspace.
        if (!active.known.has(rel) && !active.pending.has(rel)) return;
        nextKind = 'deleted';
        active.known.delete(rel);
      } else {
        try {
          const st = statSync(full);
          if (st.isDirectory()) return;
          nextKind = active.known.has(rel) ? 'changed' : 'created';
          active.known.add(rel);
        } catch {
          nextKind = 'deleted';
          active.known.delete(rel);
        }
      }
      const existing = active.pending.get(rel);
      if (existing && existing.kind === nextKind) return;
      // Preserve a created event if follow-up change events arrive in the same debounce batch.
      if (existing?.kind === 'created' && nextKind === 'changed') return;
      active.pending.set(rel, { path: asRelPath(rel), kind: nextKind });
      if (!active.timer) active.timer = setTimeout(flush, this.debounceMs);
    };

    const attachFallbackDir = (dir: string): void => {
      if (active.watchedDirs.has(dir)) return;
      active.watchedDirs.add(dir);
      try {
        const watcher = this.watchImpl(dir, (event, filename) => {
          handleEvent(dir, event, filename);
        });
        watcher.on('error', (error) => notifyError(error));
        active.watchers.push(watcher);
      } catch (error) {
        notifyError(error);
      }
    };

    const attachFallbackTree = (dir: string): void => {
      if (active.watchedDirs.has(dir)) return;
      attachFallbackDir(dir);
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith('.') || !entry.isDirectory()) continue;
        attachFallbackTree(join(dir, entry.name));
      }
    };

    const attachFallback = (): void => {
      active.recursive = false;
      active.watchedDirs.clear();
      for (const dir of discovered.directories) attachFallbackDir(dir);
    };

    const handleEvent = (dir: string, event: string, filename: string | Buffer | null): void => {
      if (!filename) {
        notifyError(new Error('File watcher events are unavailable'));
        return;
      }
      const rawName = filename.toString();
      const full = isAbsolute(rawName) ? rawName : join(dir, rawName);
      const rel = relative(root, full).split(sep).join('/');
      if (rel === '' || rel === '..' || rel.startsWith('../') || this.isHidden(rel)) return;
      enqueue(rel);
      if (event === 'rename' && existsSync(full)) {
        try {
          if (statSync(full).isDirectory() && !active.recursive) {
            attachFallbackTree(full);
          }
        } catch {
          // ignore racing delete
        }
      }
    };

    try {
      const recursiveWatcher = this.watchImpl(
        root,
        (event, filename) => handleEvent(root, event, filename),
        { recursive: true }
      );
      active.recursive = true;
      recursiveWatcher.on('error', (error) => {
        if (recursiveUnsupported(error) && active.watchers[0] === recursiveWatcher) {
          try {
            recursiveWatcher.close();
          } catch {
            // ignore close failure during fallback
          }
          active.watchers = [];
          attachFallback();
          return;
        }
        notifyError(error);
      });
      active.watchers.push(recursiveWatcher);
    } catch {
      attachFallback();
    }

    this.active.set(workspace as string, active);
    return () => this.stop(workspace);
  }

  private stop(workspace: WorkspaceId): void {
    const active = this.active.get(workspace as string);
    if (!active) return;
    if (active.timer) clearTimeout(active.timer);
    for (const watcher of active.watchers) {
      try {
        watcher.close();
      } catch {
        // ignore
      }
    }
    this.active.delete(workspace as string);
  }
}
