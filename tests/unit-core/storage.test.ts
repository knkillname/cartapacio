import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  decodeBytes,
  decodePath,
  encodeBytes,
  encodePath,
  loadAppPreferences,
  parseAppPreferences,
  parseAppState,
  parseRecoverySnapshot,
  parseTrashMeta,
  planTrashRestore,
  recoverySnapshotFileName,
  serializeAppPreferences,
  serializeAppState,
  serializeRecoverySnapshot,
  serializeTrashMeta,
  snapshotKey,
  recordLastPage,
  recordRecentNotebook,
  defaultAppState,
  loadAppState,
  RECENT_NOTEBOOK_LIMIT,
  type RecoverySnapshot
} from '../../src/core/storage/index.js';
import { defaultRequestedPreferences, setRequested } from '../../src/core/features/index.js';

const FIXTURES = join(process.cwd(), 'tests', 'fixtures');
const STORAGE = join(FIXTURES, 'storage');

describe('storage codec', () => {
  it('round-trips arbitrary bytes and paths', () => {
    const path = '/home/user/My Notebooks/a&b=c|d 100%';
    const encoded = encodePath(path);
    expect(encoded).not.toContain(' ');
    expect(decodePath(encoded)).toBe(path);
    const bytes = Uint8Array.from([0, 10, 61, 124, 255, 65, 47, 126]);
    expect(decodeBytes(encodeBytes(bytes))).toEqual(bytes);
    expect(decodeBytes('%2')).toBeNull();
    expect(decodeBytes('%ZZ')).toBeNull();
  });

  it('computes stable recovery keys and snapshot filenames', () => {
    const key = snapshotKey('/home/user/My Notebook', 'Projects/Plan.md');
    expect(key).toMatch(/^[0-9a-f]{32}$/u);
    expect(key).toBe(snapshotKey('/home/user/My Notebook', 'Projects/Plan.md'));
    expect(recoverySnapshotFileName('/home/user/My Notebook', 'Projects/Plan.md')).toBe(
      `${key}.snapshot`
    );
  });
});

describe('preferences format', () => {
  it('round-trips version 2 fixtures and serializes sorted keys', () => {
    const contents = readFileSync(join(STORAGE, 'preferences-v2.conf'), 'utf8');
    const parsed = parseAppPreferences(contents);
    expect(parsed).not.toBeNull();
    if (!parsed) return;
    expect(parsed.colorTheme).toBe('dracula');
    expect(parsed.requested.values.mermaid).toBe(false);
    expect(parsed.requested.values.tasksExplorer).toBeUndefined();
    expect(parsed.requested.values['tasks-explorer']).toBe(false);
    const serialized = serializeAppPreferences(parsed);
    expect(serialized).toContain('version=2\ncolor-theme=dracula\n');
    expect(parseAppPreferences(serialized)).toEqual(parsed);
  });

  it('migrates legacy v1 themes and aliases', () => {
    const v1 = readFileSync(join(STORAGE, 'preferences-v1.conf'), 'utf8');
    const loaded = parseAppPreferences(v1);
    expect(loaded?.colorTheme).toBe('idle-new');
    expect(loaded?.requested.values.toc).toBe(false);
    expect(parseAppPreferences('version=2\ncolor-theme=colorblind-safe\n')?.colorTheme).toBe(
      'automatic'
    );
    expect(
      parseAppPreferences('version=1\nappearance=light\nreading-theme=dracula\n')?.colorTheme
    ).toBe('dracula');
    expect(parseAppPreferences('version=1\nappearance=dark\n')?.colorTheme).toBe('automatic');
  });

  it('falls back safely for malformed/unknown preferences', () => {
    for (const bad of [
      'toc=true\n',
      'version=3\ntoc=true\n',
      'version=2\ncolor-theme=neon\n',
      'version=2\ntoc=maybe\n',
      'version=1\nappearance=neon\n',
      'version=2\nnot-a-line\n'
    ]) {
      expect(parseAppPreferences(bad), bad).toBeNull();
      expect(loadAppPreferences(bad).colorTheme).toBe('automatic');
    }
    const prefs = { colorTheme: 'monokai', requested: defaultRequestedPreferences() };
    setRequested(prefs.requested, 'toc', false);
    expect(loadAppPreferences(serializeAppPreferences(prefs)).colorTheme).toBe('monokai');
  });
});

