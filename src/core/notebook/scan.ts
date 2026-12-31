/**
 * Cancellable notebook scanning through the platform StorageAdapter.
 *
 * Only non-hidden, non-symlink, marker-valid `.md` files define pages. A
 * sibling folder with descendant pages attaches to its same-named page; a
 * folder with descendant pages and no content file becomes a pending page.
 */

import { inspectNoteHeader } from '../document/note.js';
import type { PageNode } from '../model/types.js';
import { asRelPath, fileStem, pageBaseFromContent, type RelPath } from '../model/paths.js';
import type { StorageAdapter, StoragePath } from '../ports/storage.js';
import { contentPathIsIgnored, folderPathIsIgnored } from '../config/paths.js';
import { comparePageNodes } from './slug.js';

const MAX_HEADER_BYTES = 64 * 1024;

/** Optional metadata cache for repeated scans keyed by path and stat identity. */
export interface ScanMetadataCache {
  /** Documented `get` operation. */
  get(path: RelPath, size: number, mtimeMs: number): boolean | undefined;
  /** Documented `set` operation. */
  set(path: RelPath, size: number, mtimeMs: number, isNote: boolean): void;
}

/** Scan options for cancellation and metadata reuse. */
export interface ScanOptions {
  /** Documented `shouldCancel` property value. */
  shouldCancel?: () => boolean;
  /** Documented `cache` property value. */
  cache?: ScanMetadataCache;
}

/** Scan a notebook root and return its deterministic nested page tree. */
export async function scanNotebook(
  storage: StorageAdapter,
  ignoredFolders: readonly RelPath[] = [],
  options: ScanOptions = {}
): Promise<PageNode[]> {
  const pages: PageNode[] = [];
  await scanDirectory(storage, null, null, ignoredFolders, options, pages);
  return pages;
}

interface DirectoryEntryToScan {
  /** Documented `name` property value. */
  name: string;
  /** Documented `basePath` property value. */
  basePath: RelPath;
}

interface MarkdownEntryToScan {
  /** Documented `stem` property value. */
  stem: string;
  /** Documented `contentPath` property value. */
  contentPath: RelPath;
  /** Documented `isNote` property value. */
  isNote: boolean;
}

/** Documented `scanDirectory`. */
async function scanDirectory(
  storage: StorageAdapter,
  directoryRel: RelPath | null,
  relative: RelPath | null,
  ignoredFolders: readonly RelPath[],
  options: ScanOptions,
  pages: PageNode[]
): Promise<void> {
  if (options.shouldCancel?.()) throw new Error('cancelled');
  const entries = await storage.listDir(directoryRel);
  const directories: DirectoryEntryToScan[] = [];
  const markdownFiles: MarkdownEntryToScan[] = [];

  for (const entry of entries) {
    if (options.shouldCancel?.()) throw new Error('cancelled');
    if (entry.name.startsWith('.') || entry.kind === 'symlink' || entry.kind === 'other') continue;
    const relPath =
      relative === null ? asRelPath(entry.name) : asRelPath(`${relative}/${entry.name}`);
    if (entry.kind === 'dir') {
      if (folderPathIsIgnored(relPath, ignoredFolders)) continue;
      directories.push({ name: entry.name, basePath: relPath });
    } else if (entry.kind === 'file' && entry.name.endsWith('.md')) {
      const base = pageBaseFromContent(relPath);
      if (base && contentPathIsIgnored(asRelPath(`${base}.md`), ignoredFolders)) continue;
      const isNote = await inspectEntry(storage, relPath, options.cache);
      markdownFiles.push({ stem: fileStem(relPath), contentPath: relPath, isNote });
    }
  }

  const byStem = new Map<string, MarkdownEntryToScan>();
  for (const file of markdownFiles) {
    if (!byStem.has(file.stem)) byStem.set(file.stem, file);
  }
  const matched = new Set<string>();
  for (const directory of directories) {
    const subpages: PageNode[] = [];
    await scanDirectory(
      storage,
      directory.basePath,
      directory.basePath,
      ignoredFolders,
      options,
      subpages
    );
    const content = byStem.get(directory.name);
    if (content?.isNote) {
      matched.add(content.stem);
      pages.push({
        name: directory.name,
        basePath: directory.basePath,
        hasContentFile: true,
        subpages
      });
    } else if (subpages.length > 0) {
      pages.push({
        name: directory.name,
        basePath: directory.basePath,
        hasContentFile: false,
        subpages
      });
    }
  }

  for (const file of markdownFiles) {
    if (matched.has(file.stem) || !file.isNote) continue;
    const base = pageBaseFromContent(file.contentPath);
    if (!base) continue;
    pages.push({
      name: file.stem,
      basePath: base,
      hasContentFile: true,
      subpages: []
    });
  }
  pages.sort(comparePageNodes);
}

/** Documented `inspectEntry`. */
async function inspectEntry(
  storage: StorageAdapter,
  path: RelPath,
  cache?: ScanMetadataCache
): Promise<boolean> {
  try {
    const stat = await storage.stat(path);
    if (!stat || stat.kind !== 'file') return false;
    const cached = cache?.get(path, stat.size, stat.mtimeMs);
    if (cached !== undefined) return cached;
    const text = await storage.readText(path, { maxBytes: MAX_HEADER_BYTES });
    const isNote = inspectNoteHeader(text).kind === 'note';
    cache?.set(path, stat.size, stat.mtimeMs, isNote);
    return isNote;
  } catch {
    return false;
  }
}

/** Export StoragePath type for scan consumers. */
export type { StoragePath };
