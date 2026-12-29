import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRASH_RETENTION_TOKEN,
  NOTEBOOK_TRASH_DIR,
  NOTEBOOK_TRASH_ENTRIES_DIR,
  TRASH_RETENTION_CHECK_INTERVAL_MS,
  TRASH_RETENTION_DURATION_MS,
  TRASH_RETENTION_TOKENS,
  expiredTrashEntryIds,
  isTrashRetentionToken,
  notebookTrashEntryDir,
  parseTrashRetention
} from '../../src/core/storage/index.js';
import { SHELL_PLUGINS, pluginDescriptorFor } from '../../src/core/features/index.js';

const NOW = Date.parse('2026-12-29T12:00:00Z');
const iso = (msAgo: number): string => new Date(NOW - msAgo).toISOString();

describe('Trash retention policy', () => {
  it('exposes the six allowed tokens, 30d default, and 30-minute Nyquist cadence', () => {
    expect(TRASH_RETENTION_TOKENS).toEqual(['1h', '1d', '3d', '7d', '14d', '30d']);
    expect(DEFAULT_TRASH_RETENTION_TOKEN).toBe('30d');
    expect(TRASH_RETENTION_CHECK_INTERVAL_MS).toBe(30 * 60 * 1000);
    expect(isTrashRetentionToken('7d')).toBe(true);
    expect(isTrashRetentionToken('2d')).toBe(false);
    expect(parseTrashRetention(undefined)).toEqual({ value: null, invalid: false });
    expect(parseTrashRetention('1h')).toEqual({ value: '1h', invalid: false });
    expect(parseTrashRetention('0')).toEqual({ value: null, invalid: true });
  });

  it('expires only entries strictly older than each duration and ignores invalid timestamps', () => {
    const entries = [
      { id: 'old', deletedAt: iso(TRASH_RETENTION_DURATION_MS['1h'] + 1) },
      { id: 'edge', deletedAt: iso(TRASH_RETENTION_DURATION_MS['1h']) },
      { id: 'recent', deletedAt: iso(10) },
      { id: 'invalid', deletedAt: 'not-a-date' }
    ];
    expect(expiredTrashEntryIds(entries, '1h', NOW)).toEqual(['old']);
    for (const token of TRASH_RETENTION_TOKENS) {
      expect(
        expiredTrashEntryIds(
          [{ id: 'x', deletedAt: iso(TRASH_RETENTION_DURATION_MS[token] + 1) }],
          token,
          NOW
        )
      ).toEqual(['x']);
    }
    expect(expiredTrashEntryIds(entries, null, NOW)).toEqual([]);
    expect(expiredTrashEntryIds(entries, undefined, NOW)).toEqual([]);
    expect(expiredTrashEntryIds(entries, '2d' as never, NOW)).toEqual([]);
  });
});

describe('notebook Trash reserved paths and plugin descriptor', () => {
  it('builds hidden reserved paths and rejects unsafe entry ids', () => {
    expect(NOTEBOOK_TRASH_DIR).toBe('.cartapacio/trash');
    expect(NOTEBOOK_TRASH_ENTRIES_DIR).toBe('.cartapacio/trash/entries');
    expect(notebookTrashEntryDir('entry-1')).toBe('.cartapacio/trash/entries/entry-1');
    for (const bad of ['', '.', '..', 'a/b', 'a\\b', 'a\0b']) {
      expect(() => notebookTrashEntryDir(bad)).toThrow();
    }
  });

  it('registers the single notebook-scoped trash plugin enabled by default', () => {
    expect(pluginDescriptorFor('trash')).toMatchObject({
      id: 'trash',
      scope: 'notebook',
      defaultEnabled: true,
      availability: { kind: 'available' }
    });
    expect(SHELL_PLUGINS.some((plugin) => plugin.id === 'trash-retention')).toBe(false);
  });
});
