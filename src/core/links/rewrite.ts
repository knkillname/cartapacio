/**
 * Relative path computation and byte-preserving Markdown link/image rewrites.
 * Replacements apply from the end of each body backward so earlier source
 * offsets remain valid; labels, titles, and unrelated bytes stay identical.
 */

import { parseMarkdown } from '../document/markdown.js';
import { parseNote, serializeNote } from '../document/note.js';
import {
  asRelPath,
  fileName,
  pageBaseFromContent,
  pageContentPath,
  remapPath,
  type RelPath
} from '../model/paths.js';
import { scanNotebook, type ScanOptions } from '../notebook/scan.js';
import { notePaths } from '../notebook/slug.js';
import type { StorageAdapter } from '../ports/storage.js';
import { schemeOf } from './classify.js';

/** Failure rewriting links in one referencing note. */
export interface LinkRewriteError {
  /** Documented `notePath` property value. */
  notePath: RelPath;
  /** Documented `message` property value. */
  message: string;
}

/** Optional indexed candidate selector for link rewrites. */
export interface LinkRewriteIndex {
  /** Return source note content paths linking into a moved page subtree. */
  rewriteCandidates(oldBase: RelPath): readonly RelPath[];
  /** Return source note content paths referencing one renamed asset path. */
  rewriteAssetCandidates(oldAssetRel: RelPath): readonly RelPath[];
}

/** One destination source replacement. */
export interface DestinationRewrite {
  /** Documented `from` property value. */
  from: number;
  /** Documented `to` property value. */
  to: number;
  /** Documented `replacement` property value. */
  replacement: string;
}

/** Build a forward-slash relative destination from one note path to another. */
export function relativeLinkPath(fromNoteRel: RelPath, targetRel: RelPath): string {
  const fromParent = fromNoteRel.includes('/')
    ? fromNoteRel.slice(0, fromNoteRel.lastIndexOf('/'))
    : '';
  const fromComponents = fromParent === '' ? [] : fromParent.split('/');
  const targetComponents = targetRel.split('/');
  let common = 0;
  while (
    common < fromComponents.length &&
    common < targetComponents.length &&
    fromComponents[common] === targetComponents[common]
  ) {
    common += 1;
  }
  const parts = Array.from({ length: fromComponents.length - common }, () => '..');
  parts.push(...targetComponents.slice(common));
  return parts.join('/');
}

/** Resolve any safe relative destination lexically against a note path. */
export function resolveRewriteTarget(noteRel: RelPath, destination: string): RelPath | null {
  if (destination === '' || destination.includes('#') || destination.includes('?')) return null;
  if (schemeOf(destination) !== null || destination.startsWith('/') || destination.includes('\0')) {
    return null;
  }
  const parent = noteRel.includes('/') ? noteRel.slice(0, noteRel.lastIndexOf('/')) : '';
  const components = parent === '' ? [] : parent.split('/');
  for (const segment of destination.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (components.length === 0) return null;
      components.pop();
    } else {
      if (segment.includes('\\')) return null;
      components.push(segment);
    }
  }
  if (components.length === 0) return null;
  try {
    return asRelPath(components.join('/'));
  } catch {
    return null;
  }
}

/** Documented `AstLike` contract. */
interface AstLike {
  /** Documented `type` property value. */
  type: string;
  /** Documented `url` property value. */
  url?: string;
  /** Documented `autolink` property value. */
  autolink?: boolean;
  /** Documented `children` property value. */
  children?: AstLike[];
  /** Documented `position` property value. */
  position?: {
    /** Documented `start` property value. */
    start: {
      /** Documented `offset` property value. */
      offset?: number;
    };
    /** Documented `end` property value. */
    end: {
      /** Documented `offset` property value. */
      offset?: number;
    };
  };
}

/** Locate the destination bytes inside an inline link/image's source markup. */
function destinationSpan(
  body: string,
  nodeStart: number,
  nodeEnd: number
): {
  /** Documented `from` property value. */
  from: number;
  /** Documented `to` property value. */
  to: number;
} | null {
  const slice = body.slice(nodeStart, nodeEnd);
  const marker = slice.indexOf('](');
  if (marker < 0) return null;
  let index = marker + 2;
  while (index < slice.length && /[ \t\r\n]/u.test(slice[index] ?? '')) index += 1;
  if (slice[index] === '<') {
    const start = index + 1;
    let end = start;
    while (end < slice.length && slice[end] !== '>' && slice[end] !== '\n') end += 1;
    if (slice[end] !== '>') return null;
    return { from: nodeStart + start, to: nodeStart + end };
  }
  const start = index;
  let depth = 0;
  while (index < slice.length) {
    const char = slice[index] ?? '';
    if (char === '\\' && index + 1 < slice.length) {
      index += 2;
      continue;
    }
    if (char === '(') {
      depth += 1;
      index += 1;
      continue;
    }
    if (char === ')') {
      if (depth === 0) break;
      depth -= 1;
      index += 1;
      continue;
    }
    if (depth === 0 && /\s/u.test(char)) break;
    index += 1;
  }
  return index > start ? { from: nodeStart + start, to: nodeStart + index } : null;
}

