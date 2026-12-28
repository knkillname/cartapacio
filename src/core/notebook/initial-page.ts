/** Initial-page resolution and page-template loading. */

import type { NotebookConfig } from '../config/toml.js';
import { folderPathIsIgnored, contentPathIsIgnored } from '../config/paths.js';
import { parseNote } from '../document/note.js';
import { asRelPath, pageBaseFromContent, pageContentPath, type RelPath } from '../model/paths.js';
import type { PageNode } from '../model/types.js';
import type { StorageAdapter } from '../ports/storage.js';
import { createNoteWithTemplate } from './manage.js';
import { findPage, initialPageBase, slugifyTitle } from './slug.js';

/** Initial-page action planned for notebook activation. */
export type InitialPageTarget =
  | {
      /** Documented `kind` property value. */
      kind: 'open';
      /** Documented `contentPath` property value. */
      contentPath: RelPath;
      /** Documented `draft` property value. */
      draft: boolean;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'created';
      /** Documented `relativePath` property value. */
      relativePath: RelPath;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'none';
    };

/** Non-disruptive notices accompanying an initial-page plan. */
export type InitialPageNotice =
  | 'configuration-warning'
  | 'configured-page-unavailable'
  | 'template-unavailable'
  | 'create-failed';

/** Result of planning the initial page. */
export interface InitialPagePlan {
  /** Documented `target` property value. */
  target: InitialPageTarget;
  /** Documented `notices` property value. */
  notices: InitialPageNotice[];
}

/** Resolve configured template body; reports unavailable when configured but unreadable/non-note/ignored. */
export async function resolveTemplateBody(
  storage: StorageAdapter,
  templatePath: RelPath | null,
  ignoredFolders: readonly RelPath[] = []
): Promise<{
  /** Documented `body` property value. */
  body: string | null;
  /** Documented `unavailable` property value. */
  unavailable: boolean;
}> {
  if (templatePath === null) return { body: null, unavailable: false };
  if (contentPathIsIgnored(templatePath, ignoredFolders)) return { body: null, unavailable: true };
  const stat = await storage.stat(templatePath);
  if (!stat || stat.kind !== 'file') return { body: null, unavailable: true };
  try {
    const text = await storage.readText(templatePath);
    const note = parseNote(text, '', '1970-01-01T00:00:00Z', '1970-01-01T00:00:00Z');
    return note ? { body: note.body, unavailable: false } : { body: null, unavailable: true };
  } catch {
    return { body: null, unavailable: true };
  }
}

/** Plan and, when necessary, create the initial page for notebook activation. */
export async function planInitialPage(
  storage: StorageAdapter,
  pages: readonly PageNode[],
  notebookName: string,
  config: NotebookConfig,
  now: string,
  diagnosticsCount = 0,
  ignoredFolders: readonly RelPath[] = config.ignoredFolders
): Promise<InitialPagePlan> {
  const notices: InitialPageNotice[] = [];
  if (diagnosticsCount > 0) notices.push('configuration-warning');

  if (config.initialPage) {
    const contentPath = config.initialPage;
    const stat = await storage.stat(contentPath);
    if (stat?.kind === 'file') {
      try {
        const text = await storage.readText(contentPath);
        if (parseNote(text, '', now, now)) {
          return { target: { kind: 'open', contentPath, draft: false }, notices };
        }
      } catch {
        // fall through to unavailable notice
      }
    }
    const base = pageBaseFromContent(contentPath);
    if (base) {
      const page = findPage(pages, base);
      if (page && !page.hasContentFile) {
        return { target: { kind: 'open', contentPath, draft: true }, notices };
      }
    }
    notices.push('configured-page-unavailable');
  }

  const namesake = initialPageBase(pages, notebookName);
  if (namesake) {
    const page = findPage(pages, namesake);
    return {
      target: {
        kind: 'open',
        contentPath: pageContentPath(namesake),
        draft: page ? !page.hasContentFile : false
      },
      notices
    };
  }
  if (notebookName === '') return { target: { kind: 'none' }, notices };

  const exactName = `${notebookName}.md`;
  const slugName = `${slugifyTitle(notebookName)}.md`;
  for (const candidate of [exactName, slugName]) {
    if ((await storage.stat(asRelPath(candidate))) !== null) {
      notices.push('create-failed');
      return { target: { kind: 'none' }, notices };
    }
  }

  let templateBody: string | null = null;
  if (config.pageTemplate) {
    if (
      folderPathIsIgnored(config.pageTemplate, ignoredFolders) ||
      contentPathIsIgnored(config.pageTemplate, ignoredFolders)
    ) {
      notices.push('template-unavailable');
    } else {
      const resolved = await resolveTemplateBody(storage, config.pageTemplate, ignoredFolders);
      if (resolved.unavailable) notices.push('template-unavailable');
      else templateBody = resolved.body;
    }
  }
  try {
    const relativePath = await createNoteWithTemplate(
      storage,
      null,
      notebookName,
      now,
      templateBody
    );
    return { target: { kind: 'created', relativePath }, notices };
  } catch {
    notices.push('create-failed');
    return { target: { kind: 'none' }, notices };
  }
}
