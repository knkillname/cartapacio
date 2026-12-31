import { describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/note.js';
import { rewriteAssetLinks, rewriteLinks } from '../../src/core/links/index.js';
import { asRelPath, type RelPath } from '../../src/core/model/index.js';
import type { FileStat } from '../../src/core/model/types.js';
import { computePageInformation } from '../../src/core/notebook/page-info.js';
import { scanNotebook } from '../../src/core/notebook/scan.js';
import { WorkspaceIndex } from '../../src/core/notebook/workspace-index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-30T12:00:00+00:00';

function note(title: string, body = `# ${title}\n`, extra: Record<string, string> = {}): string {
  const lines = [
    '---',
    `mime: ${NOTE_MIME}`,
    `title: ${title}`,
    `created: ${NOW}`,
    `updated: ${NOW}`,
    ...Object.entries(extra).map(([key, value]) => `${key}: ${value}`),
    '---',
    body
  ];
  return lines.join('\n');
}

class CountingStorage extends MemoryStorageAdapter {
  readonly reads: string[] = [];
  readonly lists: string[] = [];
  readonly symlinks = new Set<string>();

  override async readText(rel: RelPath, opts?: { maxBytes?: number }): Promise<string> {
    this.reads.push(String(rel));
    return super.readText(rel, opts);
  }

  override listDir(rel: RelPath | null) {
    this.lists.push(rel === null ? '' : String(rel));
    return super.listDir(rel);
  }

  override stat(rel: RelPath | null): Promise<FileStat | null> {
    if (rel !== null && this.symlinks.has(String(rel))) {
      return Promise.resolve({ kind: 'symlink', size: 0, mtimeMs: 0 });
    }
    return super.stat(rel);
  }
}

function seeded(): CountingStorage {
  const storage = new CountingStorage();
  storage.seedFile(
    asRelPath('Target.md'),
    note(
      'Target',
      '# Target\n\n[Other](Other.md) [Broken](Missing.md) [Web](https://example.com)\n',
      {
        tags: '[alpha, beta]'
      }
    )
  );
  storage.seedFile(
    asRelPath('Other.md'),
    note('Other', '# Other\n\n[Target](Target.md) ![Logo](assets/logo.png)\n', {
      tags: '[alpha]'
    })
  );
  storage.seedFile(
    asRelPath('Linked.md'),
    note('Linked', '# Linked\n\n[Target](Target.md)\n', { tags: '[beta]' })
  );
  storage.seedFile(
    asRelPath('Odd.md'),
    note('Odd', '# Odd\n\n[Target](Target.md)\n', { tags: 'alpha' })
  );
  storage.seedFile(asRelPath('Malformed.md'), '---\nbroken: [yaml\n---\n[Target](Target.md)\n');
  storage.seedFile(asRelPath('assets/logo.png'), 'png');
  return storage;
}

describe('WorkspaceIndex link graph and tag index', () => {
  it('builds backlinks, outgoing links, rewrite targets, and tag membership', async () => {
    const storage = seeded();
    const pages = await scanNotebook(storage);
    const index = new WorkspaceIndex();
    expect(await index.update(storage, pages)).toBe(1);
    expect(index.pageCount).toBe(4);
    expect(index.links.sourcesForTarget(asRelPath('Target.md'))).toEqual([
      asRelPath('Linked'),
      asRelPath('Odd'),
      asRelPath('Other')
    ]);
    expect(index.links.outgoingPageLinks(asRelPath('Target'))).toEqual([asRelPath('Other.md')]);
    expect(index.links.outgoingRewriteTargets(asRelPath('Other'))).toEqual([
      asRelPath('Target.md'),
      asRelPath('assets/logo.png')
    ]);
    expect(index.tags.pagesWithTag('alpha')).toEqual([asRelPath('Other'), asRelPath('Target')]);
    expect(index.tags.relatedCounts(asRelPath('Target'), ['alpha', 'beta'])).toEqual(
      new Map([
        ['Other', 1],
        ['Linked', 1]
      ])
    );
    expect(index.rewriteCandidates(asRelPath('Target'))).toEqual([
      asRelPath('Linked.md'),
      asRelPath('Odd.md'),
      asRelPath('Other.md')
    ]);
    expect(index.rewriteAssetCandidates(asRelPath('assets/logo.png'))).toEqual([
      asRelPath('Other.md')
    ]);
  });

  it('answers Properties from indexed adjacency without rereading unrelated bodies', async () => {
    const storage = seeded();
    const pages = await scanNotebook(storage);
    const index = new WorkspaceIndex();
    await index.update(storage, pages);
    storage.reads.length = 0;
    const indexed = await computePageInformation(storage, pages, asRelPath('Target'), {
      titles: new Map([['Target', 'Target Title']]),
      workspaceIndex: index
    });
    expect(storage.reads).toEqual(['Target.md']);
    const fresh = await computePageInformation(storage, pages, asRelPath('Target'), {
      titles: new Map([['Target', 'Target Title']])
    });
    expect(indexed).toEqual(fresh);
    expect(indexed.backlinks.map((link) => link.title)).toEqual(['Linked', 'Odd', 'Other']);
    expect(indexed.seeAlso.map((link) => link.title)).toEqual(['Other']);
    expect(indexed.related.map((link) => link.title)).toEqual(['Linked', 'Other']);
  });

  it('reuses unchanged stat entries and updates only changed, removed, or external pages', async () => {
    const storage = seeded();
    const pages = await scanNotebook(storage);
    const index = new WorkspaceIndex();
    await index.update(storage, pages);
    storage.reads.length = 0;
    await index.update(storage, pages);
    expect(storage.reads).toEqual([]);
    expect(index.generation).toBe(2);

    storage.seedFile(asRelPath('Other.md'), note('Other', '# Other\n\nNo links\n'));
    await index.update(storage, pages);
    expect(storage.reads).toEqual(['Other.md']);
    expect(index.links.sourcesForTarget(asRelPath('Target.md'))).toEqual([
      asRelPath('Linked'),
      asRelPath('Odd')
    ]);
    expect(index.tags.relatedCounts(asRelPath('Target'), ['alpha']).has('Other')).toBe(false);

    storage.seedFile(asRelPath('Linked.md'), note('Linked', '# Linked\n\nNo links\n'));
    await index.update(storage, pages);
    expect(index.links.sourcesForTarget(asRelPath('Target.md'))).toEqual([asRelPath('Odd')]);
  });

  it('remaps renamed/moved subtrees and removes deleted pages explicitly', async () => {
    const storage = new CountingStorage();
    storage.seedFile(
      asRelPath('Folder/Child.md'),
      note('Child', '# Child\n\n[Parent](../Target.md)\n', { tags: '[alpha]' })
    );
    storage.seedFile(asRelPath('Target.md'), note('Target', '# Target\n', { tags: '[alpha]' }));
    const pages = await scanNotebook(storage);
    const index = new WorkspaceIndex();
    await index.update(storage, pages);
    index.remapPage(asRelPath('Folder'), asRelPath('Moved/Folder'));
    expect(index.links.sourcesForTarget(asRelPath('Target.md'))).toEqual([
      asRelPath('Moved/Folder/Child')
    ]);
    expect(index.tags.pagesWithTag('alpha')).toContain(asRelPath('Moved/Folder/Child'));
    index.removePage(asRelPath('Target'));
    expect(index.tags.pagesWithTag('alpha')).not.toContain(asRelPath('Target'));
  });

  it('excludes malformed notes, ignored targets, and symlink targets', async () => {
    const storage = seeded();
    storage.seedFile(
      asRelPath('ToIgnored.md'),
      note('ToIgnored', '# ToIgnored\n\n[Ignored](Archive/Secret.md)\n')
    );
    storage.seedFile(asRelPath('Archive/Secret.md'), note('Secret', '# Secret\n'));
    storage.seedFile(
      asRelPath('ToSymlink.md'),
      note('ToSymlink', '# ToSymlink\n\n[S](Link.md) [Target](Target.md)\n')
    );
    storage.symlinks.add('Link.md');
    storage.seedFile(asRelPath('Link.md'), note('Link', '# Link\n'));
    const ignored = [asRelPath('Archive')];
    const pages = await scanNotebook(storage, ignored);
    const index = new WorkspaceIndex();
    await index.update(storage, pages, ignored);
    expect(index.links.sourcesForTarget(asRelPath('Target.md'))).toEqual([
      asRelPath('Linked'),
      asRelPath('Odd'),
      asRelPath('Other'),
      asRelPath('ToSymlink')
    ]);
    expect(index.links.outgoingPageLinks(asRelPath('ToIgnored'))).toEqual([]);
    expect(index.links.outgoingPageLinks(asRelPath('ToSymlink'))).toEqual([asRelPath('Target.md')]);
    expect(index.pageCount).toBe(6);
  });

  it('skips Markdown parsing for huge plain bodies while indexing small linked notes', async () => {
    const storage = new CountingStorage();
    const huge = `${'palabra sin enlaces '.repeat(150_000)}\n`;
    storage.seedFile(asRelPath('Huge.md'), note('Huge', huge));
    storage.seedFile(asRelPath('Ref.md'), note('Ref', '# Ref\n\n[Target](Target.md)\n'));
    storage.seedFile(asRelPath('Target.md'), note('Target', '# Target\n'));
    const pages = await scanNotebook(storage);
    const index = new WorkspaceIndex();
    await index.update(storage, pages);
    expect(index.links.outgoingPageLinks(asRelPath('Huge'))).toEqual([]);
    expect(index.links.sourcesForTarget(asRelPath('Target.md'))).toEqual([asRelPath('Ref')]);
  });

  it('serializes concurrent updates so stale reads cannot overwrite newer state', async () => {
    const storage = seeded();
    const pages = await scanNotebook(storage);
    const index = new WorkspaceIndex();
    const first = index.update(storage, pages);
    storage.seedFile(asRelPath('Other.md'), note('Other', '# Other\n\nNo links\n'));
    const second = index.update(storage, pages);
    await Promise.all([first, second]);
    expect(index.generation).toBe(2);
    expect(index.links.sourcesForTarget(asRelPath('Target.md'))).toEqual([
      asRelPath('Linked'),
      asRelPath('Odd')
    ]);
  });

  it('uses graph candidates to rewrite only referencing notes and assets', async () => {
    const storage = new CountingStorage();
    storage.seedFile(
      asRelPath('Ref.md'),
      note('Ref', '# Ref\n\n[Target](Target.md) ![Img](assets/logo.png)\n')
    );
    storage.seedFile(
      asRelPath('Unrelated.md'),
      note('Unrelated', '# Unrelated\n\n[Other](Other.md)\n')
    );
    storage.seedFile(asRelPath('Other.md'), note('Other', '# Other\n'));
    storage.seedFile(asRelPath('Target.md'), note('Target', '# Target\n'));
    storage.seedFile(asRelPath('assets/logo.png'), 'png');
    const pages = await scanNotebook(storage);
    const index = new WorkspaceIndex();
    await index.update(storage, pages);
    storage.reads.length = 0;
    expect(
      await rewriteLinks(
        storage,
        asRelPath('Target'),
        asRelPath('Renamed'),
        NOW,
        [],
        undefined,
        index
      )
    ).toEqual([]);
    expect(storage.reads).not.toContain('Unrelated.md');
    expect(await storage.readText(asRelPath('Ref.md'))).toContain('[Target](Renamed.md)');
    storage.reads.length = 0;
    expect(
      await rewriteAssetLinks(
        storage,
        asRelPath('assets/logo.png'),
        asRelPath('assets/figure.png'),
        NOW,
        [],
        undefined,
        index
      )
    ).toEqual([]);
    expect(storage.reads).toContain('Ref.md');
    expect(storage.reads).not.toContain('Unrelated.md');
    expect(await storage.readText(asRelPath('Ref.md'))).toContain('![Img](assets/figure.png)');
  });
});
