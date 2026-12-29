/**
 * In-memory page properties information: backlinks, outgoing links, tag-related
 * pages, and read-only page facts. Never writes notebook files.
 */

import { classifyLink } from '../links/classify.js';
import {
  collectHeadings,
  extractLinks,
  parseMarkdown,
  type MarkdownFeatures
} from '../document/markdown.js';
import {
  createNote,
  getTags,
  parseNote,
  serializeNote,
  setTags,
  type Note
} from '../document/note.js';
import { asRelPath, pageBaseFromContent, pageContentPath, type RelPath } from '../model/paths.js';
import type { PageNode } from '../model/types.js';
import type { StorageAdapter } from '../ports/storage.js';
import { pageDisplayTitle } from './slug.js';
import { notePaths } from './slug.js';
import { NotebookError } from './types.js';

/** Navigable page reference in page information sections. */
export interface PageLinkInfo {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentPath` property value. */
  contentPath: RelPath;
  /** Documented `title` property value. */
  title: string;
}

/** Read-only facts about the target page. */
export interface PageFactsInfo {
  /** Documented `title` property value. */
  title: string;
  /** Documented `path` property value. */
  path: string;
  /** Documented `tags` property value. */
  tags: string[];
  /** Documented `tagsSupported` property value. */
  tagsSupported: boolean;
  /** Documented `created` property value. */
  created: string | null;
  /** Documented `updated` property value. */
  updated: string | null;
  /** Documented `headingCount` property value. */
  headingCount: number;
  /** Documented `wordCount` property value. */
  wordCount: number;
}

/** Derived page information for one target page. */
export interface PageInformationResult {
  /** Documented `backlinks` property value. */
  backlinks: PageLinkInfo[];
  /** Documented `seeAlso` property value. */
  seeAlso: PageLinkInfo[];
  /** Documented `related` property value. */
  related: PageLinkInfo[];
  /** Documented `facts` property value. */
  facts: PageFactsInfo;
}

/** Options for page information computation. */
export interface PageInformationOptions {
  /** Documented `ignoredFolders` property value. */
  ignoredFolders?: readonly RelPath[];
  /** Documented `titles` property value. */
  titles?: ReadonlyMap<string, string>;
  /** Documented `githubMarkdown` property value. */
  githubMarkdown?: boolean;
}

/** Documented `LoadedPage` contract. */
interface LoadedPage {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentPath` property value. */
  contentPath: RelPath;
  /** Documented `title` property value. */
  title: string;
  /** Documented `note` property value. */
  note: Note;
}

/** Documented `compareLinks`. */
function compareLinks(left: PageLinkInfo, right: PageLinkInfo): number {
  const leftTitle = left.title.toLowerCase();
  const rightTitle = right.title.toLowerCase();
  if (leftTitle !== rightTitle) return leftTitle < rightTitle ? -1 : 1;
  return left.basePath < right.basePath ? -1 : left.basePath > right.basePath ? 1 : 0;
}

/** Documented `collectPageBases`. */
function collectPageBases(
  nodes: readonly PageNode[],
  output: Map<string, PageNode> = new Map()
): Map<string, PageNode> {
  for (const node of nodes) {
    output.set(String(node.basePath), node);
    collectPageBases(node.subpages, output);
  }
  return output;
}

/** Documented `readNote`. */
async function readNote(storage: StorageAdapter, contentPath: RelPath): Promise<Note | null> {
  try {
    const stat = await storage.stat(contentPath);
    if (!stat || stat.kind !== 'file') return null;
    const text = await storage.readText(contentPath);
    return parseNote(text, '', '1970-01-01T00:00:00Z', '1970-01-01T00:00:00Z');
  } catch {
    return null;
  }
}

