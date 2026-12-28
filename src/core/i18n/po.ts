/** Pure gettext PO catalog parser and locale catalog resolution helpers. */

import type { CatalogEntry, LocaleCatalog } from './runtime.js';
import { localeCandidates } from './runtime.js';

/** Documented `parseQuoted`. */
function parseQuoted(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith('"') || !trimmed.endsWith('"')) {
    throw new Error(`Invalid PO string: ${text}`);
  }
  return JSON.parse(trimmed) as string;
}

/** Documented `PendingEntry` contract. */
interface PendingEntry {
  /** Documented `msgctxt` property value. */
  msgctxt?: string;
  /** Documented `msgid` property value. */
  msgid: string;
  /** Documented `msgidPlural` property value. */
  msgidPlural?: string;
  /** Documented `msgstr` property value. */
  msgstr: string[];
  /** Documented `fuzzy` property value. */
  fuzzy: boolean;
}

/** Documented `emptyEntry`. */
function emptyEntry(): PendingEntry {
  return { msgid: '', msgstr: [''], fuzzy: false };
}

/** Documented `parseHeaders`. */
function parseHeaders(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const colon = line.indexOf(':');
    if (colon > 0) headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return headers;
}

/** Parse one UTF-8 gettext PO source file into a runtime locale catalog. */
export function parsePoCatalog(text: string, locale: string): LocaleCatalog {
  const entries: CatalogEntry[] = [];
  let current: PendingEntry | null = null;
  let headerText = '';
  let target: 'msgctxt' | 'msgid' | 'msgidPlural' | number = 0;

  const flush = (): void => {
    if (!current) return;
    if (current.msgid === '') {
      headerText = current.msgstr[0] ?? '';
    } else if (!current.fuzzy) {
      const entry: CatalogEntry = {
        msgid: current.msgid,
        msgstr: current.msgstr
      };
      if (current.msgidPlural !== undefined) entry.msgidPlural = current.msgidPlural;
      if (current.msgctxt !== undefined) entry.msgctxt = current.msgctxt;
      entries.push(entry);
    }
    current = null;
  };

  const append = (value: string): void => {
    if (!current) throw new Error('PO continuation without entry');
    if (target === 'msgctxt') current.msgctxt = (current.msgctxt ?? '') + value;
    else if (target === 'msgid') current.msgid += value;
    else if (target === 'msgidPlural') current.msgidPlural = (current.msgidPlural ?? '') + value;
    else {
      while (current.msgstr.length <= target) current.msgstr.push('');
      current.msgstr[target] = (current.msgstr[target] ?? '') + value;
    }
  };

  for (const raw of text.split(/\r?\n/u)) {
    const line = raw.trim();
    if (line === '') {
      flush();
      continue;
    }
    if (line.startsWith('#')) {
      if (line.startsWith('#,') && line.includes('fuzzy')) {
        current = current ?? emptyEntry();
        current.fuzzy = true;
      }
      continue;
    }
    if (line.startsWith('msgctxt ')) {
      flush();
      current = emptyEntry();
      current.msgctxt = parseQuoted(line.slice(8));
      target = 'msgctxt';
    } else if (line.startsWith('msgid_plural ')) {
      current = current ?? emptyEntry();
      current.msgidPlural = parseQuoted(line.slice(13));
      target = 'msgidPlural';
    } else if (line.startsWith('msgid ')) {
      if (current && current.msgid !== '') flush();
      current = current ?? emptyEntry();
      current.msgid = parseQuoted(line.slice(6));
      target = 'msgid';
    } else if (/^msgstr\[\d+\]\s/u.test(line)) {
      const match = /^msgstr\[(\d+)\]\s+(.*)$/u.exec(line);
      current = current ?? emptyEntry();
      const index = Number(match?.[1] ?? 0);
      while (current.msgstr.length <= index) current.msgstr.push('');
      current.msgstr[index] = parseQuoted(match?.[2] ?? '""');
      target = index;
    } else if (line.startsWith('msgstr ')) {
      current = current ?? emptyEntry();
      current.msgstr[0] = parseQuoted(line.slice(7));
      target = 0;
    } else if (line.startsWith('"')) {
      append(parseQuoted(line));
    } else {
      throw new Error(`Unrecognized PO line: ${line}`);
    }
  }
  flush();
  return { locale, headers: parseHeaders(headerText), entries };
}

/** Validate compiled JSON catalog data supplied by host or build tooling. */
export function parseCatalogJson(value: unknown): LocaleCatalog | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  if (typeof data.locale !== 'string' || data.locale === '') return null;
  const headers: Record<string, string> = {};
  if (data.headers && typeof data.headers === 'object') {
    for (const [key, header] of Object.entries(data.headers as Record<string, unknown>)) {
      if (typeof header === 'string') headers[key] = header;
    }
  }
  if (!Array.isArray(data.entries)) return null;
  const entries: CatalogEntry[] = [];
  for (const raw of data.entries) {
    if (!raw || typeof raw !== 'object') return null;
    const item = raw as Record<string, unknown>;
    if (typeof item.msgid !== 'string' || !Array.isArray(item.msgstr)) return null;
    if (!item.msgstr.every((message) => typeof message === 'string')) return null;
    const entry: CatalogEntry = { msgid: item.msgid, msgstr: item.msgstr as string[] };
    if (typeof item.msgidPlural === 'string') entry.msgidPlural = item.msgidPlural;
    if (typeof item.msgctxt === 'string') entry.msgctxt = item.msgctxt;
    entries.push(entry);
  }
  return { locale: data.locale, headers, entries };
}

/** Pick the first available catalog matching ordered raw locale identifiers. */
export function catalogForLocales(
  catalogs: Readonly<Record<string, LocaleCatalog>>,
  requested: readonly string[]
): LocaleCatalog | null {
  for (const raw of requested) {
    for (const candidate of localeCandidates(raw)) {
      const catalog = catalogs[candidate];
      if (catalog) return catalog;
    }
  }
  return null;
}

/** Ordered locale preference candidates from gettext environment variables. */
export function localeCandidatesFromEnvironment(env: {
  /** Documented `LANGUAGE` property value. */
  LANGUAGE?: string | undefined;
  /** Documented `LC_ALL` property value. */
  LC_ALL?: string | undefined;
  /** Documented `LC_MESSAGES` property value. */
  LC_MESSAGES?: string | undefined;
  /** Documented `LANG` property value. */
  LANG?: string | undefined;
}): string[] {
  const result: string[] = [];
  const add = (raw: string | undefined): void => {
    if (!raw) return;
    for (const candidate of localeCandidates(raw)) {
      if (!result.includes(candidate)) result.push(candidate);
    }
  };
  add(env.LANGUAGE);
  add(env.LC_ALL);
  add(env.LC_MESSAGES);
  add(env.LANG);
  return result;
}
