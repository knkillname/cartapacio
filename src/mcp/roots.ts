/** Explicit authorized notebook roots for the stdio MCP server. */

import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { asRelPath, type RelPath } from '../core/model/paths.js';
import { readZipArchive } from '../electron/main/adapters/zip-codec.js';
import { workspaceDisplayName } from '../electron/main/notebook/workspace-storage.js';
import { McpError } from './errors.js';

/** Supported authorized notebook container kinds. */
export type AuthorizedRootKind = 'folder' | 'archive';

/** One canonical authorized notebook root and its opaque MCP workspace id. */
export interface AuthorizedRoot {
  workspaceId: string;
  root: string;
  name: string;
  kind: AuthorizedRootKind;
}

/** One canonical notebook root validated against the MCP root rules. */
export interface ValidatedNotebookRoot {
  canonical: string;
  name: string;
  kind: AuthorizedRootKind;
}

/** Validate and canonicalize one explicit folder or `.zip` root without opening a workspace. */
export function validateNotebookRoot(
  rawPath: string,
  cwd: string = process.cwd()
): ValidatedNotebookRoot {
  if (rawPath.trim() === '') throw new McpError('invalid-root', 'Notebook path is empty');
  const absolute = isAbsolute(rawPath) ? rawPath : resolve(cwd, rawPath);
  if (!existsSync(absolute)) {
    throw new McpError('invalid-root', `Notebook path does not exist: ${rawPath}`);
  }
  const link = lstatSync(absolute);
  if (link.isSymbolicLink()) {
    throw new McpError('invalid-root', `Notebook path cannot be a symlink: ${rawPath}`);
  }
  if (basename(absolute).startsWith('.')) {
    throw new McpError('invalid-root', `Notebook path cannot be hidden: ${rawPath}`);
  }
  const archivePath = absolute.toLowerCase().endsWith('.zip');
  if (archivePath) {
    if (!link.isFile()) {
      throw new McpError('invalid-root', `Notebook archive path is not a file: ${rawPath}`);
    }
    const canonical = realpathSync(absolute);
    if (!statSync(canonical).isFile()) {
      throw new McpError('invalid-root', `Notebook archive path is not a file: ${rawPath}`);
    }
    try {
      readZipArchive(readFileSync(canonical));
    } catch (error) {
      throw new McpError(
        'invalid-root',
        `Invalid ZIP notebook ${rawPath}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    return {
      canonical,
      name: workspaceDisplayName(canonical, 'archive'),
      kind: 'archive'
    };
  }
  if (!link.isDirectory()) {
    throw new McpError('invalid-root', `Notebook path is not a folder or .zip file: ${rawPath}`);
  }
  const canonical = realpathSync(absolute);
  if (!statSync(canonical).isDirectory()) {
    throw new McpError('invalid-root', `Notebook path is not a folder: ${rawPath}`);
  }
  return { canonical, name: basename(canonical), kind: 'folder' };
}

/** Map of opaque workspace ids to canonical authorized roots. */
export class AuthorizedRoots {
  private readonly roots = new Map<string, AuthorizedRoot>();

  constructor(private readonly cwd: string = process.cwd()) {}

  /** Validate and register one explicit folder or `.zip` root; duplicate canonical roots are rejected. */
  add(rawPath: string): AuthorizedRoot {
    const { canonical, name, kind } = validateNotebookRoot(rawPath, this.cwd);
    for (const existing of this.roots.values()) {
      if (existing.root === canonical) {
        throw new McpError('duplicate-root', `Notebook is already authorized: ${rawPath}`);
      }
    }
    const workspaceId = `ws_${randomUUID().replace(/-/gu, '').slice(0, 12)}`;
    const entry: AuthorizedRoot = { workspaceId, root: canonical, name, kind };
    this.roots.set(workspaceId, entry);
    return entry;
  }

  /** Return all authorized roots in startup order. */
  all(): AuthorizedRoot[] {
    return [...this.roots.values()];
  }

  /** Require an authorized workspace id or reject the request. */
  require(workspaceId: string): AuthorizedRoot {
    const root = this.roots.get(workspaceId);
    if (!root) {
      throw new McpError('unauthorized-workspace', 'Workspace is not authorized or not open');
    }
    return root;
  }

  /** Resolve a notebook-relative path for an authorized folder or archive workspace. */
  resolveRelative(
    workspaceId: string,
    rawPath: string
  ): { workspace: AuthorizedRoot; relativePath: RelPath; absolute: string | null } {
    const workspace = this.require(workspaceId);
    let relativePath: RelPath;
    try {
      relativePath = asRelPath(rawPath.replace(/^\.\//u, ''));
    } catch {
      throw new McpError('invalid-path', `Invalid notebook-relative path: ${rawPath}`);
    }
    if (workspace.kind === 'archive') {
      return { workspace, relativePath, absolute: null };
    }
    const absolute = resolve(workspace.root, relativePath);
    const relBack = relative(workspace.root, absolute);
    if (relBack === '' || relBack.startsWith('..') || isAbsolute(relBack)) {
      throw new McpError('invalid-path', `Path escapes authorized notebook: ${rawPath}`);
    }
    let current = workspace.root;
    for (const segment of relativePath.split('/')) {
      current = join(current, segment);
      try {
        if (lstatSync(current).isSymbolicLink()) {
          throw new McpError('invalid-path', `Symlink path rejected: ${rawPath}`);
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') break;
        throw error;
      }
    }
    return { workspace, relativePath, absolute };
  }

  /** Resolve a path allowing the notebook root itself when rawPath is empty. */
  resolveInWorkspace(
    workspaceId: string,
    rawPath: string
  ): { workspace: AuthorizedRoot; relativePath: RelPath | null; absolute: string | null } {
    const workspace = this.require(workspaceId);
    if (rawPath.trim() === '') {
      return { workspace, relativePath: null, absolute: workspace.root };
    }
    const resolved = this.resolveRelative(workspaceId, rawPath);
    return resolved;
  }
}
