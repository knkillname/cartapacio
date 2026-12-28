/**
 * Page, folder, and note mutation operations through the StorageAdapter port.
 */

import { createNote, parseNote, serializeNote } from '../document/note.js';
import {
  asRelPath,
  fileName,
  joinRelPath,
  pageBaseFromContent,
  pageContentPath,
  parentPath,
  type RelPath
} from '../model/paths.js';
import type { StorageAdapter } from '../ports/storage.js';
import { newPageBody } from './journal.js';
import { comparePageNodes, pageDisplayTitle, slugifyTitle, splitNameSegments } from './slug.js';
import { NotebookError, type DeletedFile, type DeletedPage, type PageChange } from './types.js';

/** Documented `exists`. */
async function exists(storage: StorageAdapter, path: RelPath): Promise<boolean> {
  return (await storage.stat(path)) !== null;
}

/** Documented `validateParentPage`. */
async function validateParentPage(
  storage: StorageAdapter,
  parentBase: RelPath | null
): Promise<void> {
  if (parentBase === null) return;
  const folder = await storage.stat(parentBase);
  if (folder?.kind === 'dir') return;
  const content = pageContentPath(parentBase);
  const stat = await storage.stat(content);
  if (stat?.kind === 'file') {
    const text = await storage.readText(content, { maxBytes: 64 * 1024 });
    if (parseNote(text, '', '1970-01-01T00:00:00Z', '1970-01-01T00:00:00Z')) return;
  }
  throw new NotebookError('not-found', 'Parent page was not found', parentBase);
}

/** Write a new note at a content path with managed front matter and automatic heading. */
export async function createNoteAtPathWithTemplate(
  storage: StorageAdapter,
  contentPath: RelPath,
  title: string,
  now: string,
  templateBody?: string | null
): Promise<RelPath> {
  const base = pageBaseFromContent(contentPath);
  if (!base) throw new NotebookError('invalid-path', 'Note path must end in .md', contentPath);
  if (await exists(storage, contentPath)) {
    throw new NotebookError('already-exists', 'A page already exists there', contentPath);
  }
  if (await exists(storage, base)) {
    throw new NotebookError('already-exists', 'A page folder already exists there', base);
  }
  const displayTitle = pageDisplayTitle(title, base);
  const body = newPageBody(displayTitle, base, templateBody);
  const note = createNote(title, body, now);
  await storage.writeExclusive(contentPath, new TextEncoder().encode(serializeNote(note)), {
    createParents: true
  });
  return contentPath;
}

/** Create a named page, slugging `/` and `\` segments into nested page bases. */
export async function createNoteWithTemplate(
  storage: StorageAdapter,
  parentBase: RelPath | null,
  title: string,
  now: string,
  templateBody?: string | null
): Promise<RelPath> {
  if (title.trim() === '') throw new NotebookError('empty-title', 'Title cannot be empty');
  const segments = splitNameSegments(title);
  if (segments.length === 0) throw new NotebookError('empty-title', 'Title cannot be empty');
  await validateParentPage(storage, parentBase);
  const leaf = segments[segments.length - 1]!;
  let base: RelPath | null = parentBase;
  for (const folder of segments.slice(0, -1)) {
    base = joinRelPath(base, asRelPath(slugifyTitle(folder)));
  }
  base = joinRelPath(base, asRelPath(slugifyTitle(leaf)));
  return createNoteAtPathWithTemplate(storage, pageContentPath(base), leaf, now, templateBody);
}

/** Allocate the next untitled page base in a parent folder. */
export async function nextUnnamedBaseIn(
  storage: StorageAdapter,
  parentBase: RelPath | null,
  currentBase?: RelPath | null
): Promise<RelPath> {
  let candidate: RelPath | null = null;
  for (let number = 1; number < 1_000_000; number += 1) {
    const base = joinRelPath(parentBase, asRelPath(`unnamed-page-${number}`));
    if (currentBase === base) return base;
    if (!(await exists(storage, pageContentPath(base))) && !(await exists(storage, base))) {
      candidate = base;
      break;
    }
  }
  if (!candidate) throw new NotebookError('io', 'No free unnamed page name found');
  return candidate;
}

/** Create and open-capable next untitled page in a parent folder. */
export async function createUntitledNoteWithTemplate(
  storage: StorageAdapter,
  parentBase: RelPath | null,
  now: string,
  templateBody?: string | null
): Promise<RelPath> {
  await validateParentPage(storage, parentBase);
  const base = await nextUnnamedBaseIn(storage, parentBase, null);
  const contentPath = pageContentPath(base);
  const displayTitle = pageDisplayTitle('', base);
  const note = createNote('', newPageBody(displayTitle, base, templateBody), now);
  await storage.writeExclusive(contentPath, new TextEncoder().encode(serializeNote(note)), {
    createParents: true
  });
  return contentPath;
}

