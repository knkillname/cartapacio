/**
 * Versioned app state format for window geometry, last notebook/page, recent
 * notebooks, and Contents panel visibility. Current version is 2.
 */

import { decodePath, encodePath } from './codec.js';

/** Default window width in pixels when no saved state exists. */
export const DEFAULT_WIDTH = 1024;
/** Default window height in pixels when no saved state exists. */
export const DEFAULT_HEIGHT = 680;
/** Maximum number of recent notebooks retained. */
export const RECENT_NOTEBOOK_LIMIT = 8;

/** One remembered recent notebook and its last opened page. */
export interface RecentNotebook {
  /** Documented `root` property value. */
  root: string;
  /** Documented `lastPage` property value. */
  lastPage: string | null;
}

/** Persisted application state restored at startup. */
export interface AppState {
  /** Documented `lastNotebook` property value. */
  lastNotebook: string | null;
  /** Documented `windowWidth` property value. */
  windowWidth: number;
  /** Documented `windowHeight` property value. */
  windowHeight: number;
  /** Documented `maximized` property value. */
  maximized: boolean;
  /** Documented `tocOpen` property value. */
  tocOpen: boolean;
  /** Documented `recentNotebooks` property value. */
  recentNotebooks: RecentNotebook[];
}

/** Default state values. */
export function defaultAppState(): AppState {
  return {
    lastNotebook: null,
    windowWidth: DEFAULT_WIDTH,
    windowHeight: DEFAULT_HEIGHT,
    maximized: false,
    tocOpen: true,
    recentNotebooks: []
  };
}

/** Documented `parseDimension`. */
function parseDimension(value: string): number | null {
  if (!/^\d+$/u.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 320 && parsed <= 16384 ? parsed : null;
}

/** Documented `parseRecent`. */
function parseRecent(value: string): RecentNotebook | null {
  const bar = value.indexOf('|');
  if (bar < 0) return null;
  const rootRaw = value.slice(0, bar);
  const pageRaw = value.slice(bar + 1);
  if (rootRaw === '') return null;
  const root = decodePath(rootRaw);
  if (root === null) return null;
  const lastPage = pageRaw === '' ? null : decodePath(pageRaw);
  if (pageRaw !== '' && lastPage === null) return null;
  return { root, lastPage };
}

/** Parse state text; returns null when malformed/unsupported. */
export function parseAppState(contents: string): AppState | null {
  const state = defaultAppState();
  let version: string | null = null;
  for (const rawLine of contents.split('\n')) {
    if (rawLine.trim() === '') continue;
    const equals = rawLine.indexOf('=');
    if (equals < 0) return null;
    const key = rawLine.slice(0, equals);
    const value = rawLine.slice(equals + 1);
    switch (key) {
      case 'version':
        if (value !== '1' && value !== '2') return null;
        version = value;
        break;
      case 'last_notebook':
        if (value === '') state.lastNotebook = null;
        else {
          const decoded = decodePath(value);
          if (decoded === null) return null;
          state.lastNotebook = decoded;
        }
        break;
      case 'width': {
        const width = parseDimension(value);
        if (width === null) return null;
        state.windowWidth = width;
        break;
      }
      case 'height': {
        const height = parseDimension(value);
        if (height === null) return null;
        state.windowHeight = height;
        break;
      }
      case 'maximized':
        if (value !== 'true' && value !== 'false') return null;
        state.maximized = value === 'true';
        break;
      case 'toc_open':
        if (value !== 'true' && value !== 'false') return null;
        state.tocOpen = value === 'true';
        break;
      case 'recent': {
        const entry = parseRecent(value);
        if (entry) state.recentNotebooks.push(entry);
        break;
      }
      default:
        break;
    }
  }
  if (state.recentNotebooks.length > RECENT_NOTEBOOK_LIMIT) {
    state.recentNotebooks.length = RECENT_NOTEBOOK_LIMIT;
  }
  if (version !== '2' && state.recentNotebooks.length === 0 && state.lastNotebook !== null) {
    state.recentNotebooks.push({ root: state.lastNotebook, lastPage: null });
  }
  return state;
}

/** Load state text, returning defaults for missing/malformed text and pruning unavailable roots. */
export function loadAppState(
  contents: string | null,
  isDirectory: (root: string) => boolean = () => true
): AppState {
  if (contents === null) return defaultAppState();
  const state = parseAppState(contents) ?? defaultAppState();
  pruneMissingNotebooks(state, isDirectory);
  return state;
}

/** Serialize state in canonical version-2 form with percent-encoded paths. */
export function serializeAppState(state: AppState): string {
  const copy = cloneAppState(state);
  copy.recentNotebooks.length = Math.min(copy.recentNotebooks.length, RECENT_NOTEBOOK_LIMIT);
  const lines = [
    'version=2',
    `last_notebook=${copy.lastNotebook === null ? '' : encodePath(copy.lastNotebook)}`,
    `width=${copy.windowWidth}`,
    `height=${copy.windowHeight}`,
    `maximized=${copy.maximized}`,
    `toc_open=${copy.tocOpen}`
  ];
  for (const entry of copy.recentNotebooks) {
    const page = entry.lastPage === null ? '' : encodePath(entry.lastPage);
    lines.push(`recent=${encodePath(entry.root)}|${page}`);
  }
  return `${lines.join('\n')}\n`;
}

/** Deep copy state for immutable helpers. */
export function cloneAppState(state: AppState): AppState {
  return {
    ...state,
    recentNotebooks: state.recentNotebooks.map((entry) => ({ ...entry }))
  };
}

/** Record a notebook as most recent, preserving its remembered last page. */
export function recordRecentNotebook(state: AppState, root: string): void {
  const existing = state.recentNotebooks.find((entry) => entry.root === root);
  state.recentNotebooks = state.recentNotebooks.filter((entry) => entry.root !== root);
  state.recentNotebooks.unshift({ root, lastPage: existing?.lastPage ?? null });
  state.recentNotebooks.length = Math.min(state.recentNotebooks.length, RECENT_NOTEBOOK_LIMIT);
  state.lastNotebook = root;
}

/** Record the last open page for a notebook, creating its recent entry when needed. */
export function recordLastPage(state: AppState, root: string, relativePath: string): void {
  const entry = state.recentNotebooks.find((item) => item.root === root);
  if (entry) entry.lastPage = relativePath;
  else {
    state.recentNotebooks.unshift({ root, lastPage: relativePath });
    state.recentNotebooks.length = Math.min(state.recentNotebooks.length, RECENT_NOTEBOOK_LIMIT);
  }
  state.lastNotebook = root;
}

/** Return a notebook's remembered last page. */
export function lastPageFor(state: AppState, root: string): string | null {
  return state.recentNotebooks.find((entry) => entry.root === root)?.lastPage ?? null;
}

/** Remove recent entries whose roots are no longer available. */
export function pruneMissingNotebooks(
  state: AppState,
  isDirectory: (root: string) => boolean
): void {
  state.recentNotebooks = state.recentNotebooks.filter((entry) => isDirectory(entry.root));
}
