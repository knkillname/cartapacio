/**
 * Page-owned resource bundles: listing, collision-safe adds, rename validation,
 * pending-page materialization, and exact resource snapshots.
 */

import { folderPathIsIgnored } from '../config/paths.js';
import { createNote, serializeNote } from '../document/note.js';
import {
  asRelPath,
  compareRelPaths,
  fileName,
  joinRelPath,
  pageContentPath,
  parentPath,
  type RelPath
} from '../model/paths.js';
import type { PageNode } from '../model/types.js';
import type { StorageAdapter } from '../ports/storage.js';
import { newPageBody } from './journal.js';
import { scanNotebook } from './scan.js';
import { pageDisplayTitle } from './slug.js';
import { NotebookError } from './types.js';

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp']);

/** One managed asset inside a page resource bundle. */
export interface PageResource {
  /** Bundle-relative path shown in the explorer. */
  relativePath: RelPath;
  /** Notebook-relative path used for open/rename/delete operations. */
  filePath: RelPath;
  name: string;
  kind: 'image' | 'file';
  size: number;
}

/** Incoming file selected for adding to a page bundle. */
export interface IncomingResource {
  name: string;
  bytes: Uint8Array;
}

/** Options for add operations. */
export interface AddResourcesOptions {
  pages?: readonly PageNode[];
  ignoredFolders?: readonly RelPath[];
  title?: string;
  now: string;
  templateBody?: string | null;
}

/** Result of renaming a resource path inside a bundle. */
export interface ResourceRename {
  oldPath: RelPath;
  newPath: RelPath;
}

function findPageNode(nodes: readonly PageNode[], basePath: RelPath): PageNode | null {
  for (const node of nodes) {
    if (node.basePath === basePath) return node;
    const found = findPageNode(node.subpages, basePath);
    if (found) return found;
  }
  return null;
}

/** Report whether an extension is a supported image resource type. */
export function isImageResourcePath(path: string): boolean {
  const lower = path.toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot >= 0 && IMAGE_EXTENSIONS.has(lower.slice(dot));
}

function resourceKind(path: string): 'image' | 'file' {
  return isImageResourcePath(path) ? 'image' : 'file';
}

/** Validate one bundle-local segment (resource filename). */
export function validateResourceName(name: string): void {
  const trimmed = name.trim();
  if (
    trimmed === '' ||
    trimmed !== name ||
    trimmed.startsWith('.') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0')
  ) {
    throw new NotebookError('invalid-path', 'Invalid resource name', name);
  }
}

async function collectFiles(
  storage: StorageAdapter,
  directory: RelPath,
  bundleBase: RelPath,
  skipDirs: ReadonlySet<string>,
  skipFiles: ReadonlySet<string>,
  ignoredFolders: readonly RelPath[],
  output: PageResource[]
): Promise<void> {
  let entries;
  try {
    entries = await storage.listDir(directory);
  } catch {
    return;
  }
  entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.kind === 'symlink' || entry.kind === 'other') continue;
    const fullPath = asRelPath(`${directory}/${entry.name}`);
    if (entry.kind === 'dir') {
      if (skipDirs.has(String(fullPath))) continue;
      if (folderPathIsIgnored(fullPath, ignoredFolders)) continue;
      await collectFiles(
        storage,
        fullPath,
        bundleBase,
        skipDirs,
        skipFiles,
        ignoredFolders,
        output
      );
      continue;
    }
    if (skipFiles.has(String(fullPath))) continue;
    if (folderPathIsIgnored(fullPath, ignoredFolders)) continue;
    const stat = await storage.stat(fullPath);
    if (!stat || stat.kind !== 'file') continue;
    const relativePath = asRelPath(String(fullPath).slice(String(bundleBase).length + 1));
    output.push({
      relativePath,
      filePath: fullPath,
      name: entry.name,
      kind: resourceKind(entry.name),
      size: stat.size
    });
  }
}