describe('state format', () => {
  it('round-trips version 2 and prunes missing roots', () => {
    const v2 = readFileSync(join(STORAGE, 'state-v2.conf'), 'utf8');
    const state = parseAppState(v2);
    expect(state).not.toBeNull();
    if (!state) return;
    expect(state.lastNotebook).toBe('/home/user/My Notebooks/ideas & notes');
    expect(state.recentNotebooks[0]).toEqual({
      root: '/home/user/My Notebooks/ideas & notes',
      lastPage: 'Projects/Plan.md'
    });
    expect(state.tocOpen).toBe(false);
    expect(parseAppState(serializeAppState(state))).toEqual(state);
    const loaded = loadAppState(v2, (root) => root.includes('Notebooks'));
    expect(loaded.recentNotebooks).toHaveLength(1);
    expect(loadAppState(v2, () => false).recentNotebooks).toEqual([]);
  });

  it('migrates version 1 state and bounds recent entries', () => {
    const v1 = readFileSync(join(STORAGE, 'state-v1.conf'), 'utf8');
    const state = parseAppState(v1);
    expect(state).toMatchObject({
      lastNotebook: '/home/user/Notebook',
      windowWidth: 1200,
      windowHeight: 760,
      maximized: true,
      tocOpen: false,
      recentNotebooks: [{ root: '/home/user/Notebook', lastPage: null }]
    });
    const mutable = defaultAppState();
    for (let index = 0; index < 12; index += 1) recordRecentNotebook(mutable, `/n${index}`);
    expect(mutable.recentNotebooks).toHaveLength(RECENT_NOTEBOOK_LIMIT);
    expect(mutable.recentNotebooks[0]?.root).toBe('/n11');
    recordLastPage(mutable, '/n11', 'Page.md');
    expect(serializeAppState(mutable)).toContain('recent=/n11|Page.md');
  });

  it('falls back to defaults for malformed state', () => {
    for (const bad of [
      'width=oops\n',
      'version=9\nwidth=1024\n',
      'version=2\ntoc_open=maybe\n',
      'version=2\nwidth=5\n',
      'version=1\nlast_notebook=/x\nmaximized=true\n'
    ]) {
      if (bad.startsWith('version=1')) {
        expect(parseAppState(bad)?.recentNotebooks[0]?.root).toBe('/x');
      } else {
        expect(loadAppState(bad)).toEqual(defaultAppState());
      }
    }
  });
});

describe('recovery and trash formats', () => {
  it('parses and re-serializes the recovery fixture', () => {
    const bytes = new Uint8Array(readFileSync(join(STORAGE, 'recovery-v1.snapshot')));
    const snapshot = parseRecoverySnapshot(bytes);
    expect(snapshot).toMatchObject({
      notebookRoot: '/home/user/My Notebook',
      relativePath: 'Projects/Plan.md',
      draft: false,
      title: 'Recovered Title',
      capturedAt: '2026-12-19T10:00:00+00:00'
    });
    expect(snapshot?.body).toBe('Body with Unicode ñ 中\n---\nmime: x\nEnd');
    if (!snapshot) return;
    expect(parseRecoverySnapshot(serializeRecoverySnapshot(snapshot))).toEqual(snapshot);
    const truncated = bytes.slice(0, bytes.length - 2);
    expect(parseRecoverySnapshot(truncated)).toBeNull();
    const constructed: RecoverySnapshot = { ...snapshot, draft: true };
    expect(parseRecoverySnapshot(serializeRecoverySnapshot(constructed))?.draft).toBe(true);
  });

  it('parses and re-serializes trash metadata and plans collisions', () => {
    const contents = readFileSync(join(STORAGE, 'trash-entry', 'meta.conf'), 'utf8');
    const stored = parseTrashMeta(contents);
    expect(stored).not.toBeNull();
    if (!stored) return;
    expect(stored.entry).toMatchObject({
      kind: 'page',
      notebookRoot: '/home/user/Notebook',
      pageBase: 'Projects/Plan',
      resourcePath: null,
      label: 'Plan'
    });
    expect(stored.directories).toEqual(['Projects/Plan']);
    expect(stored.files).toEqual(['Projects/Plan.md', 'Projects/Plan/asset.txt']);
    expect(serializeTrashMeta(stored)).toBe(contents);
    expect(planTrashRestore(stored, (path) => path === 'Projects/Plan.md').conflicts).toEqual([
      'Projects/Plan.md'
    ]);
    expect(planTrashRestore(stored, () => false).conflicts).toEqual([]);
    expect(parseTrashMeta('version=1\nkind=page\n')).toBeNull();
  });
});
