/**
 * Disposable per-workspace link graph and tag index built from parsed notes and
 * updated incrementally by file stat identity. Never writes notebook storage.
 */

import { extractLinks, parseMarkdown, type MarkdownFeatures } from '../document/markdown.js';
import { scanTaskEntries, type TaskEntry } from '../document/lexical-list.js';
import { getTags, parseNote } from '../document/note.js';
import {
  extractProductivityPageSummary,
  type ProductivityPageSummary
} from '../productivity/summary.js';
import { LinkClassificationCache, resolveRelativeTarget, schemeOf } from '../links/classify.js';
import {
  asRelPath,
  compareRelPaths,
  pageBaseFromContent,
  pageContentPath,
  remapPath,
  type RelPath
} from '../model/paths.js';
import type { PageNode } from '../model/types.js';
import type { StorageAdapter } from '../ports/storage.js';

/** Outgoing targets retained for one source page. */
export interface LinkGraphEdgeSet {
  /** Classified internal page links in first-appearance order. */
  pageLinks: readonly RelPath[];
  /** Lexically resolved safe destinations (links and images) for rewrites. */
  rewriteTargets: readonly RelPath[];
}

/** Runtime options for one WorkspaceIndex update generation. */
export interface WorkspaceIndexUpdateOptions {
  /** Whether GFM GitHub Markdown extensions apply while extracting links. */
  githubMarkdown?: boolean;
  /** Optional cancellation hook between page reads. */
  shouldCancel?: () => boolean;
}

/** Result of scanning one page file for graph edges. */
interface ExtractedPageLinks extends LinkGraphEdgeSet {
  /** Source tags when metadata has a valid sequence of strings; null otherwise. */
  tags: string[] | null;
  /** Lexically extracted task entries for this page. */
  tasks: readonly TaskEntry[];
  /** Compact productivity project/task summary for overview queries. */
  productivity: ProductivityPageSummary;
}

/** Cached metadata and adjacency needed to reuse an unchanged source page. */
interface SourceEntry extends ExtractedPageLinks {
  /** Source page base path. */
  basePath: RelPath;
  /** Source page content path. */
  contentPath: RelPath;
  /** File size used for stat reuse. */
  size: number;
  /** File mtime used for stat reuse. */
  mtimeMs: number;
}

/** Remap one resolved target path when a page subtree moves. */
function remapTargetPath(target: RelPath, oldBase: RelPath, newBase: RelPath): RelPath {
  if (target === pageContentPath(oldBase)) return pageContentPath(newBase);
  if (target.startsWith(`${oldBase}/`)) {
    return asRelPath(`${newBase}${target.slice(oldBase.length)}`);
  }
  return target;
}

/** Cheap prefilter so large plain bodies are never parsed as Markdown. */
function mayContainLinks(body: string): boolean {
  if (body.includes('](') || body.includes('][')) return true;
  if (!body.includes(']:')) return false;
  return /^\s{0,3}\[[^\]]+\]:/mu.test(body);
}

/** Resolve a destination lexically without touching storage. */
function lexicalTarget(sourceRel: RelPath, destination: string): RelPath | null {
  if (schemeOf(destination) !== null) return null;
  try {
    const relative = resolveRelativeTarget(sourceRel, destination);
    return relative.ok ? relative.path : null;
  } catch {
    return null;
  }
}

/** Extract classified page links, rewrite targets, and tags from one note. */
async function extractPageLinks(
  contentPath: RelPath,
  body: string,
  metadata: Record<string, unknown>,
  tags: string[] | null,
  features: MarkdownFeatures,
  classifier: LinkClassificationCache
): Promise<ExtractedPageLinks> {
  const tasks = scanTaskEntries(body);
  const productivity = extractProductivityPageSummary(contentPath, body, metadata);
  if (!mayContainLinks(body)) {
    return { pageLinks: [], rewriteTargets: [], tags, tasks, productivity };
  }
  const entries = extractLinks(parseMarkdown(body, features));
  const pageLinks: RelPath[] = [];
  const rewriteTargets: RelPath[] = [];
  const seenPages = new Set<string>();
  const seenTargets = new Set<string>();
  for (const entry of entries) {
    const lexical = lexicalTarget(contentPath, entry.destination);
    if (lexical && !seenTargets.has(String(lexical))) {
      seenTargets.add(String(lexical));
      rewriteTargets.push(lexical);
    }
    if (entry.kind !== 'link') continue;
    let pageTarget: RelPath | null = null;
    if (lexical) {
      const resolution = await classifier.classify(contentPath, entry.destination);
      if (resolution.action.kind === 'open-page') {
        pageTarget = resolution.action.relativePath;
      } else if (resolution.action.kind === 'open-pending-page') {
        pageTarget = resolution.action.contentPath;
      }
    }
    if (pageTarget && !seenPages.has(String(pageTarget))) {
      seenPages.add(String(pageTarget));
      pageLinks.push(pageTarget);
    }
  }
  return { pageLinks, rewriteTargets, tags, tasks, productivity };
}

