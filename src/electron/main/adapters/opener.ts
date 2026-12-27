/** Allowlisting OS opener for external URLs and validated notebook assets. */

import { lstatSync, realpathSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';
import type { RelPath } from '../../../core/model/paths.js';
import { asRelPath, validateRelPath } from '../../../core/model/paths.js';
import type { WorkspaceId } from '../../../core/model/types.js';
import type { Opener } from '../../../core/ports/system.js';
import { validateExternalUrl } from '../security.js';

const BLOCKED_EXTENSIONS = new Set([
  '.desktop',
  '.app',
  '.command',
  '.sh',
  '.bash',
  '.zsh',
  '.run',
  '.appimage',
  '.exe',
  '.bat',
  '.cmd',
  '.ps1',
  '.url',
  '.webloc',
  '.lnk',
  '.jar'
]);

/** Report whether an asset extension/permission is forbidden for opening. */
export function isBlockedAsset(relativePath: string, mode?: number): boolean {
  const lower = basename(relativePath).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(extname(lower))) return true;
  if (mode !== undefined && (mode & 0o111) !== 0) return true;
  return false;
}

/** Validate a notebook-relative asset and return its canonical absolute path. */
export function resolveValidatedAsset(
  root: string,
  rel: RelPath
): { absolute: string; mode: number } {
  const problem = validateRelPath(rel);
  if (problem) throw new Error(`Invalid asset path (${problem.kind})`);
  const rootCanonical = realpathSync(root);
  const components = rel.split('/');
  let current = rootCanonical;
  for (let index = 0; index < components.length; index += 1) {
    current = join(current, components[index]!);
    let stat;
    try {
      stat = lstatSync(current);
    } catch {
      throw new Error('Asset not found');
    }
    if (stat.isSymbolicLink()) throw new Error('Asset symlink is not allowed');
    if (index < components.length - 1 && !stat.isDirectory()) {
      throw new Error('Asset parent is not a directory');
    }
  }
  const stat = lstatSync(current);
  if (!stat.isFile()) throw new Error('Asset is not a regular file');
  const real = realpathSync(current);
  const relBack = relative(rootCanonical, real);
  if (relBack.startsWith('..') || relBack === '' || resolve(real) !== real) {
    throw new Error('Asset escapes notebook root');
  }
  if (isBlockedAsset(rel, stat.mode & 0o7777)) throw new Error('Asset type is not allowed to open');
  return { absolute: real, mode: stat.mode & 0o7777 };
}

/** Options for ElectronOpener. */
export interface OpenerOptions {
  rootFor: (workspace: WorkspaceId) => string | null;
  openExternal: (url: string) => Promise<void>;
  openPath: (absolutePath: string) => Promise<string>;
}

/** Electron opener implementing allowlist and canonical asset validation. */
export class ElectronOpener implements Opener {
  constructor(private readonly options: OpenerOptions) {}

  async openExternal(url: string): Promise<void> {
    const validated = validateExternalUrl(url);
    if (!validated.ok) throw new Error(`External URL rejected: ${validated.reason}`);
    await this.options.openExternal(validated.url);
  }

  async openNotebookAsset(workspace: WorkspaceId, rel: RelPath): Promise<void> {
    const root = this.options.rootFor(workspace);
    if (!root) throw new Error('Workspace is not open');
    const { absolute } = resolveValidatedAsset(root, asRelPath(rel));
    const failure = await this.options.openPath(absolute);
    if (failure !== '') throw new Error(failure || 'Could not open asset');
  }
}