/** Create a slugged folder-backed page directory (implicit page). */
export async function createFolder(
  storage: StorageAdapter,
  parentBase: RelPath | null,
  name: string
): Promise<RelPath> {
  const segments = splitNameSegments(name);
  if (segments.length === 0) throw new NotebookError('empty-name', 'Name cannot be empty');
  await validateParentPage(storage, parentBase);
  let base: RelPath | null = parentBase;
  for (const segment of segments) base = joinRelPath(base, asRelPath(slugifyTitle(segment)));
  const target = base!;
  if ((await exists(storage, target)) || (await exists(storage, pageContentPath(target)))) {
    throw new NotebookError('already-exists', 'A page already exists there', target);
  }
  await storage.mkdir(target, { recursive: true });
  return target;
}

/** Rename a page in place, updating its filename/folder and YAML title without changing its body heading. */
export async function renamePage(
  storage: StorageAdapter,
  base: RelPath,
  newTitle: string,
  now: string
): Promise<PageChange> {
  const contentPath = pageContentPath(base);
  const contentStat = await storage.stat(contentPath);
  const folderStat = await storage.stat(base);
  const hasContent = contentStat?.kind === 'file';
  const hasFolder = folderStat?.kind === 'dir';
  if (!hasContent && !hasFolder) throw new NotebookError('not-found', 'Page not found', base);
  const parent = parentPath(base);
  const newBase =
    newTitle.trim() === ''
      ? await nextUnnamedBaseIn(storage, parent, base)
      : joinRelPath(parent, asRelPath(slugifyTitle(newTitle)));
  const title = newTitle.trim() === '' ? '' : newTitle;
  const newContentPath = pageContentPath(newBase);

  if (newBase === base) {
    if (hasContent) {
      const baseline = await storage.baseline(contentPath);
      const text = await storage.readText(contentPath);
      const note = parseNote(text, '', now, now);
      if (!note) throw new NotebookError('blocked', 'Page is not a Cartapacio note', contentPath);
      note.title = title;
      note.updated = now;
      await storage.writeAtomic(contentPath, new TextEncoder().encode(serializeNote(note)), {
        expected: baseline,
        preserveMode: true
      });
    }
    return { oldBase: base, newBase };
  }

  if ((await exists(storage, newContentPath)) || (await exists(storage, newBase))) {
    throw new NotebookError('already-exists', 'A page with that name already exists', newBase);
  }

  let serialized: Uint8Array | null = null;
  if (hasContent) {
    const text = await storage.readText(contentPath);
    const note = parseNote(text, '', now, now);
    if (!note) throw new NotebookError('blocked', 'Page is not a Cartapacio note', contentPath);
    note.title = title;
    note.updated = now;
    serialized = new TextEncoder().encode(serializeNote(note));
  }

  let folderMoved = false;
  try {
    if (hasFolder) {
      await ensureParent(storage, newBase);
      await storage.rename(base, newBase);
      folderMoved = true;
    }
    if (hasContent && serialized) {
      await ensureParent(storage, newContentPath);
      await storage.rename(contentPath, newContentPath);
      const baseline = await storage.baseline(newContentPath);
      try {
        await storage.writeAtomic(newContentPath, serialized, {
          expected: baseline,
          preserveMode: true
        });
      } catch (error) {
        await storage.rename(newContentPath, contentPath).catch(() => undefined);
        throw error;
      }
    }
  } catch (error) {
    if (folderMoved) await storage.rename(newBase, base).catch(() => undefined);
    throw error;
  }
  return { oldBase: base, newBase };
}

/** Documented `ensureParent`. */
async function ensureParent(storage: StorageAdapter, path: RelPath): Promise<void> {
  const parent = parentPath(path);
  if (parent) await storage.mkdir(parent, { recursive: true });
}

