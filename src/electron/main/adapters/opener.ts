/** Allowlisting OS opener for external URLs and validated workspace assets. */

import { randomUUID } from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import type { RelPath } from '../../../core/model/paths.js';
import { asRelPath, validateRelPath } from '../../../core/model/paths.js';
import type { WorkspaceId } from '../../../core/model/types.js';
import type { StorageAdapter } from '../../../core/ports/storage.js';
import type { Opener } from '../../../core/ports/system.js';
import { validateExternalUrl } from '../security.js';

/** Validate a notebook-relative asset and return its canonical absolute path. */
export function resolveValidatedAsset(
  root: string,
  rel: RelPath
): { absolute: string; mode: number } {
  return resolveValidatedEntry(root, rel, 'file');
}

function resolveValidatedEntry(
  root: string,
  rel: RelPath,
  expected: 'file' | 'directory'
): { absolute: string; mode: number } {
  const label = expected === 'file' ? 'Asset' : 'Resources directory';
  const problem = validateRelPath(rel);
  if (problem)
    throw new Error(
      `Invalid ${expected === 'file' ? 'asset' : 'resource directory'} path (${problem.kind})`
    );
  const rootCanonical = realpathSync(root);
  const components = rel.split('/');
  let current = rootCanonical;
  for (let index = 0; index < components.length; index += 1) {
    current = join(current, components[index]!);
    let stat;
    try {
      stat = lstatSync(current);
    } catch {
      throw new Error(`${label} not found`);
    }
    if (stat.isSymbolicLink()) throw new Error(`${label} symlink is not allowed`);
    if (index < components.length - 1 && !stat.isDirectory()) {
      throw new Error(`${label} parent is not a directory`);
    }
  }
  const stat = lstatSync(current);
  if (expected === 'file' && !stat.isFile()) throw new Error('Asset is not a regular file');
  if (expected === 'directory' && !stat.isDirectory()) {
    throw new Error('Resources path is not a directory');
  }
  const real = realpathSync(current);
  const relBack = relative(rootCanonical, real);
  if (relBack.startsWith('..') || relBack === '' || resolve(real) !== real) {
    throw new Error(
      expected === 'file'
        ? 'Asset escapes notebook root'
        : 'Resources directory escapes notebook root'
    );
  }
  return { absolute: real, mode: stat.mode & 0o7777 };
}

function resolveValidatedDirectory(root: string, rel: RelPath): string {
  return resolveValidatedEntry(root, rel, 'directory').absolute;
}

/** Workspace storage source used when opening assets from archive workspaces. */
export interface OpenerWorkspace {
  /** Workspace container kind. */
  kind: 'folder' | 'archive';
  /** Canonical folder or archive path. */
  root: string;
  /** Storage adapter for archive access. */
  storage: StorageAdapter;
}

/** Options for ElectronOpener. */
export interface OpenerOptions {
  rootFor?: (workspace: WorkspaceId) => string | null;
  workspaceFor?: (workspace: WorkspaceId) => OpenerWorkspace | null;
  openExternal: (url: string) => Promise<void>;
  openPath: (absolutePath: string) => Promise<string>;
  /** Override temporary extraction root for tests. */
  tempRoot?: string;
  /** Injectable clock for TTL sweep tests. */
  now?: () => number;
}

interface ExtractedRecord {
  workspaceId: WorkspaceId;
  directory: string;
  createdAt: number;
}

const MAX_ARCHIVE_FILE_BYTES = 64 * 1024 * 1024;

/** Electron opener implementing allowlist, validation, and archive temp extraction. */
export class ElectronOpener implements Opener {
  tempRoot: string;
  private readonly extracted: ExtractedRecord[] = [];

  constructor(private readonly options: OpenerOptions) {
    this.tempRoot = options.tempRoot ?? join(tmpdir(), 'cartapacio-open');
  }

  async openExternal(url: string): Promise<void> {
    const validated = validateExternalUrl(url);
    if (!validated.ok) throw new Error(`External URL rejected: ${validated.reason}`);
    await this.options.openExternal(validated.url);
  }

