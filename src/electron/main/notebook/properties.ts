/** Host page properties and tag-save operations with memory-only page information. */

import { getTags, parseNote } from '../../../core/document/note.js';
import { NotebookError, pageDisplayTitle } from '../../../core/notebook/index.js';
import { computePageInformation, updatePageTags } from '../../../core/notebook/page-info.js';
import { asRelPath, pageContentPath, type RelPath } from '../../../core/model/paths.js';
import type {
  NotebookSnapshotDto,
  PagePropertiesDto,
  SavePageTagsResultDto
} from '../../../core/model/app.js';
import type { ActiveWorkspace } from './service.js';
import { RouterError } from '../ipc/router.js';

/** Read properties and derived Page Information for one page without writing. */
export async function getPropertiesOperation(
  ws: ActiveWorkspace,
  basePath: string,
  options: { githubMarkdown?: boolean } = {}
): Promise<PagePropertiesDto> {
  let base: RelPath;
  try {
    base = asRelPath(basePath);
  } catch {
    throw new RouterError('invalid-path', 'Invalid page path');
  }
  const contentPath = pageContentPath(base);
  const stat = await ws.storage.stat(contentPath);
  let note = null;
  if (stat) {
    if (stat.kind !== 'file') {
      throw new RouterError('not-a-note', 'Page is not a regular file', contentPath);
    }
    const text = await ws.storage.readText(contentPath);
    note = parseNote(text, '', '1970-01-01T00:00:00Z', '1970-01-01T00:00:00Z');
    if (!note) {
      throw new RouterError('not-a-note', 'Page is not a valid Cartapacio note', contentPath);
    }
  } else {
    const folder = await ws.storage.stat(base);
    if (!folder || folder.kind !== 'dir') {
      throw new RouterError('not-found', 'Page not found', base);
    }
  }
  const tags = note ? getTags(note.metadata) : [];
  await ws.workspaceIndex.update(ws.storage, ws.pages, ws.ignoredFolders, {
    ...(options.githubMarkdown !== undefined ? { githubMarkdown: options.githubMarkdown } : {})
  });
  const information = await computePageInformation(ws.storage, ws.pages, base, {
    ignoredFolders: ws.ignoredFolders,
    titles: ws.titles,
    workspaceIndex: ws.workspaceIndex,
    ...(options.githubMarkdown !== undefined ? { githubMarkdown: options.githubMarkdown } : {})
  });
  const displayTitle = ws.titles.get(String(base)) ?? pageDisplayTitle(base);
  const created = note && typeof note.metadata.created === 'string' ? note.metadata.created : null;
  const updated = note && typeof note.metadata.updated === 'string' ? note.metadata.updated : null;
  return {
    basePath: base,
    contentPath,
    displayTitle,
    tags: tags ?? [],
    tagsEditable: tags !== null,
    created,
    updated,
    pending: note === null,
    pageInformation: information
  };
}

/** Persist edited tags preserving body/metadata or materializing a pending page. */
export async function savePageTagsOperation(
  ws: ActiveWorkspace,
  basePath: string,
  tags: readonly string[],
  now: string,
  hooks: {
    suppress: (...paths: string[]) => void;
    refresh: () => Promise<void>;
    snapshot: () => NotebookSnapshotDto;
    githubMarkdown?: boolean;
  }
): Promise<SavePageTagsResultDto> {
  let base: RelPath;
  try {
    base = asRelPath(basePath);
  } catch {
    throw new RouterError('invalid-path', 'Invalid page path');
  }
  const fallbackTitle = ws.titles.get(String(base)) ?? pageDisplayTitle(base);
  hooks.suppress(String(base), String(pageContentPath(base)));
  try {
    await updatePageTags(ws.storage, base, fallbackTitle, tags, now);
  } catch (error) {
    if (error instanceof NotebookError) {
      if (error.code === 'not-found') {
        throw new RouterError('not-found', error.message, error.path);
      }
      if (error.code === 'blocked') {
        throw new RouterError('not-a-note', error.message, error.path);
      }
    }
    throw error;
  }
  await hooks.refresh();
  return {
    properties: await getPropertiesOperation(
      ws,
      basePath,
      hooks.githubMarkdown !== undefined ? { githubMarkdown: hooks.githubMarkdown } : {}
    ),
    snapshot: hooks.snapshot()
  };
}
