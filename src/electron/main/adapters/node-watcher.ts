/**
 * Debounced recursive filesystem watcher for Electron workspaces.
 * Emits coalesced change batches; hidden/temp files are filtered and own
 * writes can be suppressed for a short window.
 */

import { existsSync, readdirSync, statSync, watch, type FSWatcher } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { FileChange, WorkspaceId } from '../../../core/model/types.js';
import type { FileWatcher } from '../../../core/ports/watcher.js';
import { asRelPath } from '../../../core/model/paths.js';

/** Options for constructing a NodeFileWatcher. */
export interface NodeFileWatcherOptions {
  debounceMs?: number;
  suppressMs?: number;
  onError?: (error: Error) => void;
}

interface ActiveWatch {
  watchers: FSWatcher[];
  watchedDirs: Set<string>;
  known: Set<string>;
  suppressed: Map<string, number>;
  pending: Map<string, FileChange>;
  timer: ReturnType<typeof setTimeout> | null;
  listener: (batch: FileChange[]) => void;
}

/** Node recursive watcher implementing the core FileWatcher port. */
export class NodeFileWatcher implements FileWatcher {
  readonly available = true;
  private readonly roots = new Map<string, string>();
  private readonly active = new Map<string, ActiveWatch>();
  private readonly debounceMs: number;
  private readonly suppressMs: number;
  private readonly onError?: (error: Error) => void;

  constructor(options: NodeFileWatcherOptions = {}) {
    this.debounceMs = options.debounceMs ?? 350;
    this.suppressMs = options.suppressMs ?? 600;
    if (options.onError) this.onError = options.onError;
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

  private initialKnown(root: string): Set<string> {
    const known = new Set<string>();
    const walk = (dir: string): void => {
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
    return known;
  }

  watch(workspace: WorkspaceId, onChange: (batch: FileChange[]) => void): () => void {
    this.stop(workspace);
    const root = this.roots.get(workspace as string);
    if (!root || !existsSync(root)) return () => undefined;

    const active: ActiveWatch = {
      watchers: [],
      watchedDirs: new Set(),
      known: this.initialKnown(root),
      suppressed: new Map(),
      pending: new Map(),
      timer: null,
      listener: onChange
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

    const attachTree = (dir: string): void => {
      if (active.watchedDirs.has(dir)) return;
      active.watchedDirs.add(dir);
      try {
        const watcher = watch(dir, (event, filename) => {
          if (!filename) {
            for (const known of active.known) enqueue(known);
            return;
          }
          const full = join(dir, filename.toString());
          const rel = relative(root, full).split(sep).join('/');
          if (this.isHidden(rel)) return;
          enqueue(rel);
          if (event === 'rename' && existsSync(full)) {
            try {
              if (statSync(full).isDirectory()) attachTree(full);
            } catch {
              // ignore racing delete
            }
          }
        });
        watcher.on('error', (error) => this.onError?.(error));
        active.watchers.push(watcher);
      } catch (error) {
        this.onError?.(error instanceof Error ? error : new Error(String(error)));
      }
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith('.') || !entry.isDirectory()) continue;
        attachTree(join(dir, entry.name));
      }
    };

    attachTree(root);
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
