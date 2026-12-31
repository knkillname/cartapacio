import { describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import { NOTE_MIME, parseNote } from '../../src/core/document/note.js';
import { scanNotebook } from '../../src/core/notebook/scan.js';
import {
  computePageInformation,
  normalizeTagList,
  updatePageTags
} from '../../src/core/notebook/page-info.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const CREATED = '2026-12-01T10:00:00+00:00';
const UPDATED = '2026-12-20T12:30:00+00:00';
const NOW = '2026-12-26T23:30:00+00:00';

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

function seeded(): MemoryStorageAdapter {
  const storage = new MemoryStorageAdapter();
  storage.seedFile(
    asRelPath('Target.md'),
    noteText(
      'Target Title',
      '# Target\n\n## Section\n\nHello world\n\n[Bravo](Bravo.md) and [Alpha](Alpha.md) then [Bravo](Bravo.md) again, [External](https://example.com), [Broken](Missing.md), [Escape](../out.md), [Image](Target.md), [Self](Target.md).\n\nWords here.\n',
      { tags: '[alpha, beta]', custom: 'kept' }
    )
  );
  storage.seedFile(
    asRelPath('Alpha.md'),
    noteText('Alpha', '# Alpha\n\n[Target](Target.md)\n', { tags: '[alpha]' })
  );
  storage.seedFile(asRelPath('Bravo.md'), noteText('Bravo', '# Bravo\n'));
  storage.seedFile(
    asRelPath('Linker.md'),
    noteText(
      'Linker',
      '# Linker\n\n[One](Target.md) [Two](Target.md) [Ext](https://example.com) [Bad](Missing.md) [Escape](../x.md)\n'
    )
  );
  storage.seedFile(asRelPath('Zeta.md'), noteText('Zeta', '# Zeta\n\n[Target](Target.md)\n'));
  storage.seedFile(
    asRelPath('Two.md'),
    noteText('Two Tags', '# Two\n', { tags: '[alpha, beta, gamma]' })
  );
  storage.seedFile(asRelPath('One.md'), noteText('One Tag', '# One\n', { tags: '[beta]' }));
  storage.seedFile(asRelPath('OddTags.md'), noteText('Odd Tags', '# Odd\n', { tags: 'alpha' }));
  storage.seedFile(asRelPath('NonNote.md'), '# Plain markdown\n\n[Target](Target.md)\n');
  storage.seedDir(asRelPath('Pending'));
  storage.seedFile(asRelPath('Pending/Child.md'), noteText('Child', '# Child\n'));
  storage.seedFile(asRelPath('Ref.md'), noteText('Ref', '# Ref\n\n[Pending](Pending.md)\n'));
  storage.seedFile(asRelPath('BrokenMeta.md'), '---\nnot: [valid\n---\n[Target](Target.md)\n');
  return storage;
}

describe('page information computation', () => {
  it('computes sorted distinct backlinks, first-appearance outgoing links, related tags, and facts', async () => {
    const storage = seeded();
    const pages = await scanNotebook(storage);
    const info = await computePageInformation(storage, pages, asRelPath('Target'), {
      ignoredFolders: [],
      titles: new Map([['Target', 'Target Title']])
    });
    expect(info.backlinks.map((link) => link.title)).toEqual(['Alpha', 'Linker', 'Zeta']);
    expect(info.backlinks.map((link) => String(link.contentPath))).toEqual([
      'Alpha.md',
      'Linker.md',
      'Zeta.md'
    ]);
    expect(info.seeAlso.map((link) => String(link.contentPath))).toEqual(['Bravo.md', 'Alpha.md']);
    expect(info.seeAlso.find((link) => link.contentPath === 'Bravo.md')?.title).toBe('Bravo');
    expect(info.related.map((link) => link.title)).toEqual(['Two', 'Alpha', 'One']);
    expect(info.facts.title).toBe('Target Title');
    expect(info.facts.path).toBe('Target.md');
    expect(info.facts.tags).toEqual(['alpha', 'beta']);
    expect(info.facts.tagsSupported).toBe(true);
    expect(info.facts.created).toBe(CREATED);
    expect(info.facts.updated).toBe(UPDATED);
    expect(info.facts.headingCount).toBe(2);
    expect(info.facts.wordCount).toBe(19);
  });

  it('handles pending implicit directory targets and malformed linked pages safely', async () => {
    const storage = seeded();
    const pages = await scanNotebook(storage);
    const info = await computePageInformation(storage, pages, asRelPath('Pending'), {
      ignoredFolders: []
    });
    expect(info.backlinks.map((link) => link.title)).toEqual(['Ref']);
    expect(info.seeAlso).toEqual([]);
    expect(info.related).toEqual([]);
    expect(info.facts).toMatchObject({
      title: 'Pending',
      path: 'Pending.md',
      tags: [],
      created: null,
      updated: null,
      headingCount: 0,
      wordCount: 0
    });
    expect(await storage.readText(asRelPath('NonNote.md'))).toContain('# Plain markdown');
  });

  it('ignores links in ignored folders and resolves pending/see-also titles', async () => {
    const storage = seeded();
    const pages = await scanNotebook(storage);
    const info = await computePageInformation(storage, pages, asRelPath('Pending'), {
      ignoredFolders: [asRelPath('Pending')]
    });
    expect(info.backlinks).toEqual([]);
  });
});

describe('page tag updates', () => {
  it('adds/removes tags preserving body and unknown metadata while refreshing updated timestamp', async () => {
    const storage = seeded();
    const before = await storage.readText(asRelPath('Target.md'));
    const result = await updatePageTags(
      storage,
      asRelPath('Target'),
      'Fallback',
      ['beta', ' new ', 'beta', ''],
      NOW
    );
    expect(result.created).toBe(false);
    expect(result.tags).toEqual(['beta', 'new']);
    const text = await storage.readText(asRelPath('Target.md'));
    expect(text).toContain('custom: kept');
    expect(text).toContain('created: 2026-12-01T10:00:00+00:00');
    expect(text).toContain('updated: 2026-12-26T23:30:00+00:00');
    expect(text).toContain('- beta');
    expect(text).toContain('- new');
    expect(text).toContain('Hello world');
    expect(parseNote(text, '', NOW, NOW)?.body).toContain('Hello world');
    expect(before).toContain('tags: [alpha, beta]');

    const removed = await updatePageTags(storage, asRelPath('Target'), 'Fallback', [], NOW);
    expect(removed.tags).toEqual([]);
    expect(
      parseNote(await storage.readText(asRelPath('Target.md')), '', NOW, NOW)?.metadata.tags
    ).toBeUndefined();
    expect(normalizeTagList([' a ', 'a', '', 'b'])).toEqual(['a', 'b']);
  });

  it('refuses to overwrite non-list tags and leaves file and body untouched', async () => {
    const storage = seeded();
    const before = await storage.readText(asRelPath('OddTags.md'));
    await expect(
      updatePageTags(storage, asRelPath('OddTags'), 'Odd Tags', ['new'], NOW)
    ).rejects.toThrow(/not a list/u);
    expect(await storage.readText(asRelPath('OddTags.md'))).toBe(before);
  });

  it('materializes a pending page on first tag add with managed front matter and mime marker', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedDir(asRelPath('Pending'));
    storage.seedFile(asRelPath('Pending/Child.md'), noteText('Child', '# Child\n'));
    const result = await updatePageTags(
      storage,
      asRelPath('Pending'),
      'Pending Ideas',
      ['alpha'],
      NOW
    );
    expect(result.created).toBe(true);
    const text = await storage.readText(asRelPath('Pending.md'));
    const note = parseNote(text, '', NOW, NOW);
    expect(note).not.toBeNull();
    expect(note?.metadata.title).toBeUndefined();
    expect(await storage.readText(asRelPath('Pending.md'))).toContain(`mime: ${NOTE_MIME}`);
    expect(note?.body).toBe('');
    expect(note?.metadata.tags).toEqual(['alpha']);
    expect(text).toContain(`mime: ${NOTE_MIME}`);
    expect(note?.created).toBe(NOW);
  });
});
