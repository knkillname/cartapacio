/** Host locale directory resolution, Electron/macOS preferences, and compiled catalog loading. */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  createI18n,
  localeCandidates,
  localeCandidatesFromEnvironment,
  parseCatalogJson,
  type I18n,
  type LocaleCatalog
} from '../../../core/i18n/index.js';

/** Locale-related environment passed by the process or tests. */
export interface LocaleEnvironment {
  LANGUAGE?: string | undefined;
  LC_ALL?: string | undefined;
  LC_MESSAGES?: string | undefined;
  LANG?: string | undefined;
  CARTAPACIO_LOCALEDIR?: string | undefined;
}

/** Options for resolving catalog directories and loading catalogs. */
export interface LocaleAdapterOptions {
  env?: LocaleEnvironment;
  platform?: NodeJS.Platform;
  cwd?: string;
  execPath?: string;
  resourcesPath?: string;
  isPackaged?: boolean;
  appLocale?: string;
  preferredLanguages?: readonly string[];
  directoryExists?: (path: string) => boolean;
  readTextFile?: (path: string) => string | null;
}

function defaultDirectoryExists(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function defaultReadTextFile(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

/** Resolve the compiled catalog directory honoring CARTAPACIO_LOCALEDIR first. */
export function resolveLocaleDirectory(options: LocaleAdapterOptions = {}): string | null {
  const env = options.env ?? process.env;
  const override = env.CARTAPACIO_LOCALEDIR?.trim();
  if (override) return resolve(override);
  const exists = options.directoryExists ?? defaultDirectoryExists;
  const candidates: string[] = [];
  const platform = options.platform ?? process.platform;
  if (options.isPackaged) {
    if (options.resourcesPath) candidates.push(join(options.resourcesPath, 'locale'));
    if (options.execPath) {
      candidates.push(join(dirname(options.execPath), '..', 'share', 'locale'));
    }
    if (platform === 'linux') candidates.push('/usr/share/locale');
  } else {
    const cwd = options.cwd ?? process.cwd();
    candidates.push(resolve(cwd, 'target/locale'));
    if (options.resourcesPath) candidates.push(join(options.resourcesPath, 'locale'));
  }
  for (const candidate of candidates) {
    if (exists(candidate)) return candidate;
  }
  return null;
}

/** Load one compiled JSON catalog for a locale from a catalog directory. */
export function loadCatalogFromDirectory(
  directory: string,
  locale: string,
  readTextFile: (path: string) => string | null = defaultReadTextFile
): LocaleCatalog | null {
  const candidates = [
    join(directory, `cartapacio.${locale}.json`),
    join(directory, locale, 'LC_MESSAGES', 'cartapacio.json')
  ];
  for (const path of candidates) {
    const text = readTextFile(path);
    if (text === null) continue;
    try {
      const parsed = parseCatalogJson(JSON.parse(text));
      if (parsed) return parsed;
    } catch {
      // malformed compiled catalog falls through to next candidate/fallback
    }
  }
  return null;
}

/** Resolved host localization state used by main native strings and renderer seed. */
export interface HostLocale {
  i18n: I18n;
  catalog: LocaleCatalog | null;
  directory: string | null;
  preferred: string[];
  locale: string;
}

/** Ordered catalog candidates from injected Electron/macOS locale values. */
export function localeCandidatesFromElectron(options: {
  appLocale?: string | undefined;
  preferredLanguages?: readonly string[] | undefined;
}): string[] {
  const result: string[] = [];
  const add = (raw: string | undefined): void => {
    if (!raw) return;
    for (const candidate of localeCandidates(raw)) {
      if (!result.includes(candidate)) result.push(candidate);
    }
  };
  for (const language of options.preferredLanguages ?? []) add(language);
  add(options.appLocale);
  return result;
}

/** Resolve preferred locales and catalog directory, falling back to English source strings. */
export function loadHostLocale(options: LocaleAdapterOptions = {}): HostLocale {
  const env = options.env ?? process.env;
  const preferred = localeCandidatesFromEnvironment(env);
  for (const candidate of localeCandidatesFromElectron(options)) {
    if (!preferred.includes(candidate)) preferred.push(candidate);
  }
  const directory = resolveLocaleDirectory(options);
  const readTextFile = options.readTextFile ?? defaultReadTextFile;
  let catalog: LocaleCatalog | null = null;
  if (directory) {
    for (const locale of preferred) {
      catalog = loadCatalogFromDirectory(directory, locale, readTextFile);
      if (catalog) break;
    }
  }
  const i18n = createI18n(catalog);
  return {
    i18n,
    catalog,
    directory,
    preferred,
    locale: i18n.locale
  };
}
