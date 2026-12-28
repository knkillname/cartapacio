/**
 * Pure gettext-compatible i18n runtime with catalog lookup, plural selection,
 * and positional placeholder formatting. Works identically in Node and browser.
 */

import { formatMessage } from './format.js';
import { parsePluralForms, type PluralRule } from './plural.js';

/** One compiled message entry (header messages are stored separately). */
export interface CatalogEntry {
  /** Documented `msgid` property value. */
  msgid: string;
  /** Documented `msgidPlural` property value. */
  msgidPlural?: string;
  /** Documented `msgctxt` property value. */
  msgctxt?: string;
  /** Documented `msgstr` property value. */
  msgstr: string[];
}

/** Compiled catalog data for one locale. */
export interface LocaleCatalog {
  /** Documented `locale` property value. */
  locale: string;
  /** Documented `headers` property value. */
  headers: Record<string, string>;
  /** Documented `entries` property value. */
  entries: CatalogEntry[];
}

/** Normalize a raw locale environment value into a catalog locale candidate list. */
export function localeCandidates(raw: string | undefined): string[] {
  if (!raw) return [];
  const candidates: string[] = [];
  for (const part of raw.split(':')) {
    const base = part.split('.')[0]?.split('@')[0]?.replace(/-/gu, '_') ?? '';
    if (base === '' || /^(?:C|POSIX|en(?:_|$))/iu.test(base)) continue;
    if (!candidates.includes(base)) candidates.push(base);
    const language = base.split('_')[0];
    if (language && language !== base && !candidates.includes(language)) candidates.push(language);
  }
  return candidates;
}

/** Runtime bound to one locale catalog and plural rule. */
export interface I18n {
  /** Documented `locale` property value. */
  readonly locale: string;
  /** Documented `t` operation. */
  t(msgid: string, vars?: Record<string, string | number>): string;
  /** Documented `tn` operation. */
  tn(singular: string, plural: string, count: number): string;
  /** Documented `tf` operation. */
  tf(msgid: string, args: readonly (string | number)[]): string;
  /** Documented `tnf` operation. */
  tnf(singular: string, plural: string, count: number): string;
}

/** Create an i18n runtime for a catalog, defaulting to English source fallback. */
export function createI18n(catalog: LocaleCatalog | null): I18n {
  const map = new Map<string, CatalogEntry>();
  if (catalog) {
    for (const entry of catalog.entries) {
      if (entry.msgid !== '' && entry.msgstr.some((value) => value !== '')) {
        map.set(entry.msgctxt ? `${entry.msgctxt}\u0004${entry.msgid}` : entry.msgid, entry);
      }
    }
  }
  const pluralHeader = catalog?.headers['Plural-Forms'] ?? 'nplurals=2; plural=(n != 1);';
  const pluralRule: PluralRule = parsePluralForms(pluralHeader) ?? {
    nplurals: 2,
    expression: '(n != 1)',
    select: (n: number) => (n === 1 ? 0 : 1)
  };
  const locale = catalog?.locale ?? 'en';

  const translate = (msgid: string, count?: number, context?: string): string => {
    const key = context ? `${context}\u0004${msgid}` : msgid;
    const entry = map.get(key);
    if (!entry) return msgid;
    if (count === undefined) return entry.msgstr[0] ?? msgid;
    const index = pluralRule.select(count);
    return entry.msgstr[index] ?? entry.msgstr[0] ?? msgid;
  };
  const substituteVars = (message: string, vars?: Record<string, string | number>): string => {
    if (!vars) return message;
    let output = message;
    for (const [key, value] of Object.entries(vars))
      output = output.replaceAll(`{${key}}`, String(value));
    return output;
  };

  return {
    locale,
    /** Documented `t` operation. */
    t(msgid: string, vars?: Record<string, string | number>): string {
      return substituteVars(translate(msgid), vars);
    },
    /** Documented `tn` operation. */
    tn(singular: string, plural: string, count: number): string {
      if (count === 1) return translate(singular, count);
      const entry = map.get(singular);
      if (!entry) return plural;
      return translate(singular, count);
    },
    /** Documented `tf` operation. */
    tf(msgid: string, args: readonly (string | number)[]): string {
      return formatMessage(translate(msgid), args);
    },
    /** Documented `tnf` operation. */
    tnf(singular: string, plural: string, count: number): string {
      const template = this.tn(singular, plural, count);
      return formatMessage(template, [count]);
    }
  };
}

/** Strip mnemonic markers re-exported for convenience in UI runtime imports. */
export { stripMnemonicMarkers } from './mnemonics.js';
