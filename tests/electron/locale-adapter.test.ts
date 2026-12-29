import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  loadCatalogFromDirectory,
  loadHostLocale,
  localeCandidatesFromElectron,
  resolveLocaleDirectory
} from '../../src/electron/main/adapters/locale.js';

const temps: string[] = [];
function tempDir(label = 'locale'): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function catalogJson(locale: string, translation: string): string {
  return JSON.stringify({
    locale,
    headers: {
      Language: locale,
      'Content-Type': 'text/plain; charset=UTF-8',
      'Plural-Forms': 'nplurals=2; plural=(n != 1);'
    },
    entries: [
      { msgid: 'Search Pages', msgstr: [translation] },
      { msgid: 'One page', msgidPlural: '%d pages', msgstr: ['Una página', '%d páginas'] }
    ]
  });
}

describe('host locale directory resolution and catalog loading', () => {
  it('honors CARTAPACIO_LOCALEDIR first and loads compiled JSON catalogs', () => {
    const base = tempDir();
    const explicit = join(base, 'explicit');
    mkdirSync(explicit);
    writeFileSync(join(explicit, 'cartapacio.es.json'), catalogJson('es', 'Buscar catálogo'));
    const directory = resolveLocaleDirectory({
      env: { CARTAPACIO_LOCALEDIR: explicit },
      cwd: base,
      platform: 'linux'
    });
    expect(directory).toBe(explicit);
    const loaded = loadHostLocale({
      env: {
        CARTAPACIO_LOCALEDIR: explicit,
        LANGUAGE: 'fr:es',
        LANG: 'fr_FR.UTF-8'
      },
      cwd: base,
      platform: 'linux'
    });
    expect(loaded.locale).toBe('es');
    expect(loaded.directory).toBe(explicit);
    expect(loaded.preferred).toEqual(['fr', 'es', 'fr_FR']);
    expect(loaded.i18n.t('Search Pages')).toBe('Buscar catálogo');
    expect(loaded.i18n.tnf('One page', '%d pages', 3)).toBe('3 páginas');
    expect(loaded.catalog?.locale).toBe('es');
  });

  it('falls back to development, packaged resources, installed paths, and English safely', () => {
    const cwd = tempDir('dev');
    expect(resolveLocaleDirectory({ env: {}, cwd, platform: 'linux' })).toBeNull();
    const devLocale = join(cwd, 'target', 'locale');
    mkdirSync(devLocale, { recursive: true });
    expect(resolveLocaleDirectory({ env: {}, cwd, platform: 'linux' })).toBe(devLocale);

    const resources = join(tempDir('resources'), 'resources');
    mkdirSync(join(resources, 'locale'), { recursive: true });
    expect(
      resolveLocaleDirectory({
        env: {},
        platform: 'darwin',
        isPackaged: true,
        resourcesPath: resources
      })
    ).toBe(join(resources, 'locale'));

    const installedBase = tempDir('installed');
    const execDir = join(installedBase, 'bin');
    mkdirSync(execDir, { recursive: true });
    mkdirSync(join(installedBase, 'share', 'locale'), { recursive: true });
    expect(
      resolveLocaleDirectory({
        env: {},
        platform: 'linux',
        isPackaged: true,
        execPath: join(execDir, 'cartapacio')
      })
    ).toBe(join(installedBase, 'share', 'locale'));

    const missing = loadHostLocale({
      env: { CARTAPACIO_LOCALEDIR: join(cwd, 'missing'), LANGUAGE: 'xx' },
      cwd,
      platform: 'linux'
    });
    expect(missing.catalog).toBeNull();
    expect(missing.locale).toBe('en');
    expect(missing.i18n.t('Search Pages')).toBe('Search Pages');

    const malformedDir = join(cwd, 'malformed');
    mkdirSync(malformedDir);
    writeFileSync(join(malformedDir, 'cartapacio.de.json'), '{not json');
    expect(loadCatalogFromDirectory(malformedDir, 'de')).toBeNull();
    const malformed = loadHostLocale({
      env: { CARTAPACIO_LOCALEDIR: malformedDir, LANGUAGE: 'de' },
      cwd,
      platform: 'linux'
    });
    expect(malformed.i18n.t('Search Pages')).toBe('Search Pages');
    expect(malformed.locale).toBe('en');
  });

  it('resolves packaged macOS resources from injected Electron locale values without LANG', () => {
    const resources = join(tempDir('mac-resources'), 'Contents', 'Resources');
    const localeDir = join(resources, 'locale');
    mkdirSync(localeDir, { recursive: true });
    writeFileSync(join(localeDir, 'cartapacio.es.json'), catalogJson('es', 'ES'));
    writeFileSync(join(localeDir, 'cartapacio.fr.json'), catalogJson('fr', 'FR'));
    expect(
      localeCandidatesFromElectron({
        appLocale: 'es-ES',
        preferredLanguages: ['fr-FR', 'es-ES', 'en-US']
      })
    ).toEqual(['fr_FR', 'fr', 'es_ES', 'es']);

    const loaded = loadHostLocale({
      env: {},
      platform: 'darwin',
      isPackaged: true,
      resourcesPath: resources,
      appLocale: 'es-ES',
      preferredLanguages: ['es-MX', 'en-US']
    });
    expect(loaded.directory).toBe(localeDir);
    expect(loaded.locale).toBe('es');
    expect(loaded.preferred).toEqual(['es_MX', 'es', 'es_ES']);
    expect(loaded.i18n.t('Search Pages')).toBe('ES');

    const viaFallback = loadHostLocale({
      env: { LANGUAGE: 'it_IT' },
      platform: 'darwin',
      isPackaged: true,
      resourcesPath: resources,
      appLocale: 'es-ES',
      preferredLanguages: ['fr-FR']
    });
    expect(viaFallback.locale).toBe('fr');
    expect(viaFallback.preferred).toEqual(['it_IT', 'it', 'fr_FR', 'fr', 'es_ES', 'es']);
  });

  it('resolves packaged Windows resources from injected Electron locale values without Unix variables', () => {
    const resources = join(tempDir('windows-resources'), 'resources');
    const localeDir = join(resources, 'locale');
    mkdirSync(localeDir, { recursive: true });
    writeFileSync(join(localeDir, 'cartapacio.es.json'), catalogJson('es', 'ES'));
    const loaded = loadHostLocale({
      env: {},
      platform: 'win32',
      isPackaged: true,
      resourcesPath: resources,
      appLocale: 'es-MX',
      preferredLanguages: ['es-MX', 'en-US']
    });
    expect(loaded.directory).toBe(localeDir);
    expect(loaded.locale).toBe('es');
    expect(loaded.preferred).toEqual(['es_MX', 'es']);
    expect(loaded.i18n.t('Search Pages')).toBe('ES');
  });

  it('prefers LANGUAGE, then LC_ALL, LC_MESSAGES, and LANG locale candidates', () => {
    const base = tempDir();
    const directory = join(base, 'locale');
    mkdirSync(directory);
    writeFileSync(join(directory, 'cartapacio.es.json'), catalogJson('es', 'ES'));
    writeFileSync(join(directory, 'cartapacio.it.json'), catalogJson('it', 'IT'));
    writeFileSync(join(directory, 'cartapacio.fr.json'), catalogJson('fr', 'FR'));

    const fromAll = loadHostLocale({
      env: {
        CARTAPACIO_LOCALEDIR: directory,
        LANGUAGE: 'it_IT:fr',
        LC_ALL: 'fr_FR.UTF-8',
        LC_MESSAGES: 'es_ES',
        LANG: 'de_DE.UTF-8'
      },
      platform: 'linux'
    });
    expect(fromAll.locale).toBe('it');
    expect(fromAll.i18n.t('Search Pages')).toBe('IT');

    const fromLang = loadHostLocale({
      env: { CARTAPACIO_LOCALEDIR: directory, LANG: 'es_ES.UTF-8' },
      platform: 'linux'
    });
    expect(fromLang.locale).toBe('es');
    expect(fromLang.preferred).toEqual(['es_ES', 'es']);
  });
});
