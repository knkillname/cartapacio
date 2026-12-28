/**
 * Notebook root validation and new-notebook configuration bootstrap.
 *
 * Validates GUI root paths, initializes `cartapacio.toml` for new notebooks
 * without overwriting existing files, and reports configuration write failures
 * as non-fatal startup notices.
 */

import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { DEFAULT_CONFIG_TEMPLATE } from '../../../core/config/toml.js';
import { asRelPath } from '../../../core/model/index.js';
import { scanNotebook } from '../../../core/notebook/index.js';
import { RouterError } from '../ipc/router.js';
import { NodeStorageAdapter } from '../adapters/node-storage.js';

/** Validated canonical root and non-fatal startup notice codes. */
export interface ValidatedNotebookRoot {
  /** Canonical resolved path of the notebook folder. */
  canonical: string;
  /** Non-fatal startup notice codes such as `default-config-failed`. */
  notices: string[];
}

/**
 * Validate an open/new notebook root and optionally create default config.
 * Throws `RouterError` for invalid roots or non-empty new-notebook folders.
 */
export async function validateNotebookRoot(
  rootInput: string,
  mode: 'open' | 'new'
): Promise<ValidatedNotebookRoot> {
  const notices: string[] = [];
  const absolute = resolve(rootInput);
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
  return { canonical, notices };
}
