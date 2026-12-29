/**
 * Notebook root validation and new-notebook configuration bootstrap.
 *
 * Validates GUI root paths, initializes `cartapacio.toml` for new notebooks
 * without overwriting existing files, and reports configuration write failures
 * as non-fatal startup notices.
 */

import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { DEFAULT_CONFIG_TEMPLATE } from '../../../core/config/toml.js';
import { asRelPath } from '../../../core/model/index.js';
import { scanNotebook } from '../../../core/notebook/index.js';
import { RouterError } from '../ipc/router.js';
import { NodeStorageAdapter } from '../adapters/node-storage.js';
import { readZipArchive } from '../adapters/zip-codec.js';
import type { WorkspaceKind } from './workspace-storage.js';

/** Validated canonical root and non-fatal startup notice codes. */
export interface ValidatedNotebookRoot {
  /** Canonical resolved path of the notebook folder or archive file. */
  canonical: string;
  /** Workspace container kind. */
  kind: WorkspaceKind;
  /** Non-fatal startup notice codes such as `default-config-failed`. */
  notices: string[];
}

/**
 * Validate an open/new notebook root and optionally create default folder config.
 * Throws `RouterError` for invalid roots, non-empty new folders, existing new
 * archive targets, or malformed archives.
 */
export async function validateNotebookRoot(
  rootInput: string,
  mode: 'open' | 'new'
): Promise<ValidatedNotebookRoot> {
  const notices: string[] = [];
  const absolute = resolve(rootInput);
  const archivePath = absolute.toLowerCase().endsWith('.zip');
  if (archivePath) {
    if (basename(absolute).startsWith('.')) {
      throw new RouterError('invalid-path', 'Notebook file cannot be hidden', rootInput);
    }
    if (mode === 'new') {
      if (existsSync(absolute)) {
        throw new RouterError('already-exists', 'Target path already exists', rootInput);
      }
      if (!existsSync(dirname(absolute)) || !statSync(dirname(absolute)).isDirectory()) {
        throw new RouterError('not-found', 'Notebook archive folder does not exist', rootInput);
      }
      const canonical = resolve(realpathSync(dirname(absolute)), basename(absolute));
      return { canonical, kind: 'archive', notices };
    }
    if (!existsSync(absolute))
      throw new RouterError('not-found', 'Notebook archive does not exist', rootInput);
    const link = lstatSync(absolute);
    if (link.isSymbolicLink())
      throw new RouterError('invalid-path', 'Notebook archive cannot be a symlink', rootInput);
    if (!link.isFile())
      throw new RouterError('invalid-path', 'Notebook archive path is not a file', rootInput);
    const canonical = realpathSync(absolute);
    try {
      readZipArchive(readFileSync(canonical));
    } catch (error) {
      throw new RouterError(
        'invalid-path',
        error instanceof Error ? error.message : 'Invalid ZIP notebook',
        rootInput
      );
    }
    return { canonical, kind: 'archive', notices };
  }
  if (!existsSync(absolute))
    throw new RouterError('not-found', 'Notebook folder does not exist', rootInput);
  const link = lstatSync(absolute);
  if (link.isSymbolicLink())
    throw new RouterError('invalid-path', 'Notebook folder cannot be a symlink', rootInput);
  if (!link.isDirectory())
    throw new RouterError('invalid-path', 'Notebook path is not a folder', rootInput);
  if (basename(absolute).startsWith('.'))
    throw new RouterError('invalid-path', 'Notebook folder cannot be hidden', rootInput);
  const canonical = realpathSync(absolute);
  if (mode === 'new') {
    const storage = new NodeStorageAdapter(canonical);
    const pages = await scanNotebook(storage, []);
    if (pages.length > 0) {
      throw new RouterError(
        'already-exists',
        'New notebook folder must not contain pages',
        canonical
      );
    }
    const configPath = asRelPath('cartapacio.toml');
    if ((await storage.stat(configPath)) === null) {
      try {
        await storage.writeExclusive(configPath, new TextEncoder().encode(DEFAULT_CONFIG_TEMPLATE));
      } catch {
        notices.push('default-config-failed');
      }
    }
  }
  return { canonical, kind: 'folder', notices };
}
