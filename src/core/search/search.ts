/**
 * Live tolerant notebook search over scanned pages.
 * Matching is index-free inside notebooks and emits incremental batches.
 */

import { parseNote } from '../document/note.js';
import { asRelPath, pageContentPath, type RelPath } from '../model/paths.js';
import type { PageNode } from '../model/types.js';
import type { StorageAdapter } from '../ports/storage.js';
import { pageDisplayTitle } from '../notebook/slug.js';
import { normalizeText } from './normalize.js';
import type { IndexedPage, IndexSnapshot } from './snapshot.js';

/** Default number of pages between incremental search batches. */
export const DEFAULT_BATCH_PAGES = 24;

/** Relevance tiers ordered best-first. */
export type SearchRank =
  'title-exact' | 'title-prefix' | 'title-substring' | 'body' | 'approximate';

const RANK_ORDER: Record<SearchRank, number> = {
  'title-exact': 0,
  'title-prefix': 1,
  'title-substring': 2,
  body: 3,
  approximate: 4
};

/** One matching page returned by notebook search. */
export interface SearchResult {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentPath` property value. */
  contentPath: RelPath;
  /** Documented `relativePath` property value. */
  relativePath: RelPath;
  /** Documented `title` property value. */
  title: string;
  /** Documented `snippet` property value. */
  snippet: string;
  /** Documented `rank` property value. */
  rank: SearchRank;
  /** Documented `pending` property value. */
  pending: boolean;
}

/** Incremental batch of search results. */
export interface SearchBatch {
  /** Documented `generation` property value. */
  generation: number;
  /** Documented `results` property value. */
  results: SearchResult[];
  /** Documented `isFinal` property value. */
  isFinal: boolean;
}

/** Options for streaming search. */
export interface SearchOptions {
  /** Documented `generation` property value. */
  generation: number;
  /** Documented `batchPages` property value. */
  batchPages?: number;
  /** Documented `shouldCancel` property value. */
  shouldCancel?: () => boolean;
  /** Documented `emit` property value. */
  emit?: (batch: SearchBatch) => void;
  /** Optional warm disposable index; avoids full disk/normalization scans. */
  index?: SearchIndex;
}

/** Search input record loaded from storage or index. */
export interface SearchDocument {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `title` property value. */
  title: string;
  /** Documented `body` property value. */
  body: string;
  /** Documented `pending` property value. */
  pending: boolean;
}

/** Documented `TokenMatch` type alias. */
type TokenMatch =
  | {
      /** Documented `kind` property value. */
      kind: 'none';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'exact';
      /** Documented `position` property value. */
      position: number;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'approximate';
      /** Documented `position` property value. */
      position: number;
    };

/** Flatten sibling pages depth-first in sidebar order. */
export function flattenPages(pages: readonly PageNode[]): PageNode[] {
  const output: PageNode[] = [];
  const walk = (nodes: readonly PageNode[]): void => {
    for (const page of nodes) {
      output.push(page);
      walk(page.subpages);
    }
  };
  walk(pages);
  return output;
}

/** Load one search document for a scanned page, skipping malformed/unreadable pages. */
export async function loadSearchDocument(
  storage: StorageAdapter,
  page: PageNode
): Promise<SearchDocument | null> {
  const contentPath = pageContentPath(page.basePath);
  if (!page.hasContentFile) {
    return {
      basePath: page.basePath,
      title: pageDisplayTitle(page.basePath),
      body: '',
      pending: true
    };
  }
  try {
    const stat = await storage.stat(contentPath);
    if (stat?.kind !== 'file') return null;
    const text = await storage.readText(contentPath);
    const note = parseNote(text, '', '1970-01-01T00:00:00Z', '1970-01-01T00:00:00Z');
    if (!note) return null;
    return {
      basePath: page.basePath,
      title: pageDisplayTitle(page.basePath),
      body: note.body,
      pending: false
    };
  } catch {
    return null;
  }
}

/** Load search documents for scanned pages, skipping malformed/unreadable pages. */
export async function loadSearchDocuments(
  storage: StorageAdapter,
  pages: readonly PageNode[]
): Promise<SearchDocument[]> {
  const documents: SearchDocument[] = [];
  for (const page of flattenPages(pages)) {
    const document = await loadSearchDocument(storage, page);
    if (document) documents.push(document);
  }
  return documents;
}

/** Documented `findSubsequence`. */
function findSubsequence(haystack: readonly string[], needle: readonly string[]): number {
  if (needle.length === 0) return 0;
  outer: for (let start = 0; start + needle.length <= haystack.length; start += 1) {
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[start + offset] !== needle[offset]) continue outer;
    }
    return start;
  }
  return -1;
}

/** Bounded optimal-string-alignment distance (supports adjacent transposition). */
function editDistanceAtMost(
  left: readonly string[],
  right: readonly string[],
  limit: number
): boolean {
  let previousPrevious = new Array<number>(right.length + 1).fill(0);
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 0; leftIndex < left.length; leftIndex += 1) {
    const current = new Array<number>(right.length + 1).fill(leftIndex + 1);
    let rowMin = current[0]!;
    for (let rightIndex = 0; rightIndex < right.length; rightIndex += 1) {
      const cost = left[leftIndex] === right[rightIndex] ? 0 : 1;
      let distance = Math.min(
        previous[rightIndex + 1]! + 1,
        current[rightIndex]! + 1,
        previous[rightIndex]! + cost
      );
      if (
        leftIndex > 0 &&
        rightIndex > 0 &&
        left[leftIndex] === right[rightIndex - 1] &&
        left[leftIndex - 1] === right[rightIndex]
      ) {
        distance = Math.min(distance, previousPrevious[rightIndex - 1]! + 1);
      }
      current[rightIndex + 1] = distance;
      rowMin = Math.min(rowMin, distance);
    }
    if (rowMin > limit) return false;
    previousPrevious = previous;
    previous = current;
  }
  return previous[right.length]! <= limit;
}

/** Documented `isAlphanumeric`. */
function isAlphanumeric(char: string): boolean {
  return /[\p{L}\p{N}]/u.test(char);
}

/** Documented `matchToken`. */
function matchToken(token: readonly string[], text: readonly string[]): TokenMatch {
  const exact = findSubsequence(text, token);
  if (exact >= 0) return { kind: 'exact', position: exact };
  const maxDistance = token.length <= 3 ? null : token.length <= 7 ? 1 : 2;
  if (maxDistance === null) return { kind: 'none' };
  let index = 0;
  while (index < text.length) {
    if (!isAlphanumeric(text[index]!)) {
      index += 1;
      continue;
    }
    const start = index;
    while (index < text.length && isAlphanumeric(text[index]!)) index += 1;
    const word = text.slice(start, index);
    if (
      Math.abs(word.length - token.length) <= maxDistance &&
      editDistanceAtMost(token, word, maxDistance)
    ) {
      return { kind: 'approximate', position: start };
    }
  }
  return { kind: 'none' };
}

/** Documented `titleRank`. */
function titleRank(tokens: readonly (readonly string[])[], title: readonly string[]): SearchRank {
  const compactTitle = title.filter((char) => !/\s/u.test(char)).join('');
  const compactQuery = tokens.flat().join('');
  if (compactTitle === compactQuery) return 'title-exact';
  if (compactTitle.startsWith(compactQuery)) return 'title-prefix';
  return 'title-substring';
}

/** Build a single-line Unicode-safe snippet around a body character position. */
export function snippetAround(body: string, position: number): string {
  const chars = [...body];
  if (chars.length === 0) return '';
  const start = Math.max(0, position - 40);
  const end = Math.min(chars.length, position + 80);
  const slice = chars.slice(start, end);
  let flattened = '';
  let previousSpace = false;
  for (const char of slice) {
    const normalized = /\s/u.test(char) ? ' ' : char;
    if (normalized === ' ') {
      if (!previousSpace && flattened !== '') flattened += ' ';
      previousSpace = true;
    } else {
      flattened += normalized;
      previousSpace = false;
    }
  }
  let snippet = '';
  if (start > 0) snippet += '… ';
  snippet += flattened.trim();
  if (end < chars.length) snippet += ' …';
  return snippet;
}

/** Reference passed to lazy snippet body loaders for indexed matches. */
export interface SearchIndexBodyRef {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentPath` property value. */
  contentPath: RelPath;
  /** Documented `pending` property value. */
  pending: boolean;
}

