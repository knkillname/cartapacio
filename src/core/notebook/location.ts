/** Header location-bar targets and ranked autocomplete suggestions. */

import { inspectNoteHeader } from '../document/note.js';
import { asRelPath, pageContentPath, type RelPath } from '../model/paths.js';
import type { PageNode } from '../model/types.js';
import type { StorageAdapter } from '../ports/storage.js';
import { normalizeText } from '../search/normalize.js';
import { pageDisplayTitle } from './slug.js';

/** One navigable page target offered by the location bar. */
export interface LocationTarget {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentPath` property value. */
  contentPath: RelPath;
  /** Documented `title` property value. */
  title: string;
  /** Documented `pending` property value. */
  pending: boolean;
}

/** Completion label shown as `Title — relative/path.md`. */
export function locationDisplayLabel(target: LocationTarget): string {
  return `${target.title} — ${target.contentPath}`;
}

/** Collect every page target in sidebar order, including pending pages. */
export async function collectLocationTargets(
  storage: StorageAdapter,
  pages: readonly PageNode[]
): Promise<LocationTarget[]> {
  const targets: LocationTarget[] = [];
  const walk = async (nodes: readonly PageNode[]): Promise<void> => {
    for (const page of nodes) {
      let title = '';
      if (page.hasContentFile) {
        try {
          const text = await storage.readText(pageContentPath(page.basePath), {
            maxBytes: 64 * 1024
          });
          const header = inspectNoteHeader(text);
          if (header.kind === 'note') title = header.header.title ?? '';
        } catch {
          title = '';
        }
      }
      targets.push({
        basePath: page.basePath,
        contentPath: pageContentPath(page.basePath),
        title: pageDisplayTitle(title, page.basePath),
        pending: !page.hasContentFile
      });
      await walk(page.subpages);
    }
  };
  await walk(pages);
  return targets;
}

/** Documented `targetRank`. */
function targetRank(
  target: LocationTarget,
  normalizedQuery: string,
  tokens: string[]
): number | null {
  const title = normalizeText(target.title);
  const path = normalizeText(target.contentPath);
  const combined = `${title} ${path}`;
  if (tokens.some((token) => !combined.includes(token))) return null;
  if (tokens.length === 0) return 3;
  if (title === normalizedQuery) return 0;
  if (title.startsWith(normalizedQuery)) return 1;
  if (tokens.every((token) => title.includes(token))) return 2;
  return 3;
}

/** Return ranked autocomplete suggestions for a location query. */
export function suggestLocations(
  targets: readonly LocationTarget[],
  query: string,
  limit: number
): LocationTarget[] {
  if (limit === 0) return [];
  const trimmed = query.trim();
  const normalized = normalizeText(trimmed);
  const tokens = trimmed
    .split(/\s+/u)
    .map(normalizeText)
    .filter((token) => token !== '');
  const matched: {
    /** Documented `rank` property value. */
    rank: number;
    /** Documented `target` property value. */
    target: LocationTarget;
  }[] = [];
  for (const target of targets) {
    const rank = targetRank(target, normalized, tokens);
    if (rank !== null) matched.push({ rank, target: { ...target } });
  }
  matched.sort((left, right) => {
    if (left.rank !== right.rank) return left.rank - right.rank;
    const titleA = normalizeText(left.target.title);
    const titleB = normalizeText(right.target.title);
    if (titleA !== titleB) return titleA < titleB ? -1 : 1;
    if (left.target.title !== right.target.title) {
      return left.target.title < right.target.title ? -1 : 1;
    }
    return left.target.contentPath < right.target.contentPath
      ? -1
      : left.target.contentPath > right.target.contentPath
        ? 1
        : 0;
  });
  return matched.slice(0, limit).map((item) => item.target);
}

/** Resolve typed input to an exact path/title target or first suggestion. */
export function resolveLocationInput(
  targets: readonly LocationTarget[],
  input: string
): LocationTarget | null {
  const trimmed = input.trim();
  if (trimmed === '') return null;
  const normalized = normalizeText(trimmed);
  const withExtension = `${normalized}.md`;
  for (const target of targets) {
    const title = normalizeText(target.title);
    const content = normalizeText(target.contentPath);
    const base = normalizeText(target.basePath);
    if (
      title === normalized ||
      content === normalized ||
      content === withExtension ||
      base === normalized
    ) {
      return { ...target };
    }
  }
  return suggestLocations(targets, trimmed, 1)[0] ?? null;
}

/** Build a target for standalone tests/adapters. */
export function makeLocationTarget(
  basePath: string,
  title: string,
  pending: boolean
): LocationTarget {
  const base = asRelPath(basePath);
  return { basePath: base, contentPath: pageContentPath(base), title, pending };
}
