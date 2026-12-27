import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  allocateMnemonics,
  catalogForLocales,
  createI18n,
  explicitMnemonic,
  formatCalendarMonth,
  formatLocaleDateTime,
  formatLocaleFileSize,
  formatMessage,
  localeCandidates,
  localeCandidatesFromEnvironment,
  parseCatalogJson,
  parsePoCatalog,
  parsePluralForms,
  stripMnemonicMarkers,
  weekdayLabelsMonday
} from '../../src/core/i18n/index.js';

describe('i18n format, plurals, runtime, and mnemonics', () => {
  it('substitutes positional and sequential placeholders safely', () => {
    expect(formatMessage('Hello %s, %d files', ['Ada', 3])).toBe('Hello Ada, 3 files');
    expect(formatMessage('%2$s before %1$d', [7, 'x'])).toBe('x before 7');
    expect(formatMessage('100%% %1$s', ['ok'])).toBe('100% ok');
    expect(formatMessage('broken %q %', [])).toBe('broken %q %');
    expect(formatMessage('missing %2$s', ['a'])).toBe('missing %2$s');
  });

  it('evaluates gettext plural expressions including multi-category rules', () => {
    const two = parsePluralForms('nplurals=2; plural=(n != 1);');
    expect(two?.select(1)).toBe(0);
    expect(two?.select(0)).toBe(1);
    expect(two?.select(5)).toBe(1);
    const french = parsePluralForms('nplurals=2; plural=(n > 1);');
    expect(french?.select(0)).toBe(0);
    expect(french?.select(2)).toBe(1);
    const three = parsePluralForms('nplurals=3; plural=(n==1)?0:(n==2)?1:2;');
    expect([0, 1, 2, 3, 5].map((n) => three?.select(n))).toEqual([2, 0, 1, 2, 2]);
    expect(parsePluralForms('invalid')).toBeNull();
  });

  it('translates messages, plurals, and falls back to English source', () => {
    const i18n = createI18n({
      locale: 'es',
      headers: { 'Plural-Forms': 'nplurals=2; plural=(n != 1);' },
      entries: [
        { msgid: 'Open Notebook', msgstr: ['Abrir cuaderno'] },
        {
          msgid: 'One page',
          msgidPlural: '%d pages',
          msgstr: ['Una página', '%d páginas']
        }
      ]
    });
    expect(i18n.t('Open Notebook')).toBe('Abrir cuaderno');
    expect(i18n.t('Missing')).toBe('Missing');
    expect(i18n.t('Hello {name}', { name: 'Ada' })).toBe('Hello Ada');
    expect(i18n.tn('One page', '%d pages', 1)).toBe('Una página');
    expect(i18n.tn('One page', '%d pages', 3)).toBe('%d páginas');
    expect(i18n.tnf('One page', '%d pages', 3)).toBe('3 páginas');
    expect(i18n.tn('Only one', 'Many', 2)).toBe('Many');
    expect(i18n.tf('Total: %1$d', [4])).toBe('Total: 4');
    const empty = createI18n(null);
    expect(empty.locale).toBe('en');
    expect(empty.t('Hello')).toBe('Hello');
  });

  it('normalizes locale candidates and handles mnemonics without markers in accessible names', () => {
    expect(localeCandidates('pt_BR.UTF-8')).toEqual(['pt_BR', 'pt']);
    expect(localeCandidates('pt-BR:en_US:fr_FR.UTF-8')).toEqual(['pt_BR', 'pt', 'fr_FR', 'fr']);
    expect(localeCandidates('C')).toEqual([]);
    expect(stripMnemonicMarkers('_Open Notebook')).toBe('Open Notebook');
    expect(stripMnemonicMarkers('Tras_h')).toBe('Trash');
    expect(stripMnemonicMarkers('a__b')).toBe('a_b');
    expect(explicitMnemonic('Notebook _Settings')).toBe('s');
    expect(allocateMnemonics(['_Open Notebook', 'Open Recent', 'New Notebook', '123'])).toEqual([
      'o',
      'p',
      'n',
      null
    ]);
    const dup = allocateMnemonics(['_File', 'File', 'Folder']);
    expect(new Set(dup.filter((key) => key !== null)).size).toBe(
      dup.filter((key) => key !== null).length
    );
  });

  it('parses PO catalogs and compiled JSON catalogs with headers, plurals, contexts, and fuzzy skipping', () => {
    const sample = `msgid ""\nmsgstr ""\n"Language: es\\n"\n"Content-Type: text/plain; charset=UTF-8\\n"\n"Plural-Forms: nplurals=2; plural=(n != 1);\\n"\n\n# comment\nmsgid "Open Notebook"\nmsgstr "Abrir cuaderno"\n\n#, fuzzy\nmsgid "Fuzzy"\nmsgstr "Borrador"\n\nmsgctxt "menu"\nmsgid "Close"\nmsgstr "Cerrar menú"\n\nmsgid "One page"\nmsgid_plural "%d pages"\nmsgstr[0] "Una página"\nmsgstr[1] "%d páginas"\n\nmsgid ""\n"Multi "\n"line"\nmsgstr ""\n"Multi "\n"línea"\n`;
    const parsed = parsePoCatalog(sample, 'es');
    expect(parsed.headers.Language).toBe('es');
    expect(parsed.headers['Plural-Forms']).toContain('nplurals=2');
    expect(parsed.entries.find((entry) => entry.msgid === 'Open Notebook')?.msgstr[0]).toBe(
      'Abrir cuaderno'
    );
    expect(parsed.entries.some((entry) => entry.msgid === 'Fuzzy')).toBe(false);
    expect(parsed.entries.find((entry) => entry.msgctxt === 'menu')?.msgstr[0]).toBe('Cerrar menú');
    expect(parsed.entries.find((entry) => entry.msgid === 'Multi line')?.msgstr[0]).toBe(
      'Multi línea'
    );
    const ctx = createI18n(parsed);
    expect(ctx.t('One page')).toBe('Una página');
    expect(ctx.tn('One page', '%d pages', 2)).toBe('%d páginas');
    const json = parseCatalogJson(parsed);
    expect(json?.entries.length).toBe(parsed.entries.length);
    expect(parseCatalogJson({ locale: 'es', entries: [{ msgid: 1 }] })).toBeNull();
    expect(parseCatalogJson(null)).toBeNull();

    const realText = readFileSync('po/es/LC_MESSAGES/cartapacio.po', 'utf8');
    const real = parsePoCatalog(realText, 'es');
    expect(real.entries.length).toBeGreaterThan(100);
    expect(createI18n(real).t('Search Pages')).toBe('Buscar páginas');
  });

  it('formats calendar headings, weekdays, timestamps, and file sizes with locale-aware APIs', () => {
    expect(formatCalendarMonth(2026, 12, 'es')).toContain('diciembre');
    expect(formatCalendarMonth(2026, 12, 'en')).toContain('December');
    const frenchDays = weekdayLabelsMonday('fr');
    expect(frenchDays).toHaveLength(7);
    expect(frenchDays[0]).toContain('lun');
    expect(frenchDays[0]).not.toBe('Mon');
    expect(
      formatLocaleDateTime('2026-12-26T12:30:00Z', 'en', { dateStyle: 'medium', timeZone: 'UTC' })
    ).toContain('2026');
    expect(formatLocaleDateTime('not-a-date', 'en')).toBe('not-a-date');
    expect(formatLocaleFileSize(1536, 'de')).toMatch(/1,5/);
    expect(formatLocaleFileSize(1536, 'en')).toMatch(/1\.5/);
    expect(formatLocaleFileSize(12, 'es')).toMatch(/12/);
    expect(formatLocaleFileSize(-5, 'en')).toMatch(/^0/);
  });

  it('selects catalogs by raw locale lists and environment precedence', () => {
    const es = parsePoCatalog('msgid "A"\nmsgstr "ES"\n', 'es');
    const fr = parsePoCatalog('msgid "A"\nmsgstr "FR"\n', 'fr');
    const catalogs = { es, fr };
    expect(catalogForLocales(catalogs, ['pt_BR', 'fr_FR.UTF-8'])).toBe(fr);
    expect(catalogForLocales(catalogs, ['en_US', 'xx'])).toBeNull();
    expect(catalogForLocales(catalogs, ['es_ES'])).toBe(es);
    expect(
      localeCandidatesFromEnvironment({
        LANGUAGE: 'de:fr_FR',
        LC_ALL: 'es_ES.UTF-8',
        LC_MESSAGES: 'it_IT',
        LANG: 'pt_BR.UTF-8'
      })
    ).toEqual(['de', 'fr_FR', 'fr', 'es_ES', 'es', 'it_IT', 'it', 'pt_BR', 'pt']);
    expect(localeCandidatesFromEnvironment({ LANG: 'en_US.UTF-8' })).toEqual([]);
  });
});