/** Collect content-backed pages from the scanned page tree. */
function collectContentPages(
  pages: readonly PageNode[],
  output: { basePath: RelPath; contentPath: RelPath }[] = []
): { basePath: RelPath; contentPath: RelPath }[] {
  for (const page of pages) {
    if (page.hasContentFile) {
      output.push({ basePath: page.basePath, contentPath: pageContentPath(page.basePath) });
    }
    collectContentPages(page.subpages, output);
  }
  return output;
}

/** Reverse backlink adjacency and outgoing targets for page links. */
export class LinkGraph {
  private outgoing = new Map<string, LinkGraphEdgeSet>();
  private backlinks = new Map<string, Set<string>>();

  /** Replace one source page's outgoing targets and reverse backlinks. */
  replacePage(
    basePath: RelPath,
    pageLinks: readonly RelPath[],
    rewriteTargets: readonly RelPath[]
  ): void {
    this.removePage(basePath);
    const key = String(basePath);
    this.outgoing.set(key, { pageLinks: [...pageLinks], rewriteTargets: [...rewriteTargets] });
    for (const target of pageLinks) {
      const targetKey = String(target);
      let sources = this.backlinks.get(targetKey);
      if (!sources) {
        sources = new Set();
        this.backlinks.set(targetKey, sources);
      }
      sources.add(key);
    }
  }

  /** Remove all outgoing and backlink entries for one source page. */
  removePage(basePath: RelPath): void {
    const key = String(basePath);
    const edges = this.outgoing.get(key);
    if (!edges) return;
    for (const target of edges.pageLinks) {
      const targetKey = String(target);
      const sources = this.backlinks.get(targetKey);
      if (!sources) continue;
      sources.delete(key);
      if (sources.size === 0) this.backlinks.delete(targetKey);
    }
    this.outgoing.delete(key);
  }

  /** Return source base paths linking to one target content path. */
  sourcesForTarget(targetContentPath: RelPath): RelPath[] {
    return [...(this.backlinks.get(String(targetContentPath)) ?? [])].map((base) =>
      asRelPath(base)
    );
  }

  /** Return classified outgoing page links for one source base path. */
  outgoingPageLinks(basePath: RelPath): readonly RelPath[] {
    return this.outgoing.get(String(basePath))?.pageLinks ?? [];
  }

  /** Return lexical rewrite targets for one source base path. */
  outgoingRewriteTargets(basePath: RelPath): readonly RelPath[] {
    return this.outgoing.get(String(basePath))?.rewriteTargets ?? [];
  }

  /** Remap source and target keys under one moved page subtree. */
  remap(oldBase: RelPath, newBase: RelPath): void {
    const next = new Map<string, LinkGraphEdgeSet>();
    for (const [key, edges] of this.outgoing) {
      const base = asRelPath(key);
      const mappedBase = remapPath(base, oldBase, newBase) ?? base;
      next.set(String(mappedBase), {
        pageLinks: edges.pageLinks.map((target) => remapTargetPath(target, oldBase, newBase)),
        rewriteTargets: edges.rewriteTargets.map((target) =>
          remapTargetPath(target, oldBase, newBase)
        )
      });
    }
    this.outgoing = next;
    this.rebuildBacklinks();
  }

  /** Remove every indexed page edge. */
  clear(): void {
    this.outgoing.clear();
    this.backlinks.clear();
  }

  private rebuildBacklinks(): void {
    this.backlinks.clear();
    for (const [key, edges] of this.outgoing) {
      for (const target of edges.pageLinks) {
        const targetKey = String(target);
        let sources = this.backlinks.get(targetKey);
        if (!sources) {
          sources = new Set();
          this.backlinks.set(targetKey, sources);
        }
        sources.add(key);
      }
    }
  }
}

/** Tag-to-pages membership with per-page replacement and removal. */
export class TagIndex {
  private tagsByPage = new Map<string, string[] | null>();
  private pagesByTag = new Map<string, Set<string>>();

  /** Replace one page's tags; non-list metadata is stored as null and excluded. */
  replacePage(basePath: RelPath, tags: readonly string[] | null): void {
    this.removePage(basePath);
    const key = String(basePath);
    if (tags === null) {
      this.tagsByPage.set(key, null);
      return;
    }
    const unique = [...new Set(tags)];
    this.tagsByPage.set(key, unique);
    for (const tag of unique) {
      let pages = this.pagesByTag.get(tag);
      if (!pages) {
        pages = new Set();
        this.pagesByTag.set(tag, pages);
      }
      pages.add(key);
    }
  }

