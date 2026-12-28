#!/usr/bin/env node
/**
 * GNU gettext catalog tooling for Cartapacio.
 * Commands: check (default), extract [out], compile [outDir], desktop [outFile].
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

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PO_DIR = join(ROOT, 'po');
const POT = join(PO_DIR, 'cartapacio.pot');
const POTFILES = join(PO_DIR, 'POTFILES');
const DESKTOP_TEMPLATE = join(ROOT, 'packaging', 'io.github.cartapacio.Cartapacio.desktop.in');

/** Unquote one PO string literal. */
function poString(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith('"') || !trimmed.endsWith('"'))
    throw new Error(`Invalid PO string: ${text}`);
  return JSON.parse(trimmed);
}

/** Parse a PO catalog into headers and entries. */
function parsePo(text) {
  const lines = text.split(/\r?\n/);
  const entries = [];
  let current = null;
  let headerText = '';
  const flush = () => {
    if (!current) return;
    if (current.msgid === '') {
      headerText = current.msgstr[0] ?? '';
    } else {
      entries.push(current);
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
      current.msgidPlural = poString(line.slice(13));
    } else if (line.startsWith('msgid ')) {
      if (current && current.msgid !== '') flush();
      current = current ?? { msgid: '', msgstr: [''], fuzzy: false };
      current.msgid = poString(line.slice(6));
    } else if (/^msgstr\[\d+\]\s/.test(line)) {
      const match = /^msgstr\[(\d+)\]\s+(.*)$/.exec(line);
      current = current ?? { msgid: '', msgstr: [''], fuzzy: false };
      const index = Number(match[1]);
      current.msgstr[index] = poString(match[2]);
    } else if (line.startsWith('msgstr ')) {
      current = current ?? { msgid: '', msgstr: [''], fuzzy: false };
      current.msgstr[0] = poString(line.slice(7));
    } else if (line.startsWith('"')) {
      const value = poString(line);
      if (!current) throw new Error('PO continuation without entry');
      if (current._target === 'msgid_plural') current.msgidPlural += value;
      else if (current._target === 'msgid') current.msgid += value;
      else if (current._target === 'msgctxt') current.msgctxt += value;
      else if (typeof current._target === 'number') current.msgstr[current._target] += value;
      else current.msgstr[0] += value;
      continue;
    } else {
      throw new Error(`Unrecognized PO line: ${line}`);
    }
    const target = /^msgstr\[(\d+)\]/.exec(line)
      ? Number(/^msgstr\[(\d+)\]/.exec(line)[1])
      : line.startsWith('msgid_plural')
        ? 'msgid_plural'
        : line.startsWith('msgid')
          ? 'msgid'
          : line.startsWith('msgctxt')
            ? 'msgctxt'
            : 'msgstr';
    if (current) current._target = target;
  }
  flush();
  for (const entry of entries) delete entry._target;
  const headers = {};
  for (const line of headerText.split('\n')) {
    const colon = line.indexOf(':');
    if (colon > 0) headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return { headers, entries };
}

/** Collect shipped locales from po/LINGUAS. */
function shippedLocales() {
  return readFileSync(join(PO_DIR, 'LINGUAS'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

/** Validate a parsed catalog's headers and message completeness. */
function validateCatalog(locale, parsed) {
  const errors = [];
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
function potFiles() {
  if (!existsSync(POTFILES)) throw new Error('po/POTFILES is missing');
  return readFileSync(POTFILES, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

/** Discover translatable msgids from listed source files. */
function discoverStrings(files) {
  const discovered = new Map();
  const add = (msgid, source) => {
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
        add(match[1], file);
      }
      if (file === 'src/core/features/registry.ts') {
        for (const match of text.matchAll(/\b(?:label|description):\s*'([^']+)'/g)) {
          add(match[1], file);
        }
        for (const match of text.matchAll(/\b(?:label|description):\s*"([^"]+)"/g)) {
          add(match[1], file);
        }
      }
    } else if (file.endsWith('.sh')) {
      for (const msgid of shellTranslateStrings(text)) {
        add(msgid, file);
      }
    } else if (file.endsWith('.desktop.in')) {
      for (const line of text.split('\n')) {
        const field = /^(Name|Comment|Keywords)=(.*)$/.exec(line.trim());
        if (field) add(field[2], file);
      }
    }
  }
  return discovered;
}

/** Run msgfmt and fail on non-zero status. */
function msgfmt(args) {
  const result = spawnSync('msgfmt', args, { cwd: ROOT, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || `msgfmt failed: ${args.join(' ')}`);
}

/** Collect repository files for source-only checks. */
function walkRepo(dir, output = []) {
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
function shellTranslateStrings(text) {
  const results = [];
  const expression = /\btranslate(?:_format)?\s+/g;
  while (expression.exec(text)) {
    let index = expression.lastIndex;
    while (index < text.length && /\s/.test(text[index])) index += 1;
    const quote = text[index];
    if (quote !== "'" && quote !== '"') continue;
    index += 1;
    let value = '';
    while (index < text.length) {
      const char = text[index];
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
    if (/^\$|\$\{/.test(value)) continue;
    results.push(value);
    expression.lastIndex = index + 1;
  }
  return results;
}

function commandCheck() {
  const files = potFiles();
  for (const required of ['install.sh', 'packaging/io.github.cartapacio.Cartapacio.desktop.in']) {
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
    msgfmt(['--check', '--check-format', '-o', '/dev/null', file]);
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

function commandExtract() {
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

function commandCompile(outDir = 'target/locale') {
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

function commandDesktop(outFile) {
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
  else if (command === 'desktop') commandDesktop(arg);
  else throw new Error(`Unknown command: ${command}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