/** Move a page subtree to another page's subpage folder or the notebook root. */
export async function movePage(
  storage: StorageAdapter,
  base: RelPath,
  newParentBase: RelPath | null
): Promise<PageChange> {
  const parent = parentPath(base);
  if (parent === newParentBase)
    throw new NotebookError('same-location', 'Page is already in that folder');
  if (newParentBase !== null && (newParentBase === base || newParentBase.startsWith(`${base}/`))) {
    throw new NotebookError(
      'move-into-descendant',
      'Cannot move a page into itself or its subpages'
    );
  }
  const contentPath = pageContentPath(base);
  const contentStat = await storage.stat(contentPath);
  const folderStat = await storage.stat(base);
  const hasContent = contentStat?.kind === 'file';
  const hasFolder = folderStat?.kind === 'dir';
  if (!hasContent && !hasFolder) throw new NotebookError('not-found', 'Page not found', base);
  if (newParentBase !== null) await validateParentPage(storage, newParentBase);
  const newBase = joinRelPath(newParentBase, asRelPath(fileName(base)));
  const newContentPath = pageContentPath(newBase);
  if ((await exists(storage, newBase)) || (await exists(storage, newContentPath))) {
    throw new NotebookError('already-exists', 'A page with that name already exists', newBase);
  }
  let folderMoved = false;
  try {
    if (hasFolder) {
      await ensureParent(storage, newBase);
      await storage.rename(base, newBase);
      folderMoved = true;
    }
    if (hasContent) {
      await ensureParent(storage, newContentPath);
      await storage.rename(contentPath, newContentPath);
    }
  } catch (error) {
    if (folderMoved) await storage.rename(newBase, base).catch(() => undefined);
    throw error;
  }
  return { oldBase: base, newBase };
}

/** Capture an exact snapshot of a page content file and complete bundle tree. */
export async function snapshotPage(storage: StorageAdapter, base: RelPath): Promise<DeletedPage> {
  const contentPath = pageContentPath(base);
  const contentStat = await storage.stat(contentPath);
  const folderStat = await storage.stat(base);
  const hasContent = contentStat?.kind === 'file';
  const hasFolder = folderStat?.kind === 'dir';
  if (!hasContent && !hasFolder) throw new NotebookError('not-found', 'Page not found', base);
  const directories: RelPath[] = [];
  const files: DeletedFile[] = [];
  if (hasFolder) await snapshotTree(storage, base, directories, files);
  const contentBytes = hasContent ? await storage.readBytes(contentPath) : null;
  return { basePath: base, contentBytes, directories, files };
}

/** Remove a page content file and complete bundle tree after snapshotting. */
export async function removePageFiles(
  storage: StorageAdapter,
  snapshot: DeletedPage
): Promise<void> {
  const contentPath = pageContentPath(snapshot.basePath);
  if (snapshot.directories.length > 0) await storage.removeTree(snapshot.basePath);
  if (snapshot.contentBytes) await storage.remove(contentPath);
}

/** Snapshot and remove a page content file and complete bundle tree. */
export async function deletePage(storage: StorageAdapter, base: RelPath): Promise<DeletedPage> {
  const snapshot = await snapshotPage(storage, base);
  await removePageFiles(storage, snapshot);
  return snapshot;
}

/** Documented `snapshotTree`. */
async function snapshotTree(
  storage: StorageAdapter,
  directory: RelPath,
  directories: RelPath[],
  files: DeletedFile[]
): Promise<void> {
  directories.push(directory);
  const entries = await storage.listDir(directory);
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const child = asRelPath(`${directory}/${entry.name}`);
    if (entry.kind === 'dir') await snapshotTree(storage, child, directories, files);
    else if (entry.kind === 'file')
      files.push({ relativePath: child, bytes: await storage.readBytes(child) });
    else throw new NotebookError('unsupported-entry', 'Unsupported entry in page folder', child);
  }
}

/** Restore an exact deleted page snapshot, rejecting any collision before writing. */
export async function restoreDeletedPage(
  storage: StorageAdapter,
  snapshot: DeletedPage
): Promise<void> {
  const contentPath = pageContentPath(snapshot.basePath);
  const targets = [
    ...(snapshot.contentBytes ? [contentPath] : []),
    ...snapshot.directories,
    ...snapshot.files.map((file) => file.relativePath)
  ];
  for (const target of targets) {
    if (await exists(storage, target)) {
      throw new NotebookError('already-exists', 'Restore target already exists', target);
    }
  }
  for (const directory of snapshot.directories) await storage.mkdir(directory, { recursive: true });
  if (snapshot.contentBytes) {
    await storage.writeExclusive(contentPath, snapshot.contentBytes, { createParents: true });
  }
  for (const file of snapshot.files) {
    await storage.writeExclusive(file.relativePath, file.bytes, { createParents: true });
  }
}

/** Materialize a pending or missing-link draft without adding an automatic heading. */
export async function materializeDraftNote(
  storage: StorageAdapter,
  contentPath: RelPath,
  title: string,
  body: string,
  now: string
): Promise<void> {
  if (await exists(storage, contentPath)) {
    throw new NotebookError('already-exists', 'Page already exists', contentPath);
  }
  const note = createNote(title, body, now);
  await storage.writeExclusive(contentPath, new TextEncoder().encode(serializeNote(note)), {
    createParents: true
  });
}

/** Re-export combined comparator for callers assembling dynamic page lists. */
export { comparePageNodes };
