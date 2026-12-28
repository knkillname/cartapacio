import { describe, expect, it } from 'vitest';
import { asRelPath, type RelPath } from '../../src/core/model/index.js';
import type { WriteOptions, WriteResult } from '../../src/core/model/types.js';
import { NOTE_MIME } from '../../src/core/document/note.js';
import { scanNotebook } from '../../src/core/notebook/scan.js';
import { computePageInformation } from '../../src/core/notebook/page-info.js';
import { defaultNotebookConfig } from '../../src/core/config/index.js';
import {
  CAPABILITIES,
  defaultRequestedPreferences,
  resolveNotebookSettings
} from '../../src/core/features/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const CREATED = '2026-12-01T10:00:00+00:00';
const UPDATED = '2026-12-20T12:30:00+00:00';

function noteText(
  title: string,
  body = `# ${title}\n`,
  extra: Record<string, string> = {}
): string {
  const lines = [
    '---',
    `mime: ${NOTE_MIME}`,
    `title: ${title}`,
    `created: ${CREATED}`,
    `updated: ${UPDATED}`,
    ...Object.entries(extra).map(([key, value]) => `${key}: ${value}`),
    '---',
    body
  ];
  return lines.join('\n');
}

class ReadOnlyStorage extends MemoryStorageAdapter {
  readonly writes: string[] = [];

  override writeAtomic(rel: RelPath, bytes: Uint8Array, opts: WriteOptions): Promise<WriteResult> {
    this.writes.push(`writeAtomic:${rel}:${bytes.length}:${JSON.stringify(opts)}`);
    return Promise.reject(new Error('unexpected write'));
  }

  override writeExclusive(
    rel: RelPath,
    bytes: Uint8Array,
    opts?: WriteOptions
  ): Promise<WriteResult> {
    this.writes.push(`writeExclusive:${rel}:${bytes.length}:${JSON.stringify(opts)}`);
    return Promise.reject(new Error('unexpected write'));
  }

  override mkdir(rel: RelPath, opts?: { recursive?: boolean }): Promise<void> {
    this.writes.push(`mkdir:${rel}:${JSON.stringify(opts)}`);
    return Promise.reject(new Error('unexpected mkdir'));
  }

  override rename(from: RelPath, to: RelPath): Promise<void> {
    this.writes.push(`rename:${from}:${to}`);
    return Promise.reject(new Error('unexpected rename'));
  }

  override remove(rel: RelPath): Promise<void> {
    this.writes.push(`remove:${rel}`);
    return Promise.reject(new Error('unexpected remove'));
  }

  override removeTree(rel: RelPath): Promise<void> {
    this.writes.push(`removeTree:${rel}`);
    return Promise.reject(new Error('unexpected removeTree'));
  }
}

class UnreadableStorage extends MemoryStorageAdapter {
  readonly unreadable = new Set<string>();

  override async readText(rel: RelPath, opts?: { maxBytes?: number }): Promise<string> {
    if (this.unreadable.has(rel)) throw new Error('EACCES: permission denied');
    return super.readText(rel, opts);
  }
}

describe('page information in memory and resilience', () => {
  it('derives links and related pages without modifying notebook files or creating an index', async () => {
    const storage = new ReadOnlyStorage();
    storage.seedFile(
      asRelPath('Target.md'),
      noteText(
        'Target',
        '# Target\n\n[Other](Other.md) and [Other](Other.md) [Missing](Missing.md)\n',
        { tags: '[alpha, beta]' }
      )
    );
    storage.seedFile(
      asRelPath('Other.md'),
      noteText('Other', '# Other\n\n[Target](Target.md)\n', { tags: '[alpha]' })
    );
    storage.seedFile(asRelPath('Linked.md'), noteText('Linked', '# Linked\n[Target](Target.md)\n'));
    const before = (await storage.listDir(null)).map((entry) => entry.name);
    const pages = await scanNotebook(storage);
    const info = await computePageInformation(storage, pages, asRelPath('Target'));

    expect(info.backlinks.map((link) => link.title)).toEqual(['Linked', 'Other']);
    expect(info.seeAlso.map((link) => link.title)).toEqual(['Other']);
    expect(info.related.map((link) => link.title)).toEqual(['Other']);
    expect(info.facts.title).toBe('Target');
    expect(info.facts.headingCount).toBe(1);
    expect(info.facts.wordCount).toBe(6);

    expect(storage.writes).toEqual([]);
    expect((await storage.listDir(null)).map((entry) => entry.name)).toEqual(before);
    expect(before).toEqual(['Linked.md', 'Other.md', 'Target.md']);
  });

  it('skips unreadable note files while computing page information for a valid target', async () => {
    const storage = new UnreadableStorage();
    storage.seedFile(asRelPath('Target.md'), noteText('Target', '# Target\n'));
    storage.seedFile(asRelPath('Good.md'), noteText('Good', '# Good\n[Target](Target.md)\n'));
    storage.seedFile(
      asRelPath('Unreadable.md'),
      noteText('Unreadable', '# Unreadable\n[Target](Target.md)\n')
    );
    const pages = await scanNotebook(storage);
    storage.unreadable.add('Unreadable.md');

    const info = await computePageInformation(storage, pages, asRelPath('Target'));
    expect(info.facts.title).toBe('Target');
    expect(info.backlinks.map((link) => link.title)).toEqual(['Good']);
    expect(info.backlinks.some((link) => link.title === 'Unreadable')).toBe(false);
  });

  it('resolves the page information capability enabled by default', () => {
    const descriptor = CAPABILITIES.find((candidate) => candidate.id === 'page-information');
    expect(descriptor).toBeDefined();
    expect(descriptor?.defaultEnabled).toBe(true);
    expect(descriptor?.label).toBe('Page Information');
    expect(descriptor?.description).toContain('backlinks');
    const settings = resolveNotebookSettings(
      defaultRequestedPreferences(),
      defaultNotebookConfig()
    );
    expect(settings.features.active.has('page-information')).toBe(true);
    expect(settings.capabilityOverrides.size).toBe(0);
  });
});
