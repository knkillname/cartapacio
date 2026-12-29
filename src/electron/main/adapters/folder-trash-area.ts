/**
 * Reserved hidden Trash area backed by a real notebook directory.
 *
 * All paths are validated against the reserved `.cartapacio/trash` namespace
 * and the notebook root, rejecting traversal, absolute paths, backslashes,
 * NULs, and symlink components. Writes use a sibling temporary file with
 * fsync before rename.
 */

import { randomUUID } from 'node:crypto';
import {
  closeSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import type { DirEntry, EntryKind } from '../../../core/model/types.js';
import { asRelPath } from '../../../core/model/paths.js';
import { NOTEBOOK_TRASH_DIR } from '../../../core/storage/trash.js';
import type { NodeStorageAdapter } from './node-storage.js';
import type { TrashArea } from './trash-store.js';

function validateReservedPath(rel: string): string[] {
  if (
    rel === '' ||
    isAbsolute(rel) ||
    rel.includes('\\') ||
    rel.includes('\0') ||
    !(rel === NOTEBOOK_TRASH_DIR || rel.startsWith(`${NOTEBOOK_TRASH_DIR}/`))
  ) {
    throw new Error(`Invalid reserved Trash path: ${JSON.stringify(rel)}`);
  }
  const segments = rel.split('/');
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new Error(`Invalid reserved Trash path: ${JSON.stringify(rel)}`);
    }
  }
  return segments;
}

function kindOf(entry: {
  isFile(): boolean;
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
}): EntryKind {
  if (entry.isSymbolicLink()) return 'symlink';
  if (entry.isFile()) return 'file';
  if (entry.isDirectory()) return 'dir';
  return 'other';
}

/** Notebook-rooted hidden Trash area for folder workspaces. */
export class FolderTrashArea implements TrashArea {
  constructor(private readonly root: string) {}

  private resolve(rel: string): string {
    const segments = validateReservedPath(rel);
    const root = resolve(this.root);
    const absolute = resolve(root, rel);
    const back = relative(root, absolute);
    if (back.startsWith('..') || isAbsolute(back)) {
      throw new Error(`Trash path escapes notebook root: ${rel}`);
    }
    let current = root;
    for (const segment of segments) {
      current = join(current, segment);
      try {
        if (lstatSync(current).isSymbolicLink()) {
          throw new Error(`Trash symlink path rejected: ${rel}`);
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') break;
        throw error;
      }
    }
    return absolute;
  }

  async listDir(rel: string): Promise<DirEntry[]> {
    const absolute = this.resolve(rel);
    try {
      return readdirSync(absolute, { withFileTypes: true })
        .map((entry) => ({ name: entry.name, kind: kindOf(entry) }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }

  async readText(rel: string): Promise<string> {
    return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(this.resolve(rel)));
  }

  async readBytes(rel: string): Promise<Uint8Array> {
    return new Uint8Array(readFileSync(this.resolve(rel)));
  }

  async writeAtomic(
    rel: string,
    bytes: Uint8Array,
    opts: { createParents?: boolean } = {}
  ): Promise<void> {
    const absolute = this.resolve(rel);
    if (opts.createParents) mkdirSync(dirname(absolute), { recursive: true });
    const temporary = `${absolute}.tmp-${process.pid}-${randomUUID().slice(0, 8)}`;
    try {
      writeFileSync(temporary, bytes);
      const fd = openSync(temporary, 'r+');
      try {
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(temporary, absolute);
    } catch (error) {
      rmSync(temporary, { force: true });
      throw error;
    }
  }

  async mkdir(rel: string, opts: { recursive?: boolean } = {}): Promise<void> {
    mkdirSync(this.resolve(rel), { recursive: opts.recursive === true });
  }

  async removeTree(rel: string): Promise<void> {
    const absolute = this.resolve(rel);
    const temporary = `${absolute}.removing-${process.pid}-${randomUUID().slice(0, 8)}`;
    try {
      renameSync(absolute, temporary);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    try {
      rmSync(temporary, { recursive: true, force: true });
    } catch (error) {
      try {
        renameSync(temporary, absolute);
      } catch {
        // The original remains recoverable under the temporary name.
      }
      throw error;
    }
  }
}

/** NodeStorageAdapter-backed area used to read legacy app-data Trash. */
export class LegacyTrashArea implements TrashArea {
  constructor(private readonly storage: NodeStorageAdapter) {}

  async listDir(rel: string): Promise<DirEntry[]> {
    return this.storage.listDir(asRelPath(rel));
  }

  async readText(rel: string): Promise<string> {
    return this.storage.readText(asRelPath(rel));
  }

  async readBytes(rel: string): Promise<Uint8Array> {
    return this.storage.readBytes(asRelPath(rel));
  }

  async writeAtomic(
    rel: string,
    bytes: Uint8Array,
    opts: { createParents?: boolean } = {}
  ): Promise<void> {
    await this.storage.writeAtomic(asRelPath(rel), bytes, {
      ...(opts.createParents !== undefined ? { createParents: opts.createParents } : {}),
      preserveMode: true
    });
  }

  async mkdir(rel: string, opts: { recursive?: boolean } = {}): Promise<void> {
    await this.storage.mkdir(asRelPath(rel), {
      ...(opts.recursive !== undefined ? { recursive: opts.recursive } : {})
    });
  }

  async removeTree(rel: string): Promise<void> {
    await this.storage.removeTree(asRelPath(rel));
  }
}