/** List only the managed assets owned by one page bundle, ordered deterministically. */
export async function listPageResources(
  storage: StorageAdapter,
  pageBase: RelPath,
  options: {
    pages?: readonly PageNode[];
    ignoredFolders?: readonly RelPath[];
  } = {}
): Promise<PageResource[]> {
  const ignoredFolders = options.ignoredFolders ?? [];
  const pages = options.pages ?? (await scanNotebook(storage, ignoredFolders));
  const node = findPageNode(pages, pageBase);
  const skipDirs = new Set<string>();
  const skipFiles = new Set<string>();
  for (const subpage of node?.subpages ?? []) {
    skipDirs.add(String(subpage.basePath));
    skipFiles.add(`${subpage.basePath}.md`);
  }
  const folder = await storage.stat(pageBase);
  if (!folder || folder.kind !== 'dir') return [];
  const output: PageResource[] = [];
  await collectFiles(storage, pageBase, pageBase, skipDirs, skipFiles, ignoredFolders, output);
  output.sort((left, right) => compareRelPaths(left.relativePath, right.relativePath));
  return output;
}

/** Materialize a pending page with managed front matter before adding an asset. */
export async function ensurePageMaterialized(
  storage: StorageAdapter,
  pageBase: RelPath,
  title: string | undefined,
  now: string,
  templateBody?: string | null
): Promise<boolean> {
  const contentPath = pageContentPath(pageBase);
  const stat = await storage.stat(contentPath);
  if (stat) {
    if (stat.kind !== 'file') {
      throw new NotebookError('blocked', 'Page content path is not a regular file', contentPath);
    }
    return false;
  }
  const fallback = pageDisplayTitle(title?.trim() ?? '', pageBase);
  const note = createNote(fallback, newPageBody(fallback, pageBase, templateBody), now);
  await storage.writeExclusive(contentPath, new TextEncoder().encode(serializeNote(note)), {
    createParents: true
  });
  return true;
}

async function collisionSafeName(
  storage: StorageAdapter,
  pageBase: RelPath,
  name: string
): Promise<RelPath> {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : '';
  for (let index = 1; index < 1_000_000; index += 1) {
    const candidate = asRelPath(index === 1 ? name : `${stem}-${index}${extension}`);
    const full = joinRelPath(pageBase, candidate);
    if ((await storage.stat(full)) === null) return full;
  }
  throw new NotebookError('already-exists', 'No free resource name found', name);
}

/** Add selected files to a page bundle with collision-safe exclusive writes. */
export async function addPageResources(
  storage: StorageAdapter,
  pageBase: RelPath,
  files: readonly IncomingResource[],
  options: AddResourcesOptions
): Promise<PageResource[]> {
  if (files.length === 0) return listPageResources(storage, pageBase, options);
  await ensurePageMaterialized(storage, pageBase, options.title, options.now, options.templateBody);
  for (const file of files) {
    validateResourceName(file.name);
    const target = await collisionSafeName(storage, pageBase, file.name);
    try {
      await storage.writeExclusive(target, file.bytes, { createParents: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        const retry = await collisionSafeName(storage, pageBase, fileName(target));
        await storage.writeExclusive(retry, file.bytes, { createParents: true });
      } else {
        throw error;
      }
    }
  }
  return listPageResources(storage, pageBase, options);
}

/** Validate and rename one resource within its page bundle without overwriting. */
export async function renameResourceFile(
  storage: StorageAdapter,
  filePath: RelPath,
  newName: string
): Promise<ResourceRename> {
  validateResourceName(newName);
  const stat = await storage.stat(filePath);
  if (!stat || stat.kind !== 'file') {
    throw new NotebookError('not-found', 'Resource not found', filePath);
  }
  const parent = parentPath(filePath);
  const newPath = joinRelPath(parent, asRelPath(newName));
  if (newPath === filePath) return { oldPath: filePath, newPath };
  if ((await storage.stat(newPath)) !== null) {
    throw new NotebookError('already-exists', 'A resource with that name already exists', newPath);
  }
  await storage.rename(filePath, newPath);
  return { oldPath: filePath, newPath };
}

/** Read exact bytes for one resource before trash persistence/removal. */
export async function snapshotResourceFile(
  storage: StorageAdapter,
  filePath: RelPath
): Promise<Uint8Array> {
  const stat = await storage.stat(filePath);
  if (!stat || stat.kind !== 'file') {
    throw new NotebookError('not-found', 'Resource not found', filePath);
  }
  return storage.readBytes(filePath);
}

/** Remove one resource file after a successful trash snapshot. */
export async function removeResourceFile(
  storage: StorageAdapter,
  filePath: RelPath
): Promise<void> {
  await storage.remove(filePath);
}
