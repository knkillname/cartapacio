/**
 * Versioned app-wide preferences format stored outside notebooks.
 * Current format version is 2; legacy version-1 files migrate safely.
 */

import {
  defaultRequestedPreferences,
  isRequested,
  requestedPreferencesFromRecord,
  setRequested,
  type RequestedPreferences
} from '../features/preferences.js';

/** Current preferences format version. */
export const PREFERENCES_VERSION = '2';

/** All canonical color-theme identifiers. */
export const COLOR_THEME_IDS = [
  'automatic',
  'dracula',
  'github-dark',
  'github-light',
  'gruvbox-dark',
  'gruvbox-light',
  'idle-dark',
  'idle-new',
  'monokai',
  'one-dark',
  'one-light',
  'solarized-dark',
  'solarized-light',
  'zim-dark',
  'zim-light'
] as const;

/** Persisted app preferences combining color theme and requested feature states. */
export interface AppPreferences {
  /** Documented `colorTheme` property value. */
  colorTheme: string;
  /** Documented `requested` property value. */
  requested: RequestedPreferences;
}

/** Resolve a stored theme id including legacy aliases. */
export function resolveColorTheme(value: string): string | null {
  if (value === 'colorblind-safe') return 'automatic';
  if (value === 'idle-classic') return 'idle-new';
  return (COLOR_THEME_IDS as readonly string[]).includes(value) ? value : null;
}

/** Default preferences: Automatic theme and descriptor defaults. */
export function defaultAppPreferences(): AppPreferences {
  return { colorTheme: 'automatic', requested: defaultRequestedPreferences() };
}

/** Documented `parseBool`. */
function parseBool(value: string): boolean | null {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return null;
}

/** Parse preferences text; returns null for malformed values or unsupported versions. */
export function parseAppPreferences(contents: string): AppPreferences | null {
  let version: string | null = null;
  const entries: [string, string][] = [];
  for (const rawLine of contents.split('\n')) {
    const line = rawLine.trim();
    if (line === '') continue;
    const equals = line.indexOf('=');
    if (equals < 0) return null;
    const key = line.slice(0, equals).trim();
    const value = line.slice(equals + 1).trim();
    if (key === '' || /\s/u.test(key)) return null;
    if (key === 'version') version = value;
    else entries.push([key, value]);
  }
  if (version === null) return null;
  if (version === PREFERENCES_VERSION) {
    const record: Record<string, unknown> = {};
    let colorTheme = 'automatic';
    for (const [key, value] of entries) {
      if (key === 'color-theme') {
        const resolved = resolveColorTheme(value);
        if (resolved === null) return null;
        colorTheme = resolved;
      } else {
        const bool = parseBool(value);
        if (bool === null) return null;
        record[key] = bool;
      }
    }
    return { colorTheme, requested: requestedPreferencesFromRecord(record) };
  }
  if (version === '1') {
    const record: Record<string, unknown> = {};
    let theme: string | null = null;
    for (const [key, value] of entries) {
      if (key === 'appearance') {
        if (!['system', 'light', 'dark'].includes(value)) return null;
      } else if (key === 'reading-theme') {
        const resolved = resolveColorTheme(value);
        if (resolved === null) return null;
        theme = resolved;
      } else {
        const bool = parseBool(value);
        if (bool === null) return null;
        record[key] = bool;
      }
    }
    return {
      colorTheme: theme ?? 'automatic',
      requested: requestedPreferencesFromRecord(record)
    };
  }
  return null;
}

/** Load preferences text with fallback to defaults for malformed/missing content. */
export function loadAppPreferences(contents: string | null): AppPreferences {
  if (contents === null) return defaultAppPreferences();
  return parseAppPreferences(contents) ?? defaultAppPreferences();
}

/** Serialize preferences in canonical version-2 sorted-key form. */
export function serializeAppPreferences(preferences: AppPreferences): string {
  const lines = [`version=${PREFERENCES_VERSION}`, `color-theme=${preferences.colorTheme}`];
  const keys = Object.keys(preferences.requested.values).sort();
  for (const key of keys) {
    lines.push(`${key}=${isRequested(preferences.requested, key) ? 'true' : 'false'}`);
  }
  return `${lines.join('\n')}\n`;
}

/** Create requested preferences from a record for tests and adapters. */
export function preferencesFromRecord(record: Record<string, unknown>): RequestedPreferences {
  const preferences = defaultRequestedPreferences();
  for (const [key, value] of Object.entries(record)) {
    if (typeof value === 'boolean') setRequested(preferences, key, value);
  }
  return preferences;
}