/** Compute derived page information from current notebook pages without writing. */
export async function computePageInformation(
  storage: StorageAdapter,
  pages: readonly PageNode[],
  targetBasePath: RelPath,
  options: PageInformationOptions = {}
): Promise<PageInformationResult> {
  const ignoredFolders = options.ignoredFolders ?? [];
  const titles = options.titles ?? new Map<string, string>();
  const pageByBase = collectPageBases(pages);
  const targetContentPath = pageContentPath(targetBasePath);
  const targetNote = await readNote(storage, targetContentPath);
  const targetTitle =
    titles.get(String(targetBasePath)) ?? pageDisplayTitle(targetNote?.title ?? '', targetBasePath);

  const otherPages: LoadedPage[] = [];
  for (const relative of notePaths(pages)) {
    if (relative === targetContentPath) continue;
    const base = pageBaseFromContent(relative);
    if (!base) continue;
    const note = await readNote(storage, relative);
    if (!note) continue;
    const title = titles.get(String(base)) ?? pageDisplayTitle(note.title, base);
    otherPages.push({ basePath: base, contentPath: relative, title, note });
  }

  const linkFor = (contentPath: RelPath): PageLinkInfo | null => {
    const base = pageBaseFromContent(contentPath);
    if (!base || !pageByBase.has(String(base))) return null;
    const loaded = otherPages.find((page) => page.contentPath === contentPath);
    if (loaded) return { basePath: base, contentPath, title: loaded.title };
    if (contentPath === targetContentPath) {
      return { basePath: targetBasePath, contentPath: targetContentPath, title: targetTitle };
    }
    return {
      basePath: base,
      contentPath,
      title: titles.get(String(base)) ?? pageDisplayTitle('', base)
    };
  };

  const parseFeatures = () => {
    const features: MarkdownFeatures = { tables: true, math: true };
    if (options.githubMarkdown !== undefined) features.githubMarkdown = options.githubMarkdown;
    return features;
  };

  const internalTargets = async (sourcePath: RelPath, body: string): Promise<RelPath[]> => {
    const root = parseMarkdown(body, parseFeatures());
    const destinations = extractLinks(root)
      .filter((entry) => entry.kind === 'link')
      .map((entry) => entry.destination);
    const targets: RelPath[] = [];
    for (const destination of destinations) {
      const resolution = await classifyLink(storage, sourcePath, destination, ignoredFolders);
      if (resolution.action.kind === 'open-page') {
        targets.push(resolution.action.relativePath);
      } else if (resolution.action.kind === 'open-pending-page') {
        targets.push(resolution.action.contentPath);
      }
    }
    return targets;
  };

  const backlinks: PageLinkInfo[] = [];
  for (const page of otherPages) {
    const targets = await internalTargets(page.contentPath, page.note.body);
    if (targets.includes(targetContentPath) && pageByBase.has(String(targetBasePath))) {
      backlinks.push({
        basePath: page.basePath,
        contentPath: page.contentPath,
        title: page.title
      });
    }
  }
  backlinks.sort(compareLinks);

  const seeAlso: PageLinkInfo[] = [];
  if (targetNote) {
    const seen = new Set<string>();
    for (const target of await internalTargets(targetContentPath, targetNote.body)) {
      if (target === targetContentPath || seen.has(String(target))) continue;
      seen.add(String(target));
      const link = linkFor(target);
      if (link) seeAlso.push(link);
    }
  }

  const related: PageLinkInfo[] = [];
  const targetTagList = targetNote ? getTags(targetNote.metadata) : [];
  if (targetTagList && targetTagList.length > 0) {
    const tagSet = new Set(targetTagList);
    const scored: {
      /** Documented `link` property value. */
      link: PageLinkInfo;
      /** Documented `shared` property value. */
      shared: number;
    }[] = [];
    for (const page of otherPages) {
      const tags = getTags(page.note.metadata);
      if (tags === null) continue;
      const shared = new Set(tags.filter((tag) => tagSet.has(tag))).size;
      if (shared === 0) continue;
      scored.push({
        link: {
          basePath: page.basePath,
          contentPath: page.contentPath,
          title: page.title
        },
        shared
      });
    }
    scored.sort((left, right) => {
      if (right.shared !== left.shared) return right.shared - left.shared;
      return compareLinks(left.link, right.link);
    });
    related.push(...scored.map((item) => item.link));
  }

  const metadataCreated =
    targetNote && typeof targetNote.metadata.created === 'string'
      ? targetNote.metadata.created
      : null;
  const metadataUpdated =
    targetNote && typeof targetNote.metadata.updated === 'string'
      ? targetNote.metadata.updated
      : null;
  const headingCount = targetNote
    ? collectHeadings(parseMarkdown(targetNote.body, parseFeatures())).length
    : 0;
  const wordCount = targetNote
    ? targetNote.body.split(/\s+/u).filter((word) => word !== '').length
    : 0;

  return {
    backlinks,
    seeAlso,
    related,
    facts: {
      title: targetTitle,
      path: String(targetContentPath),
      tags: targetTagList ?? [],
      tagsSupported: targetTagList !== null,
      created: metadataCreated,
      updated: metadataUpdated,
      headingCount,
      wordCount
    }
  };
}

/** Normalize tags entered by a user: trimmed, non-empty, unique preserving order. */
export function normalizeTagList(tags: readonly string[]): string[] {
  const result: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim();
    if (tag === '' || result.includes(tag)) continue;
    result.push(tag);
  }
  return result;
}

/** Result of saving page tags (and optionally materializing a pending page). */
export interface SaveTagsResult {
  /** Documented `created` property value. */
  created: boolean;
  /** Documented `createdTimestamp` property value. */
  createdTimestamp: string | null;
  /** Documented `updatedTimestamp` property value. */
  updatedTimestamp: string;
  /** Documented `tags` property value. */
  tags: string[];
}

/** Persist edited tags while preserving body/unknown metadata and refusing bad shapes. */
export async function updatePageTags(
  storage: StorageAdapter,
  pageBase: RelPath,
  fallbackTitle: string,
  tags: readonly string[],
  now: string
): Promise<SaveTagsResult> {
  const clean = normalizeTagList(tags);
  const contentPath = pageContentPath(pageBase);
  const stat = await storage.stat(contentPath);
  if (stat) {
    if (stat.kind !== 'file') {
      throw new NotebookError('blocked', 'Page content path is not a regular file', contentPath);
    }
    const text = await storage.readText(contentPath);
    const note = parseNote(text, '', now, now);
    if (!note) {
      throw new NotebookError('blocked', 'Page is not a Cartapacio note', contentPath);
    }
    if (getTags(note.metadata) === null) {
      throw new NotebookError('blocked', 'Tags metadata is not a list', contentPath);
    }
    setTags(note, clean);
    note.updated = now;
    const baseline = await storage.baseline(contentPath);
    await storage.writeAtomic(contentPath, new TextEncoder().encode(serializeNote(note)), {
      expected: baseline,
      preserveMode: true
    });
    return {
      created: false,
      createdTimestamp: typeof note.metadata.created === 'string' ? note.metadata.created : null,
      updatedTimestamp: note.updated,
      tags: clean
    };
  }
  if (clean.length === 0) {
    return { created: false, createdTimestamp: null, updatedTimestamp: now, tags: clean };
  }
  const title = fallbackTitle.trim() !== '' ? fallbackTitle.trim() : pageDisplayTitle('', pageBase);
  const note = createNote(title, '', now);
  note.metadata.tags = clean;
  await storage.writeExclusive(contentPath, new TextEncoder().encode(serializeNote(note)), {
    createParents: true
  });
  return {
    created: true,
    createdTimestamp: note.created,
    updatedTimestamp: note.updated,
    tags: clean
  };
}

export { asRelPath };
