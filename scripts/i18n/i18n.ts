#!/usr/bin/env node
/**
 * GNU gettext catalog tooling for Cartapacio.
 * Commands: check (default), extract [out], compile [outDir], compile-json [outDir], desktop [outFile].
 * Source `.po` files remain canonical; compiled `.mo` and generated desktop
 * files are written only to ignored output directories.
 */

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

type PoTarget = 'msgid' | 'msgid_plural' | 'msgctxt' | 'msgstr' | number;

interface PoEntry {
  msgctxt?: string;
  msgid: string;
  msgidPlural?: string;
  msgstr: string[];
  fuzzy: boolean;
}

interface MutablePoEntry extends PoEntry {
  target?: PoTarget;
}

interface ParsedPo {
  headers: Record<string, string>;
  entries: PoEntry[];
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PO_DIR = join(ROOT, 'po');
const POT = join(PO_DIR, 'cartapacio.pot');
const POTFILES = join(PO_DIR, 'POTFILES');
const DESKTOP_TEMPLATE = join(ROOT, 'packaging', 'io.github.cartapacio.Cartapacio.desktop.in');

/** Unquote one PO string literal. */
function poString(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith('"') || !trimmed.endsWith('"'))
    throw new Error(`Invalid PO string: ${text}`);
  const value: unknown = JSON.parse(trimmed);
  if (typeof value !== 'string') throw new Error(`Invalid PO string: ${text}`);
  return value;
}