/** Collect destination rewrites for inline links and images in body order. */
export function destinationRewrites(
  body: string,
  noteRel: RelPath,
  replacement: (noteRel: RelPath, destination: string) => string | null
): DestinationRewrite[] {
  const root = parseMarkdown(body, {
    tables: true,
    math: true,
    githubMarkdown: true
  }) as unknown as AstLike;
  const rewrites: DestinationRewrite[] = [];
  const walk = (node: AstLike): void => {
    if (node.type === 'link' && node.autolink) {
      for (const child of node.children ?? []) walk(child);
      return;
    }
    if (node.type === 'link' || node.type === 'image') {
      const destination = node.url ?? '';
      const newDestination = replacement(noteRel, destination);
      if (newDestination !== null && newDestination !== destination) {
        const start = node.position?.start.offset;
        const end = node.position?.end.offset;
        if (start !== undefined && end !== undefined) {
          const span = destinationSpan(body, start, end);
          if (span) rewrites.push({ ...span, replacement: newDestination });
        }
      }
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(root);
  return rewrites;
}

/** Apply source replacements from the end of the body backwards. */
export function applyDestinationRewrites(
  body: string,
  rewrites: readonly DestinationRewrite[]
): string {
  let output = body;
  const sorted = [...rewrites].sort((a, b) => b.from - a.from);
  for (const rewrite of sorted) {
    output = `${output.slice(0, rewrite.from)}${rewrite.replacement}${output.slice(rewrite.to)}`;
  }
  return output;
}

/** Documented `remapContentPathFromBase`. */
function remapContentPathFromBase(
  path: RelPath,
  fromBase: RelPath,
  toBase: RelPath
): RelPath | null {
  const base = pageBaseFromContent(path);
  if (!base) return null;
  const mapped = remapPath(base, fromBase, toBase);
  return mapped ? pageContentPath(mapped) : null;
}

/** Build cheap raw/encoded needles that any changed destination must contain. */
function pathNeedles(path: RelPath): string[] {
  const leaf = fileName(path);
  return [...new Set([leaf, encodeURIComponent(leaf), encodeURI(leaf)])].map((needle) =>
    needle.toLowerCase()
  );
}

/** Fast prefilter: changed inline link/image destinations must mention the old leaf name. */
function mayReferencePath(text: string, needles: readonly string[]): boolean {
  if (!text.includes('](')) return false;
  const lower = text.toLowerCase();
  return needles.some((needle) => lower.includes(needle));
}

/** Documented `rewriteMatching`. */
async function rewriteMatching(
  storage: StorageAdapter,
  ignoredFolders: readonly RelPath[],
  now: string,
  replacement: (noteRel: RelPath, destination: string) => string | null,
  needles: readonly string[],
  scanOptions?: ScanOptions,
  candidates?: readonly RelPath[]
): Promise<LinkRewriteError[]> {
  let noteRels: readonly RelPath[];
  if (candidates) {
    noteRels = candidates;
  } else {
    let pages;
    try {
      pages = await scanNotebook(storage, ignoredFolders, scanOptions);
    } catch {
      return [];
    }
    noteRels = notePaths(pages);
  }
  const errors: LinkRewriteError[] = [];
  for (const noteRel of noteRels) {
    let text: string;
    try {
      text = await storage.readText(noteRel);
    } catch {
      continue;
    }
    if (needles.length > 0 && !mayReferencePath(text, needles)) continue;
    const note = parseNote(text, '', now, now);
    if (!note) continue;
    const rewrites = destinationRewrites(note.body, noteRel, replacement);
    if (rewrites.length === 0) continue;
    note.body = applyDestinationRewrites(note.body, rewrites);
    note.updated = now;
    try {
      const baseline = await storage.baseline(noteRel);
      await storage.writeAtomic(noteRel, new TextEncoder().encode(serializeNote(note)), {
        expected: baseline,
        preserveMode: true
      });
    } catch (error) {
      errors.push({
        notePath: noteRel,
        message: error instanceof Error ? error.message : String(error)
      });
    }
  }
  return errors;
}

/** Rewrite page/descendant/bundle destinations after a page subtree moves. */
export async function rewriteLinks(
  storage: StorageAdapter,
  oldBase: RelPath,
  newBase: RelPath,
  now: string,
  ignoredFolders: readonly RelPath[] = [],
  scanOptions?: ScanOptions,
  index?: LinkRewriteIndex
): Promise<LinkRewriteError[]> {
  const oldContent = pageContentPath(oldBase);
  const newContent = pageContentPath(newBase);
  const candidates = index?.rewriteCandidates(oldBase).map((candidate) => {
    if (candidate === oldContent) return newContent;
    if (candidate.startsWith(`${oldBase}/`)) {
      return asRelPath(`${newBase}${candidate.slice(oldBase.length)}`);
    }
    return candidate;
  });
  return rewriteMatching(
    storage,
    ignoredFolders,
    now,
    (noteRel, destination) => {
      const oldNoteRel = remapContentPathFromBase(noteRel, newBase, oldBase) ?? noteRel;
      const resolved = resolveRewriteTarget(oldNoteRel, destination);
      if (!resolved) return null;
      let mapped: RelPath | null = null;
      if (resolved === oldContent) mapped = newContent;
      else if (resolved.startsWith(`${oldBase}/`)) {
        mapped = asRelPath(`${newBase}${resolved.slice(oldBase.length)}`);
      }
      return mapped ? relativeLinkPath(noteRel, mapped) : null;
    },
    pathNeedles(oldBase),
    scanOptions,
    candidates
  );
}

/** Rewrite link/image destinations that resolved to a renamed asset path. */
export async function rewriteAssetLinks(
  storage: StorageAdapter,
  oldAssetRel: RelPath,
  newAssetRel: RelPath,
  now: string,
  ignoredFolders: readonly RelPath[] = [],
  scanOptions?: ScanOptions,
  index?: LinkRewriteIndex
): Promise<LinkRewriteError[]> {
  return rewriteMatching(
    storage,
    ignoredFolders,
    now,
    (noteRel, destination) => {
      const resolved = resolveRewriteTarget(noteRel, destination);
      if (resolved !== oldAssetRel) return null;
      return relativeLinkPath(noteRel, newAssetRel);
    },
    pathNeedles(oldAssetRel),
    scanOptions,
    index?.rewriteAssetCandidates(oldAssetRel)
  );
}