  /** Remove one page from every tag membership. */
  removePage(basePath: RelPath): void {
    const key = String(basePath);
    const tags = this.tagsByPage.get(key);
    if (tags) {
      for (const tag of tags) {
        const pages = this.pagesByTag.get(tag);
        if (!pages) continue;
        pages.delete(key);
        if (pages.size === 0) this.pagesByTag.delete(tag);
      }
    }
    this.tagsByPage.delete(key);
  }

  /** Count shared tags per other page for one target page. */
  relatedCounts(targetBase: RelPath, targetTags: readonly string[]): Map<string, number> {
    const counts = new Map<string, number>();
    const targetKey = String(targetBase);
    for (const tag of new Set(targetTags)) {
      const pages = this.pagesByTag.get(tag);
      if (!pages) continue;
      for (const page of pages) {
        if (page === targetKey) continue;
        counts.set(page, (counts.get(page) ?? 0) + 1);
      }
    }
    return counts;
  }

  /** Return page base paths carrying one tag. */
  pagesWithTag(tag: string): RelPath[] {
    return [...(this.pagesByTag.get(tag) ?? [])].map((base) => asRelPath(base));
  }

  /** Remap page base keys under one moved subtree. */
  remap(oldBase: RelPath, newBase: RelPath): void {
    const nextTags = new Map<string, string[] | null>();
    for (const [key, tags] of this.tagsByPage) {
      const base = asRelPath(key);
      const mapped = remapPath(base, oldBase, newBase) ?? base;
      nextTags.set(String(mapped), tags);
    }
    this.tagsByPage = nextTags;
    this.rebuildPagesByTag();
  }

  /** Remove all tag memberships. */
  clear(): void {
    this.tagsByPage.clear();
    this.pagesByTag.clear();
  }

  private rebuildPagesByTag(): void {
    this.pagesByTag.clear();
    for (const [page, tags] of this.tagsByPage) {
      if (!tags) continue;
      for (const tag of tags) {
        let pages = this.pagesByTag.get(tag);
        if (!pages) {
          pages = new Set();
          this.pagesByTag.set(tag, pages);
        }
        pages.add(page);
      }
    }
  }
}

/**
 * Disposable coordinator owning link adjacency, tag membership, and generation
 * tokens for one open workspace. Updates are serialized and stat-incremental.
 */
export class WorkspaceIndex {
  /** Reverse backlink and outgoing link adjacency. */
  readonly links = new LinkGraph();
  /** Tag membership index for Related Pages. */
  readonly tags = new TagIndex();
  /** Monotonic generation incremented after each completed update. */
  generation = 0;

  private sources = new Map<string, SourceEntry>();
  private ignoredKey: string | null = null;
  private markdownKey: string | null = null;
  private queue: Promise<void> = Promise.resolve();

  /** Number of valid content-backed source pages currently indexed. */
  get pageCount(): number {
    return this.sources.size;
  }