/** One in-memory indexed search entry. */
interface SearchIndexEntry {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentPath` property value. */
  contentPath: RelPath;
  /** Documented `title` property value. */
  title: string;
  /** Documented `pending` property value. */
  pending: boolean;
  /** Documented `normalizedTitle` property value. */
  normalizedTitle: string;
  /** Documented `normalizedBody` property value. */
  normalizedBody: string;
  /** Cached original body for snippets, when available. */
  rawBody: string | null;
  /** Tokens posted for this entry. */
  words: string[];
}

/** Query token match over normalized strings (same semantics as array matcher). */
function matchTokenText(token: string, text: string): TokenMatch {
  const exact = text.indexOf(token);
  if (exact >= 0) return { kind: 'exact', position: codePointIndex(text, exact) };
  const tokenChars = [...token];
  const maxDistance = tokenChars.length <= 3 ? null : tokenChars.length <= 7 ? 1 : 2;
  if (maxDistance === null) return { kind: 'none' };
  const wordPattern = /[\p{L}\p{N}]+/gu;
  let match: RegExpExecArray | null;
  while ((match = wordPattern.exec(text)) !== null) {
    const word = match[0];
    if (Math.abs([...word].length - tokenChars.length) > maxDistance) continue;
    if (editDistanceAtMost(tokenChars, [...word], maxDistance)) {
      return { kind: 'approximate', position: codePointIndex(text, match.index) };
    }
  }
  return { kind: 'none' };
}

/** Convert a UTF-16 string index into a code-point index. */
function codePointIndex(text: string, utf16Index: number): number {
  let codePoints = 0;
  for (let index = 0; index < utf16Index; index += 1) {
    const code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff && index + 1 < utf16Index) index += 1;
    codePoints += 1;
  }
  return codePoints;
}

/** Extract lowercase word vocabulary entries from normalized text. */
function extractIndexWords(text: string): string[] {
  if (text === '') return [];
  return [...new Set(text.match(/[\p{L}\p{N}]+/gu) ?? [])];
}

/** Normalize query into non-empty token strings. */
function queryTokenStrings(query: string): string[] {
  return query
    .split(/\s+/u)
    .map((token) => normalizeText(token))
    .filter((token) => token.length > 0);
}

/** Compute title rank from normalized token and title strings. */
function titleRankText(tokens: readonly string[], normalizedTitle: string): SearchRank {
  const compactTitle = normalizedTitle.replace(/\s+/gu, '');
  const compactQuery = tokens.join('');
  if (compactTitle === compactQuery) return 'title-exact';
  if (compactTitle.startsWith(compactQuery)) return 'title-prefix';
  return 'title-substring';
}

/** Match one indexed entry with exact existing ranking and position rules. */
function matchIndexedEntry(
  entry: SearchIndexEntry,
  tokens: readonly string[]
): { rank: SearchRank; bodyPosition: number | null } | null {
  let allTitleExact = true;
  let anyApproximate = false;
  let bodyPosition: number | null = null;
  for (const token of tokens) {
    const titleMatch = matchTokenText(token, entry.normalizedTitle);
    const bodyMatch =
      entry.normalizedBody.length === 0
        ? ({ kind: 'none' } as TokenMatch)
        : matchTokenText(token, entry.normalizedBody);
    const exactTitle = titleMatch.kind === 'exact';
    const exactBody = bodyMatch.kind === 'exact';
    if (bodyMatch.kind === 'exact' || bodyMatch.kind === 'approximate') {
      bodyPosition =
        bodyPosition === null ? bodyMatch.position : Math.min(bodyPosition, bodyMatch.position);
    }
    if (exactTitle) continue;
    allTitleExact = false;
    if (exactBody) continue;
    if (titleMatch.kind === 'approximate' || bodyMatch.kind === 'approximate') {
      anyApproximate = true;
      continue;
    }
    return null;
  }
  const rank: SearchRank = anyApproximate
    ? 'approximate'
    : allTitleExact
      ? titleRankText(tokens, entry.normalizedTitle)
      : 'body';
  return { rank, bodyPosition };
}

/**
 * Disposable inverted index over cached normalized page metadata. Maintains
 * word postings, sorted vocabulary, and bounded fuzzy vocabulary candidates;
 * snippets load original bodies lazily only for matched results.
 */
export class SearchIndex {
  private readonly entries = new Map<string, SearchIndexEntry>();
  private readonly postings = new Map<string, Set<string>>();
  private vocabularyCache: string[] | null = null;

  /** Build an index from disposable persisted snapshot entries. */
  static fromSnapshot(snapshot: IndexSnapshot): SearchIndex {
    const index = new SearchIndex();
    for (const page of snapshot.pages) index.replacePage(page);
    return index;
  }

  /** Build an index from loaded search documents (tests/direct callers). */
  static fromDocuments(documents: readonly SearchDocument[]): SearchIndex {
    const index = new SearchIndex();
    for (const doc of documents) {
      index.addEntry({
        basePath: doc.basePath,
        contentPath: pageContentPath(doc.basePath),
        title: doc.title,
        pending: doc.pending,
        normalizedTitle: normalizeText(doc.title),
        normalizedBody: normalizeText(doc.body),
        rawBody: doc.body
      });
    }
    return index;
  }

  /** Number of indexed pages. */
  get size(): number {
    return this.entries.size;
  }

  /** Replace or insert one indexed page from snapshot metadata. */
  replacePage(page: IndexedPage, rawBody: string | null = null): void {
    this.removePage(page.basePath);
    this.addEntry({
      basePath: page.basePath,
      contentPath: page.contentPath,
      title: page.title,
      pending: page.pending,
      normalizedTitle: normalizeText(page.title),
      normalizedBody: page.normalizedText,
      rawBody
    });
  }

  /** Remove one page and all its postings. */
  removePage(basePath: RelPath): void {
    const key = String(basePath);
    const entry = this.entries.get(key);
    if (!entry) return;
    for (const word of entry.words) {
      const pages = this.postings.get(word);
      if (!pages) continue;
      pages.delete(key);
      if (pages.size === 0) this.postings.delete(word);
    }
    this.entries.delete(key);
    this.vocabularyCache = null;
  }

  /** Remove every indexed page. */
  clear(): void {
    this.entries.clear();
    this.postings.clear();
    this.vocabularyCache = null;
  }

  /** Search indexed postings and emit incremental cancellation-safe batches. */
  async search(
    query: string,
    options: SearchOptions & {
      /** Lazy body loader for snippets of matched pages lacking an in-memory body. */
      getBody?: (ref: SearchIndexBodyRef) => Promise<string | null> | string | null;
    }
  ): Promise<void> {
    const tokens = queryTokenStrings(query);
    const emit = options.emit ?? (() => undefined);
    if (tokens.length === 0) {
      emit({ generation: options.generation, results: [], isFinal: true });
      return;
    }
    const batchLimit = Math.max(1, options.batchPages ?? DEFAULT_BATCH_PAGES);
    const candidateKeys = this.candidateKeys(tokens);
    let batch: SearchResult[] = [];
    let processed = 0;
    for (const entry of this.entries.values()) {
      if (options.shouldCancel?.()) return;
      let result: SearchResult | null = null;
      if (candidateKeys.has(String(entry.basePath))) {
        const match = matchIndexedEntry(entry, tokens);
        if (match) {
          let snippet = '';
          if (match.bodyPosition !== null) {
            let raw = entry.rawBody;
            if (raw === null) {
              raw =
                (await options.getBody?.({
                  basePath: entry.basePath,
                  contentPath: entry.contentPath,
                  pending: entry.pending
                })) ?? entry.normalizedBody;
              entry.rawBody = raw;
            }
            snippet = snippetAround(raw, match.bodyPosition);
          }
          const contentPath = pageContentPath(entry.basePath);
          result = {
            basePath: entry.basePath,
            contentPath,
            relativePath: contentPath,
            title: entry.title,
            snippet,
            rank: match.rank,
            pending: entry.pending
          };
        }
      }
      if (options.shouldCancel?.()) return;
      if (result) batch.push(result);
      processed += 1;
      if (processed >= batchLimit) {
        if (batch.length > 0) {
          batch.sort(compareSearchResults);
          emit({ generation: options.generation, results: batch, isFinal: false });
          batch = [];
        }
        processed = 0;
      }
    }
    if (options.shouldCancel?.()) return;
    batch.sort(compareSearchResults);
    emit({ generation: options.generation, results: batch, isFinal: true });
  }

  private addEntry(entry: Omit<SearchIndexEntry, 'words'>): void {
    const key = String(entry.basePath);
    const words = [
      ...new Set([
        ...extractIndexWords(entry.normalizedTitle),
        ...extractIndexWords(entry.normalizedBody)
      ])
    ];
    this.entries.set(key, { ...entry, words });
    for (const word of words) {
      let pages = this.postings.get(word);
      if (!pages) {
        pages = new Set();
        this.postings.set(word, pages);
      }
      pages.add(key);
    }
    this.vocabularyCache = null;
  }

  private vocabulary(): string[] {
    if (!this.vocabularyCache) {
      this.vocabularyCache = [...this.postings.keys()].sort();
    }
    return this.vocabularyCache;
  }

  private candidateKeys(tokens: readonly string[]): Set<string> {
    let intersection: Set<string> | null = null;
    for (const token of tokens) {
      const tokenCandidates = this.candidatesForToken(token);
      if (intersection === null) {
        intersection = new Set(tokenCandidates);
      } else {
        for (const key of intersection) {
          if (!tokenCandidates.has(key)) intersection.delete(key);
        }
      }
      if (intersection.size === 0) break;
    }
    return intersection ?? new Set();
  }

  private candidatesForToken(token: string): Set<string> {
    const tokenChars = [...token];
    if (!tokenChars.every(isAlphanumeric)) {
      return new Set(this.entries.keys());
    }
    const candidates = new Set<string>();
    const maxDistance = tokenChars.length <= 3 ? null : tokenChars.length <= 7 ? 1 : 2;
    const addWord = (word: string): void => {
      const pages = this.postings.get(word);
      if (pages) for (const page of pages) candidates.add(page);
    };
    for (const word of this.vocabulary()) {
      if (word.includes(token)) {
        addWord(word);
        continue;
      }
      if (maxDistance === null) continue;
      const wordChars = [...word];
      if (Math.abs(wordChars.length - tokenChars.length) > maxDistance) continue;
      if (editDistanceAtMost(tokenChars, wordChars, maxDistance)) addWord(word);
    }
    return candidates;
  }
}

/** Load an original matched body lazily for indexed snippet construction. */
export async function loadIndexedBody(
  storage: StorageAdapter,
  ref: SearchIndexBodyRef
): Promise<string | null> {
  if (ref.pending) return '';
  try {
    const text = await storage.readText(ref.contentPath);
    const note = parseNote(text, '', '1970-01-01T00:00:00Z', '1970-01-01T00:00:00Z');
    return note ? note.body : null;
  } catch {
    return null;
  }
}

/** Compare two search results deterministically. */
export function compareSearchResults(left: SearchResult, right: SearchResult): number {
  const rank = RANK_ORDER[left.rank] - RANK_ORDER[right.rank];
  if (rank !== 0) return rank;
  const leftTitle = normalizeText(left.title);
  const rightTitle = normalizeText(right.title);
  if (leftTitle !== rightTitle) return leftTitle < rightTitle ? -1 : 1;
  if (left.title !== right.title) return left.title < right.title ? -1 : 1;
  return left.basePath < right.basePath ? -1 : left.basePath > right.basePath ? 1 : 0;
}

/** Documented `searchDocument`. */
function searchDocument(
  doc: SearchDocument,
  tokens: readonly (readonly string[])[]
): SearchResult | null {
  const titleChars = [...normalizeText(doc.title)];
  const bodyChars = [...normalizeText(doc.body)];
  let allTitleExact = true;
  let anyApproximate = false;
  let bodyPosition: number | null = null;
  for (const token of tokens) {
    const titleMatch = matchToken(token, titleChars);
    const bodyMatch =
      bodyChars.length === 0 ? ({ kind: 'none' } as TokenMatch) : matchToken(token, bodyChars);
    const exactTitle = titleMatch.kind === 'exact';
    const exactBody = bodyMatch.kind === 'exact';
    if (bodyMatch.kind === 'exact' || bodyMatch.kind === 'approximate') {
      bodyPosition =
        bodyPosition === null ? bodyMatch.position : Math.min(bodyPosition, bodyMatch.position);
    }
    if (exactTitle) continue;
    allTitleExact = false;
    if (exactBody) continue;
    if (titleMatch.kind === 'approximate' || bodyMatch.kind === 'approximate') {
      anyApproximate = true;
      continue;
    }
    return null;
  }
  const rank: SearchRank = anyApproximate
    ? 'approximate'
    : allTitleExact
      ? titleRank(tokens, titleChars)
      : 'body';
  const snippet = bodyPosition === null ? '' : snippetAround(doc.body, bodyPosition);
  const contentPath = pageContentPath(doc.basePath);
  return {
    basePath: doc.basePath,
    contentPath,
    relativePath: contentPath,
    title: doc.title,
    snippet,
    rank,
    pending: doc.pending
  };
}

/** Search supplied documents and return final ranked results (sorted each batch). */
export function searchDocuments(
  documents: readonly SearchDocument[],
  query: string
): SearchResult[] {
  const tokens = query
    .split(/\s+/u)
    .map((token) => [...normalizeText(token)])
    .filter((token) => token.length > 0);
  if (tokens.length === 0) return [];
  const results: SearchResult[] = [];
  for (const doc of documents) {
    const result = searchDocument(doc, tokens);
    if (result) results.push(result);
  }
  return results.sort(compareSearchResults);
}

/** Search a scanned notebook and emit incremental batches (24 pages default). */
export async function searchBatches(
  storage: StorageAdapter,
  pages: readonly PageNode[],
  query: string,
  options: SearchOptions
): Promise<void> {
  const tokens = query
    .split(/\s+/u)
    .map((token) => [...normalizeText(token)])
    .filter((token) => token.length > 0);
  const emit = options.emit ?? (() => undefined);
  if (tokens.length === 0) {
    emit({ generation: options.generation, results: [], isFinal: true });
    return;
  }
  if (options.index) {
    await options.index.search(query, {
      ...options,
      getBody: (ref) => loadIndexedBody(storage, ref)
    });
    return;
  }
  const batchLimit = Math.max(1, options.batchPages ?? DEFAULT_BATCH_PAGES);
  let batch: SearchResult[] = [];
  let processed = 0;
  for (const page of flattenPages(pages)) {
    if (options.shouldCancel?.()) return;
    const doc = await loadSearchDocument(storage, page);
    if (options.shouldCancel?.()) return;
    if (doc) {
      const result = searchDocument(doc, tokens);
      if (result) batch.push(result);
    }
    processed += 1;
    if (processed >= batchLimit) {
      if (batch.length > 0) {
        batch.sort(compareSearchResults);
        emit({ generation: options.generation, results: batch, isFinal: false });
        batch = [];
      }
      processed = 0;
    }
  }
  if (options.shouldCancel?.()) return;
  batch.sort(compareSearchResults);
  emit({ generation: options.generation, results: batch, isFinal: true });
}

/** Convenience helper returning the final result set. */
export async function searchFinal(
  storage: StorageAdapter,
  pages: readonly PageNode[],
  query: string,
  snapshot?: IndexSnapshot | null
): Promise<SearchResult[]> {
  const all: SearchResult[] = [];
  await searchBatches(storage, pages, query, {
    generation: 1,
    emit: (batch) => {
      all.push(...batch.results);
    },
    ...(snapshot ? { index: SearchIndex.fromSnapshot(snapshot) } : {})
  });
  return all.sort(compareSearchResults);
}

export { asRelPath };