  private workspaceFor(workspace: WorkspaceId): OpenerWorkspace | null {
    if (this.options.workspaceFor) return this.options.workspaceFor(workspace);
    const root = this.options.rootFor?.(workspace) ?? null;
    if (!root) return null;
    return { kind: 'folder', root, storage: null as never };
  }

  private async openValidatedPath(absolute: string): Promise<void> {
    const failure = await this.options.openPath(absolute);
    if (failure !== '') throw new Error(failure || 'Could not open path');
  }

  async openNotebookAsset(workspaceId: WorkspaceId, rel: RelPath): Promise<void> {
    const workspace = this.workspaceFor(workspaceId);
    if (!workspace) throw new Error('Workspace is not open');
    if (workspace.kind === 'folder') {
      const { absolute } = resolveValidatedAsset(workspace.root, asRelPath(rel));
      await this.openValidatedPath(absolute);
      return;
    }
    const problem = validateRelPath(rel);
    if (problem) throw new Error(`Invalid asset path (${problem.kind})`);
    const stat = await workspace.storage.stat(rel);
    if (!stat || stat.kind !== 'file') throw new Error('Asset not found');
    if (stat.size > MAX_ARCHIVE_FILE_BYTES) throw new Error('Asset exceeds maximum size');
    const bytes = await workspace.storage.readBytes(rel);
    const directory = join(this.tempRoot, randomUUID());
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const file = join(directory, basename(rel));
    writeFileSync(file, bytes, { mode: 0o600 });
    const record: ExtractedRecord = {
      workspaceId,
      directory,
      createdAt: (this.options.now ?? Date.now)()
    };
    this.extracted.push(record);
    try {
      await this.openValidatedPath(file);
    } catch (error) {
      this.removeRecord(record);
      throw error;
    }
  }

  async openNotebookResourcesDirectory(workspaceId: WorkspaceId, basePath: RelPath): Promise<void> {
    const workspace = this.workspaceFor(workspaceId);
    if (!workspace) throw new Error('Workspace is not open');
    if (workspace.kind === 'archive') {
      throw new Error('Resources directory is unavailable in ZIP notebooks');
    }
    const directory = resolveValidatedDirectory(workspace.root, asRelPath(basePath));
    await this.openValidatedPath(directory);
  }

  private removeRecord(record: ExtractedRecord): void {
    const index = this.extracted.indexOf(record);
    if (index >= 0) this.extracted.splice(index, 1);
    rmSync(record.directory, { recursive: true, force: true });
  }

  /** Remove extracted temporary files for a closed workspace. */
  cleanupWorkspace(workspaceId: WorkspaceId): void {
    for (const record of [...this.extracted]) {
      if (record.workspaceId === workspaceId) this.removeRecord(record);
    }
  }

  /** Remove every extracted temporary file on application quit. */
  cleanupAll(): void {
    for (const record of [...this.extracted]) this.removeRecord(record);
  }

  /** Delete tracked and orphaned temporary directories older than maxAgeMs. */
  sweepStale(maxAgeMs = 24 * 60 * 60 * 1000, now = (this.options.now ?? Date.now)()): number {
    let removed = 0;
    for (const record of [...this.extracted]) {
      if (now - record.createdAt > maxAgeMs) {
        this.removeRecord(record);
        removed += 1;
      }
    }
    try {
      for (const name of readdirSync(this.tempRoot)) {
        const directory = join(this.tempRoot, name);
        try {
          const stat = statSync(directory);
          if (now - stat.mtimeMs > maxAgeMs) {
            rmSync(directory, { recursive: true, force: true });
            removed += 1;
          }
        } catch {
          // ignore disappearing entries
        }
      }
    } catch {
      // temp root absent
    }
    return removed;
  }
}

/** Touch a temp directory timestamp (used by tests to simulate crash leftovers). */
export function setTempTimestamp(path: string, mtimeMs: number): void {
  utimesSync(path, new Date(mtimeMs), new Date(mtimeMs));
}
