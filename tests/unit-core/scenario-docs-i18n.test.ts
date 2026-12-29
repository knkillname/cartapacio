import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { nodeTsArgs } from '../helpers/tsx.js';
import { parsePoCatalog } from '../../src/core/i18n/index.js';

const ROOT = process.cwd();
const temps: string[] = [];

function tempDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function readRepo(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

const validCatalog = `msgid ""
msgstr ""
"Language: es\\n"
"Content-Type: text/plain; charset=UTF-8\\n"
"Plural-Forms: nplurals=2; plural=(n != 1);\\n"

msgid "Cartapacio"
msgstr "Cartapacio"
`;

function createI18nFixture(label: string): {
  root: string;
  script: string;
  catalog: string;
  pot: string;
  potfiles: string;
} {
  const root = tempDir(label);
  mkdirSync(join(root, 'scripts', 'i18n'), { recursive: true });
  mkdirSync(join(root, 'packaging'));
  mkdirSync(join(root, 'install'));
  mkdirSync(join(root, 'po', 'es', 'LC_MESSAGES'), { recursive: true });
  const script = join(root, 'scripts', 'i18n', 'i18n.ts');
  copyFileSync(join(ROOT, 'scripts', 'i18n', 'i18n.ts'), script);
  const potfiles = join(root, 'po', 'POTFILES');
  writeFileSync(
    potfiles,
    'install/install-linux.sh\npackaging/io.github.cartapacio.Cartapacio.desktop.in\n'
  );
  writeFileSync(join(root, 'install', 'install-linux.sh'), '#!/bin/sh\nexit 0\n');
  writeFileSync(
    join(root, 'packaging', 'io.github.cartapacio.Cartapacio.desktop.in'),
    '[Desktop Entry]\nName=Cartapacio\nComment=Calm notebook\nKeywords=notes;markdown;\nExec=cartapacio %f\nMimeType=inode/directory;\n'
  );
  const pot = join(root, 'po', 'cartapacio.pot');
  writeFileSync(
    pot,
    `msgid ""
msgstr ""
"Content-Type: text/plain; charset=UTF-8\\n"

msgid "Cartapacio"
msgstr ""

msgid "Calm notebook"
msgstr ""

msgid "notes;markdown;"
msgstr ""
`
  );
  writeFileSync(join(root, 'po', 'LINGUAS'), 'es\n');
  const catalog = join(root, 'po', 'es', 'LC_MESSAGES', 'cartapacio.po');
  writeFileSync(catalog, validCatalog);
  return { root, script, catalog, pot, potfiles };
}

function runI18nScript(script: string, cwd: string, args: string[] = ['check']) {
  return spawnSync(process.execPath, nodeTsArgs(script, args), {
    cwd,
    encoding: 'utf8'
  });
}

describe('internationalization scenarios', () => {
  it('keeps the English desktop entry values available alongside localized metadata', () => {
    const out = join(tempDir('desktop-i18n'), 'Cartapacio.desktop');
    const result = spawnSync(
      process.execPath,
      nodeTsArgs('scripts/i18n/i18n.ts', ['desktop', out]),
      {
        cwd: ROOT,
        encoding: 'utf8'
      }
    );
    expect(result.status, result.stderr).toBe(0);
    const desktop = readFileSync(out, 'utf8');
    expect(desktop).toContain('Name=Cartapacio');
    expect(desktop).toContain('Comment=Personal desktop wiki for local Markdown pages');
    expect(desktop).toContain('Keywords=notes;markdown;wiki;notebook;journal;');
    expect(desktop).toContain('Exec=cartapacio %f');
    expect(desktop).toContain('MimeType=inode/directory;');
    for (const locale of ['es', 'fr', 'de', 'pt_BR', 'it']) {
      expect(desktop, locale).toContain(`Name[${locale}]=`);
      expect(desktop, locale).toContain(`Comment[${locale}]=`);
      expect(desktop, locale).toContain(`Keywords[${locale}]=`);
    }
  });

  it('rejects malformed gettext syntax and invalid catalog format with the offending catalog', () => {
    const baseline = createI18nFixture('i18n-invalid');
    const baselineResult = runI18nScript(baseline.script, baseline.root);
    expect(baselineResult.status, baselineResult.stderr).toBe(0);
    expect(baselineResult.stdout).toContain('Translation catalogs OK');

    writeFileSync(baseline.catalog, 'msgid "Cartapacio"\nmsgstr "unterminated\n');
    const malformed = runI18nScript(baseline.script, baseline.root);
    expect(malformed.status).not.toBe(0);
    expect(malformed.stderr).toContain('Invalid PO string');

    writeFileSync(
      baseline.catalog,
      `${validCatalog}
#, c-format
msgid "Hello %1$s"
msgstr "Hola %2$s"
`
    );
    const badFormat = runI18nScript(baseline.script, baseline.root);
    expect(badFormat.status).not.toBe(0);
    expect(badFormat.stderr.replaceAll('\\', '/')).toContain('po/es/LC_MESSAGES/cartapacio.po');
  });

  it('rejects a stale template when translatable source strings changed', () => {
    const fixture = createI18nFixture('i18n-stale');
    writeFileSync(
      fixture.potfiles,
      'install/install-linux.sh\npackaging/io.github.cartapacio.Cartapacio.desktop.in\nsrc/stale.ts\n'
    );
    mkdirSync(join(fixture.root, 'src'));
    writeFileSync(
      join(fixture.root, 'src', 'stale.ts'),
      "export const message = t('Fresh untranslated string');\n"
    );
    const result = runI18nScript(fixture.script, fixture.root);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Stale template');
    expect(result.stderr).toContain('Fresh untranslated string');
  });

  it('enforces required catalog language, UTF-8 content type, and plural headers', () => {
    const fixture = createI18nFixture('i18n-headers');
    const badVariants: [string, string][] = [
      [validCatalog.replace('"Language: es\\n"', '"Language: fr\\n"'), 'Language header mismatch'],
      [
        validCatalog.replace(
          'Content-Type: text/plain; charset=UTF-8',
          'Content-Type: text/plain; charset=ISO-8859-1'
        ),
        'Content-Type must declare UTF-8'
      ],
      [
        validCatalog.replace(
          'Plural-Forms: nplurals=2; plural=(n != 1);',
          'Plural-Forms: nonsense'
        ),
        'invalid or missing Plural-Forms'
      ]
    ];
    for (const [catalogText, expected] of badVariants) {
      writeFileSync(fixture.catalog, catalogText);
      const result = runI18nScript(fixture.script, fixture.root);
      expect(result.status, expected).not.toBe(0);
      expect(result.stderr, expected).toContain('es:');
      expect(result.stderr, expected).toContain(expected);
    }
  });

  it('documents glossary terminology, definitions, and do-not-translate guidance consistently', () => {
    const glossary = readRepo('docs/development/translation-glossary.md');
    expect(glossary).toContain(
      '| English source term | Spanish (`es`) | French (`fr`) | German (`de`) | Brazilian Portuguese (`pt_BR`) | Italian (`it`) |'
    );
    const requiredTerms = [
      'Notebook',
      'Page',
      'Read view',
      'Edit view',
      'Resource',
      'Capability',
      'Plugin',
      'Task',
      'Journal',
      'Properties',
      'Table of Contents',
      'Page Information'
    ];
    for (const term of requiredTerms) {
      const row = glossary.split('\n').find((line) => line.startsWith(`| ${term} |`));
      expect(row, term).toBeTruthy();
      const cells = (row ?? '')
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim());
      expect(cells, term).toHaveLength(6);
      for (const translation of cells.slice(1)) {
        expect(translation.length, term).toBeGreaterThan(0);
      }
    }
    expect(glossary).toContain('## Definitions and usage guidance');
    expect(glossary).toContain('## Do-not-translate guidance');
    expect(glossary).toContain('Product and format names: `Cartapacio`');
    expect(glossary).toContain('Placeholder tokens such as `%1$s`, `%2$d`');
    expect(glossary).toContain('Mnemonic markers');

    const expectedByLocale: Record<string, Record<string, string>> = {
      es: { Notebook: 'Cuaderno', Page: 'Página' },
      fr: { Notebook: 'Carnet', Page: 'Page' },
      de: { Notebook: 'Notizbuch', Page: 'Seite' },
      pt_BR: { Notebook: 'Caderno', Page: 'Página' },
      it: { Notebook: 'Taccuino', Page: 'Pagina' }
    };
    for (const [locale, expected] of Object.entries(expectedByLocale)) {
      const catalog = parsePoCatalog(readRepo(`po/${locale}/LC_MESSAGES/cartapacio.po`), locale);
      for (const [term, translation] of Object.entries(expected)) {
        const entry = catalog.entries.find((candidate) => candidate.msgid === term);
        expect(entry?.msgstr[0], `${locale} ${term}`).toBe(translation);
      }
    }
  });

  it('documents the pre-1.0 string freeze process', () => {
    const page = readRepo('docs/development/internationalization.md');
    const section = /## Pre-1\.0 string freeze\r?\n([\s\S]*?)(?=\r?\n## )/u.exec(page)?.[1] ?? '';
    expect(section).toContain('Finish planned UI');
    expect(section).toContain('scripts/i18n/i18n.sh extract');
    expect(section).toContain('msgmerge');
    expect(section).toContain('po/cartapacio.pot');
    expect(section).toContain('Announce the string freeze');
    expect(section).toContain('After the freeze');
    expect(section).toContain('exception process');
    expect(section).toContain('Record the exception in the release notes');
  });

  it('documents the collaborative translation workflow and source-only catalog policy', () => {
    const page = readRepo('docs/development/internationalization.md');
    expect(page).toContain('scripts/i18n/i18n.sh extract');
    expect(page).toContain('msgmerge --update --backup=none');
    const section =
      /## Collaborative translation workflow\r?\n([\s\S]*?)(?=\r?\n## )/u.exec(page)?.[1] ?? '';
    expect(section).toContain('Weblate');
    expect(section).toContain('credentials');
    expect(section).toContain('msgmerge');
    expect(section).toContain('Keep compiled `.mo`/`.json` catalogs');
    expect(section).toContain('out of version control');
    expect(section).toContain('Development compiles them under `target/locale`');
    expect(section).toContain('release packaging compiles shipped locales into staging');
    expect(page).toContain('Only text translation sources are versioned in the repository');
  });
});
