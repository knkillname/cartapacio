/** Page title slugs, name segments, unnamed bases, and display titles. */

import type { RelPath } from '../model/paths.js';
import { asRelPath, fileName, joinRelPath } from '../model/paths.js';
import type { PageNode } from '../model/types.js';

/** Convert a title into lowercase hyphenated Unicode alphanumeric filename slug. */
export function slugifyTitle(title: string): string {
  let slug = '';
  let pendingSeparator = false;
  for (const character of title.toLowerCase()) {
    if (/[\p{L}\p{N}]/u.test(character)) {
      if (pendingSeparator && slug !== '') slug += '-';
      pendingSeparator = false;
      slug += character;
    } else {
      pendingSeparator = slug !== '';
    }
  }
  return slug === '' ? 'note' : slug;
}

/** Split a title or folder name on `/` and `\` into trimmed non-empty segments. */
export function splitNameSegments(name: string): string[] {
  return name
    .split(/[/\\]/u)
    .map((segment) => segment.trim())
    .filter((segment) => segment !== '');
}

/** Parse canonical `unnamed-page-N` base name into its positive number. */
export function unnamedPageNumber(name: string): number | null {
  if (!name.startsWith('unnamed-page-')) return null;
  const suffix = name.slice('unnamed-page-'.length);
  if (!/^[1-9]\d*$/u.test(suffix)) return null;
  return Number(suffix);
}

/** Humanize a filename stem into the visible page title. */
export function humanizePageStem(
  stem: string,
  unnamedLabel: (number: number) => string = (number) => `Unnamed Page ${number}`
): string {
  const number = unnamedPageNumber(stem);
  if (number !== null) return unnamedLabel(number);
  if (/^\d{4}-\d{2}-\d{2}$/u.test(stem)) return stem;
  const spaced = stem.replace(/[-_]+/gu, ' ').replace(/\s+/gu, ' ').trim();
  if (spaced === '') return stem;
  const characters = [...spaced];
  const first = characters.shift() ?? '';
  return `${first.toUpperCase()}${characters.join('')}`;
}

/** Return the human-readable display title derived from a page base path stem. */
export function pageDisplayTitle(
  basePath: RelPath,
  unnamedLabel: (number: number) => string = (number) => `Unnamed Page ${number}`
): string {
  return humanizePageStem(fileName(basePath), unnamedLabel);
}

/** Return the editable title field value; unnamed placeholders stay empty for their placeholder. */
export function pageEditableTitle(basePath: RelPath): string {
  return unnamedPageNumber(fileName(basePath)) === null ? pageDisplayTitle(basePath) : '';
}

/** Find the lowest free `unnamed-page-N` base in a parent using an occupied predicate. */
export function nextUnnamedBase(
  parentBase: RelPath | null,
  isOccupied: (basePath: RelPath) => boolean,
  currentBase?: RelPath | null
): RelPath {
  for (let number = 1; ; number += 1) {
    const candidate = joinRelPath(parentBase, asRelPath(`unnamed-page-${number}`));
    if (currentBase === candidate) return candidate;
    if (!isOccupied(candidate)) return candidate;
  }
}

/** Deterministic sibling page ordering: lowercase name, exact name, base path. */
export function comparePageNodes(left: PageNode, right: PageNode): number {
  const leftLower = left.name.toLowerCase();
  const rightLower = right.name.toLowerCase();
  if (leftLower !== rightLower) return leftLower < rightLower ? -1 : 1;
  if (left.name !== right.name) return left.name < right.name ? -1 : 1;
  if (left.basePath !== right.basePath) return left.basePath < right.basePath ? -1 : 1;
  return 0;
}

/** Sort sibling pages deterministically in place. */
export function sortPages(pages: PageNode[]): PageNode[] {
  pages.sort(comparePageNodes);
  for (const page of pages) sortPages(page.subpages);
  return pages;
}

/** Find a page recursively by base path. */
export function findPage(pages: readonly PageNode[], basePath: RelPath): PageNode | null {
  for (const page of pages) {
    if (page.basePath === basePath) return page;
    const found = findPage(page.subpages, basePath);
    if (found) return found;
  }
  return null;
}

/** Return existing Markdown content paths depth-first in sidebar order. */
export function notePaths(pages: readonly PageNode[]): RelPath[] {
  const paths: RelPath[] = [];
  const walk = (nodes: readonly PageNode[]): void => {
    for (const page of nodes) {
      if (page.hasContentFile) paths.push(asRelPath(`${page.basePath}.md`));
      walk(page.subpages);
    }
  };
  walk(pages);
  return paths;
}

/** Return top-level base matching notebook folder name exactly, slugged, or slug-equivalent. */
export function initialPageBase(
  pages: readonly PageNode[],
  notebookFolderName: string
): RelPath | null {
  if (notebookFolderName === '') return null;
  const exact = pages.find((page) => page.basePath === notebookFolderName);
  if (exact) return exact.basePath;
  const slug = slugifyTitle(notebookFolderName);
  const slugMatch = pages.find((page) => page.basePath === slug);
  if (slugMatch) return slugMatch.basePath;
  const equivalent = pages.find((page) => slugifyTitle(page.name) === slug);
  return equivalent?.basePath ?? null;
}

/** Remap an open page base path when an ancestor changes base. */
export function remapBasePath(path: RelPath, oldBase: RelPath, newBase: RelPath): RelPath | null {
  if (path === oldBase) return newBase;
  if (!path.startsWith(`${oldBase}/`)) return null;
  return asRelPath(`${newBase}${path.slice(oldBase.length)}`);
}