  /**
   * Reconcile the in-memory graph against scanned pages. Unchanged files reuse
   * cached edges/tags by stat; changed or removed files update only their own
   * adjacency entries. Concurrent callers are serialized by generation.
   */
  update(
    storage: StorageAdapter,
    pages: readonly PageNode[],
    ignoredFolders: readonly RelPath[] = [],
    options: WorkspaceIndexUpdateOptions = {}
  ): Promise<number> {
    const run = this.queue.then(() => this.performUpdate(storage, pages, ignoredFolders, options));
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  /** Remove one source page explicitly. */
  removePage(basePath: RelPath): void {
    this.links.removePage(basePath);
    this.tags.removePage(basePath);
    if (this.sources.delete(String(basePath))) this.generation += 1;
  }

  /** Remap all indexed source/target keys after an in-place subtree rename. */
  remapPage(oldBase: RelPath, newBase: RelPath): void {
    const next = new Map<string, SourceEntry>();
    for (const entry of this.sources.values()) {
      const mappedBase = remapPath(entry.basePath, oldBase, newBase) ?? entry.basePath;
      const mappedContent = pageContentPath(mappedBase);
      next.set(String(mappedBase), {
        ...entry,
        basePath: mappedBase,
        contentPath: mappedContent,
        pageLinks: entry.pageLinks.map((target) => remapTargetPath(target, oldBase, newBase)),
        rewriteTargets: entry.rewriteTargets.map((target) =>
          remapTargetPath(target, oldBase, newBase)
        ),
        productivity: {
          ...entry.productivity,
          path: mappedContent,
          actions: entry.productivity.actions.map((action) => ({
            ...action,
            notePath: mappedContent
          }))
        }
      });
    }
    this.links.remap(oldBase, newBase);
    this.tags.remap(oldBase, newBase);
    this.sources = next;
    this.generation += 1;
  }

  /** Drop all cached graph/tag state. */
  clear(): void {
    this.sources.clear();
    this.links.clear();
    this.tags.clear();
    this.ignoredKey = null;
    this.markdownKey = null;
    this.generation += 1;
  }

  /** Return cached task entries for one valid source page, or null when absent. */
  taskEntries(basePath: RelPath): readonly TaskEntry[] | null {
    return this.sources.get(String(basePath))?.tasks ?? null;
  }

  /** Return cached productivity summary for one content path, or null when absent. */
  productivitySummary(contentPath: RelPath): ProductivityPageSummary | null {
    const base = pageBaseFromContent(contentPath);
    if (!base) return null;
    return this.sources.get(String(base))?.productivity ?? null;
  }

  /** Return source note content paths that link into a moved page subtree. */
  rewriteCandidates(oldBase: RelPath): RelPath[] {
    const oldContent = pageContentPath(oldBase);
    const prefix = `${oldBase}/`;
    const candidates: RelPath[] = [];
    for (const entry of this.sources.values()) {
      if (
        entry.rewriteTargets.some((target) => target === oldContent || target.startsWith(prefix))
      ) {
        candidates.push(entry.contentPath);
      }
    }
    return candidates.sort(compareRelPaths);
  }

  /** Return source note content paths referencing one renamed asset path. */
  rewriteAssetCandidates(oldAssetRel: RelPath): RelPath[] {
    const candidates: RelPath[] = [];
    for (const entry of this.sources.values()) {
      if (entry.rewriteTargets.some((target) => target === oldAssetRel)) {
        candidates.push(entry.contentPath);
      }
    }
    return candidates.sort(compareRelPaths);
  }

  private async performUpdate(
    storage: StorageAdapter,
    pages: readonly PageNode[],
    ignoredFolders: readonly RelPath[],
    options: WorkspaceIndexUpdateOptions
  ): Promise<number> {
    const ignoredKey = ignoredFolders.join('\0');
    const markdownKey =
      options.githubMarkdown === undefined
        ? (this.markdownKey ?? 'default')
        : options.githubMarkdown
          ? 'github'
          : 'default';
    const reset = this.ignoredKey !== ignoredKey || this.markdownKey !== markdownKey;
    const classifier = new LinkClassificationCache(storage, ignoredFolders);
    const features: MarkdownFeatures = { tables: true, math: true };
    if (markdownKey === 'github') features.githubMarkdown = true;
    const next = new Map<string, SourceEntry>();
    for (const page of collectContentPages(pages)) {
      if (options.shouldCancel?.()) throw new Error('cancelled');
      let stat;
      try {
        stat = await storage.stat(page.contentPath);
      } catch {
        continue;
      }
      if (!stat || stat.kind !== 'file') continue;
      const key = String(page.basePath);
      const previous = reset ? undefined : this.sources.get(key);
      if (
        previous &&
        previous.contentPath === page.contentPath &&
        previous.size === stat.size &&
        previous.mtimeMs === stat.mtimeMs
      ) {
        next.set(key, previous);
        continue;
      }
      let text: string;
      try {
        text = await storage.readText(page.contentPath);
      } catch {
        continue;
      }
      const note = parseNote(text, '', '1970-01-01T00:00:00Z', '1970-01-01T00:00:00Z');
      if (!note) continue;
      const extracted = await extractPageLinks(
        page.contentPath,
        note.body,
        note.metadata,
        getTags(note.metadata),
        features,
        classifier
      );
      next.set(key, {
        basePath: page.basePath,
        contentPath: page.contentPath,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        ...extracted
      });
    }
    if (reset) {
      this.links.clear();
      this.tags.clear();
    } else {
      for (const [key, previous] of this.sources) {
        if (!next.has(key)) {
          this.links.removePage(previous.basePath);
          this.tags.removePage(previous.basePath);
        }
      }
    }
    for (const [key, entry] of next) {
      if (reset || this.sources.get(key) !== entry) {
        this.links.replacePage(entry.basePath, entry.pageLinks, entry.rewriteTargets);
        this.tags.replacePage(entry.basePath, entry.tags);
      }
    }
    this.sources = next;
    this.ignoredKey = ignoredKey;
    this.markdownKey = markdownKey;
    this.generation += 1;
    return this.generation;
  }
}