/** Parse a PO catalog into headers and entries. */
function parsePo(text: string): ParsedPo {
  const lines = text.split(/\r?\n/);
  const entries: PoEntry[] = [];
  let current: MutablePoEntry | null = null;
  let headerText = '';
  const flush = (): void => {
    if (!current) return;
    const entry: PoEntry = {
      msgid: current.msgid,
      msgstr: current.msgstr,
      fuzzy: current.fuzzy,
      ...(current.msgctxt !== undefined ? { msgctxt: current.msgctxt } : {}),
      ...(current.msgidPlural !== undefined ? { msgidPlural: current.msgidPlural } : {})
    };
    if (entry.msgid === '') {
      headerText = entry.msgstr[0] ?? '';
    } else {
      entries.push(entry);
    }
    current = null;
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (line === '') {
      flush();
      continue;
    }
    if (line.startsWith('#')) {
      if (line.startsWith('#,') && line.includes('fuzzy')) {
        current = current ?? { msgid: '', msgstr: [''], fuzzy: false };
        current.fuzzy = true;
      }
      continue;
    }
    if (line.startsWith('msgctxt ')) {
      flush();
      current = { msgctxt: poString(line.slice(8)), msgid: '', msgstr: [''], fuzzy: false };
    } else if (line.startsWith('msgid_plural ')) {
      if (!current) throw new Error('PO plural line without entry');
      current.msgidPlural = poString(line.slice(13));
    } else if (line.startsWith('msgid ')) {
      if (current && current.msgid !== '') flush();
      current = current ?? { msgid: '', msgstr: [''], fuzzy: false };
      current.msgid = poString(line.slice(6));
    } else if (/^msgstr\[\d+\]\s/u.test(line)) {
      const match = /^msgstr\[(\d+)\]\s+(.*)$/u.exec(line);
      if (!match) throw new Error(`Unrecognized PO line: ${line}`);
      current = current ?? { msgid: '', msgstr: [''], fuzzy: false };
      const index = Number(match[1]);
      current.msgstr[index] = poString(match[2] ?? '');
    } else if (line.startsWith('msgstr ')) {
      current = current ?? { msgid: '', msgstr: [''], fuzzy: false };
      current.msgstr[0] = poString(line.slice(7));
    } else if (line.startsWith('"')) {
      const value = poString(line);
      if (!current) throw new Error('PO continuation without entry');
      if (current.target === 'msgid_plural')
        current.msgidPlural = (current.msgidPlural ?? '') + value;
      else if (current.target === 'msgid') current.msgid += value;
      else if (current.target === 'msgctxt') current.msgctxt = (current.msgctxt ?? '') + value;
      else if (typeof current.target === 'number') {
        current.msgstr[current.target] = (current.msgstr[current.target] ?? '') + value;
      } else current.msgstr[0] = (current.msgstr[0] ?? '') + value;
      continue;
    } else {
      throw new Error(`Unrecognized PO line: ${line}`);
    }
    const pluralMatch = /^msgstr\[(\d+)\]/u.exec(line);
    const target: PoTarget = pluralMatch
      ? Number(pluralMatch[1])
      : line.startsWith('msgid_plural')
        ? 'msgid_plural'
        : line.startsWith('msgid')
          ? 'msgid'
          : line.startsWith('msgctxt')
            ? 'msgctxt'
            : 'msgstr';
    if (current) current.target = target;
  }
  flush();
  const headers: Record<string, string> = {};
  for (const line of headerText.split('\n')) {
    const colon = line.indexOf(':');
    if (colon > 0) headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return { headers, entries };
}

/** Collect shipped locales from po/LINGUAS. */
function shippedLocales(): string[] {
  return readFileSync(join(PO_DIR, 'LINGUAS'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

/** Validate a parsed catalog's headers and message completeness. */
function validateCatalog(locale: string, parsed: ParsedPo): string[] {
  const errors: string[] = [];
  const language = parsed.headers.Language;
  if (language !== locale)
    errors.push(`${locale}: Language header mismatch (${language ?? 'missing'})`);
  const contentType = parsed.headers['Content-Type'] ?? '';
  if (!/charset\s*=\s*UTF-8/iu.test(contentType))
    errors.push(`${locale}: Content-Type must declare UTF-8`);
  const plural = parsed.headers['Plural-Forms'] ?? '';
  const npluralsMatch = /nplurals\s*=\s*(\d+)/u.exec(plural);
  if (!npluralsMatch || !/plural\s*=/u.test(plural)) {
    errors.push(`${locale}: invalid or missing Plural-Forms`);
  }
  const nplurals = npluralsMatch ? Number(npluralsMatch[1]) : 2;
  for (const entry of parsed.entries) {
    if (entry.fuzzy) errors.push(`${locale}: fuzzy message ${JSON.stringify(entry.msgid)}`);
    if (entry.msgidPlural !== undefined) {
      if (entry.msgstr.length < nplurals || entry.msgstr.slice(0, nplurals).some((s) => s === '')) {
        errors.push(
          `${locale}: plural message ${JSON.stringify(entry.msgid)} missing plural forms`
        );
      }
    } else if (!entry.msgstr[0]) {
      errors.push(`${locale}: untranslated message ${JSON.stringify(entry.msgid)}`);
    }
  }
  return errors;
}

/** Read POTFILES non-comment entries. */
function potFiles(): string[] {
  if (!existsSync(POTFILES)) throw new Error('po/POTFILES is missing');
  return readFileSync(POTFILES, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

/** Discover translatable msgids from listed source files. */
function discoverStrings(files: readonly string[]): Map<string, string[]> {
  const discovered = new Map<string, string[]>();
  const add = (msgid: string, source: string): void => {
    if (!msgid) return;
    const list = discovered.get(msgid) ?? [];
    if (!list.includes(source)) list.push(source);
    discovered.set(msgid, list);
  };
  for (const file of files) {
    const full = join(ROOT, file);
    if (!existsSync(full)) throw new Error(`POTFILES entry does not exist: ${file}`);
    const text = readFileSync(full, 'utf8');
    if (file.endsWith('.ts') || file.endsWith('.vue')) {
      for (const match of text.matchAll(/\b(?:t|tn|tf|tnf)\(\s*['"]([^'"]+)['"]/g)) {
        const msgid = match[1];
        if (msgid !== undefined) add(msgid, file);
      }
      if (file === 'src/core/features/registry.ts') {
        for (const match of text.matchAll(/\b(?:label|description):\s*'([^']+)'/g)) {
          const msgid = match[1];
          if (msgid !== undefined) add(msgid, file);
        }
        for (const match of text.matchAll(/\b(?:label|description):\s*"([^"]+)"/g)) {
          const msgid = match[1];
          if (msgid !== undefined) add(msgid, file);
        }
      }
    } else if (file.endsWith('.sh')) {
      for (const msgid of shellTranslateStrings(text)) {
        add(msgid, file);
      }
    } else if (file.endsWith('.desktop.in')) {
      for (const line of text.split('\n')) {
        const field = /^(Name|Comment|Keywords)=(.*)$/u.exec(line.trim());
        if (field?.[2] !== undefined) add(field[2], file);
      }
    }
  }
  return discovered;
}

/** Run msgfmt and fail on non-zero status. */
function msgfmt(args: readonly string[]): void {
  const result = spawnSync('msgfmt', args, { cwd: ROOT, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || `msgfmt failed: ${args.join(' ')}`);
}

/** Collect repository files for source-only checks. */
function walkRepo(dir: string, output: string[] = []): string[] {
  const skip = new Set([
    'node_modules',
    'out',
    'dist',
    'target',
    'tmp',
    '.git',
    'docs',
    'po',
    'openspec'
  ]);
  for (const entry of readdirSync(dir)) {
    if (skip.has(entry)) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) walkRepo(full, output);
    else output.push(full);
  }
  return output;
}

/** Extract shell `translate "..."` / `translate '...'` string literals, including multi-line quotes. */
function shellTranslateStrings(text: string): string[] {
  const results: string[] = [];
  const expression = /\btranslate(?:_format)?\s+/g;
  while (expression.exec(text)) {
    let index = expression.lastIndex;
    while (index < text.length && /\s/.test(text[index] ?? '')) index += 1;
    const quote = text[index];
    if (quote !== "'" && quote !== '"') continue;
    index += 1;
    let value = '';
    while (index < text.length) {
      const char = text[index];
      if (char === undefined) break;
      if (char === quote) break;
      if (quote === '"' && char === '\\') {
        const next = text[index + 1];
        if (next === '\n') {
          index += 2;
          continue;
        }
        if (next === '$' || next === '`' || next === '"' || next === '\\') {
          value += next;
          index += 2;
          continue;
        }
        value += char + (next ?? '');
        index += 2;
        continue;
      }
      value += char;
      index += 1;
    }
    if (/^\$|\$\{/u.test(value)) continue;
    results.push(value);
    expression.lastIndex = index + 1;
  }
  return results;
}

function commandCheck(): void {
  const files = potFiles();
  for (const required of [
    'install/install-linux.sh',
    'packaging/io.github.cartapacio.Cartapacio.desktop.in'
  ]) {
    if (!files.includes(required)) throw new Error(`POTFILES must include ${required}`);
  }
  for (const file of files) {
    if (!existsSync(join(ROOT, file))) throw new Error(`POTFILES entry does not exist: ${file}`);
  }
  if (!existsSync(POT)) throw new Error('po/cartapacio.pot is missing');
  const template = parsePo(readFileSync(POT, 'utf8'));
  const templateIds = new Set(template.entries.map((e) => e.msgid));
  for (const [msgid] of discoverStrings(files)) {
    if (!templateIds.has(msgid))
      throw new Error(`Stale template: missing msgid ${JSON.stringify(msgid)}`);
  }
  const locales = shippedLocales();
  if (locales.length === 0) throw new Error('po/LINGUAS lists no shipped locales');
  for (const locale of locales) {
    const file = join(PO_DIR, locale, 'LC_MESSAGES', 'cartapacio.po');
    if (!existsSync(file)) throw new Error(`Missing catalog: ${relative(ROOT, file)}`);
    const parsed = parsePo(readFileSync(file, 'utf8'));
    const errors = validateCatalog(locale, parsed);
    if (errors.length > 0) throw new Error(errors.join('\n'));
    msgfmt([
      '--check',
      '--check-format',
      '-o',
      process.platform === 'win32' ? 'NUL' : '/dev/null',
      file
    ]);
  }
  for (const file of walkRepo(ROOT)) {
    if (file.endsWith('.mo'))
      throw new Error(`Compiled catalog must not be committed: ${relative(ROOT, file)}`);
    if (file.endsWith('io.github.cartapacio.Cartapacio.desktop')) {
      throw new Error(`Generated desktop entry must not be committed: ${relative(ROOT, file)}`);
    }
  }
  console.log('Translation catalogs OK');
}

function commandExtract(): void {
  const files = potFiles();
  const discovered = discoverStrings(files);
  const template = parsePo(readFileSync(POT, 'utf8'));
  const existing = new Set(template.entries.map((e) => e.msgid));
  let appended = '';
  for (const [msgid, sources] of discovered) {
    if (existing.has(msgid)) continue;
    appended += `\n#: ${sources.join(' ')}\nmsgid ${JSON.stringify(msgid)}\nmsgstr ""\n`;
  }
  if (appended !== '') writeFileSync(POT, readFileSync(POT, 'utf8').trimEnd() + '\n' + appended);
  console.log(`Extracted ${discovered.size} strings (${appended === '' ? 0 : 'updated'})`);
}

function commandCompile(outDir = 'target/locale'): void {
  const out = resolve(ROOT, outDir);
  const locales = shippedLocales();
  mkdirSync(out, { recursive: true });
  for (const locale of locales) {
    const po = join(PO_DIR, locale, 'LC_MESSAGES', 'cartapacio.po');
    const localeDir = join(out, locale, 'LC_MESSAGES');
    mkdirSync(localeDir, { recursive: true });
    msgfmt(['-o', join(localeDir, 'cartapacio.mo'), po]);
    const parsed = parsePo(readFileSync(po, 'utf8'));
    writeFileSync(
      join(out, `cartapacio.${locale}.json`),
      JSON.stringify({ locale, ...parsed }) + '\n'
    );
  }
  console.log(`Compiled ${locales.length} locales into ${relative(ROOT, out)}`);
}

function commandCompileJson(outDir = 'target/locale'): void {
  const out = resolve(ROOT, outDir);
  const locales = shippedLocales();
  mkdirSync(out, { recursive: true });
  for (const locale of locales) {
    const po = join(PO_DIR, locale, 'LC_MESSAGES', 'cartapacio.po');
    const parsed = parsePo(readFileSync(po, 'utf8'));
    const errors = validateCatalog(locale, parsed);
    if (errors.length > 0) throw new Error(errors.join('\n'));
    writeFileSync(
      join(out, `cartapacio.${locale}.json`),
      JSON.stringify({ locale, ...parsed }) + '\n'
    );
  }
  console.log(`Compiled ${locales.length} JSON locale catalogs into ${relative(ROOT, out)}`);
}

function commandDesktop(outFile?: string): void {
  if (!outFile) throw new Error('desktop requires an output path');
  const out = resolve(ROOT, outFile);
  mkdirSync(dirname(out), { recursive: true });
  const staging = mkdtempSync(join(tmpdir(), 'cartapacio-desktop-'));
  try {
    const locales = shippedLocales();
    writeFileSync(join(staging, 'LINGUAS'), locales.join('\n') + '\n');
    for (const locale of locales) {
      copyFileSync(
        join(PO_DIR, locale, 'LC_MESSAGES', 'cartapacio.po'),
        join(staging, `${locale}.po`)
      );
    }
    msgfmt(['--desktop', `--template=${DESKTOP_TEMPLATE}`, '-d', staging, '-o', out]);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  console.log(`Generated desktop entry at ${relative(ROOT, out)}`);
}

const [command = 'check', arg] = process.argv.slice(2);
try {
  if (command === 'check') commandCheck();
  else if (command === 'extract') commandExtract();
  else if (command === 'compile') commandCompile(arg);
  else if (command === 'compile-json') commandCompileJson(arg);
  else if (command === 'desktop') commandDesktop(arg);
  else throw new Error(`Unknown command: ${command}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
