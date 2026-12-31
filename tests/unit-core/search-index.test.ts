import { describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/note.js';
import { asRelPath, type RelPath } from '../../src/core/model/index.js';
import { reconcileNotebook } from '../../src/core/notebook/reconcile.js';
import { scanNotebook } from '../../src/core/notebook/scan.js';
import {
  SearchIndex,
  buildIndexSnapshot,
  createIndexedPage,
  searchBatches,
  searchDocuments,
  searchFinal,
  type SearchBatch,
  type SearchDocument
} from '../../src/core/search/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-30T12:00:00+00:00';

function note(title: string, body: string, extra: Record<string, string> = {}): string {
  return [
    '---',
    `mime: ${NOTE_MIME}`,
    `title: ${title}`,
    `created: ${NOW}`,
    `updated: ${NOW}`,
    ...Object.entries(extra).map(([key, value]) => `${key}: ${value}`),
    '---',
    body
  ].join('\n');
}

class CountingStorage extends MemoryStorageAdapter {
  readonly reads: string[] = [];

  override async readText(rel: RelPath, opts?: { maxBytes?: number }): Promise<string> {
    this.reads.push(String(rel));
    return super.readText(rel, opts);
  }
}

async function fixture(): Promise<{
  storage: CountingStorage;
  pages: Awaited<ReturnType<typeof scanNotebook>>;
  snapshot: Awaited<ReturnType<typeof reconcileNotebook>>['index'];
}> {
  const storage = new CountingStorage();
  storage.seedFile(asRelPath('Plan.md'), note('Plan', 'Body without query'));
  storage.seedFile(asRelPath('Plan-notes.md'), note('Plan Notes', 'Notes about plan launches'));
  storage.seedFile(asRelPath('Roadmap.md'), note('Roadmap', 'The plan for launch is here.'));
  storage.seedFile(asRelPath('Other.md'), note('Other', 'Another plan mention.'));
  storage.seedFile(
    asRelPath('Notas-de-la-página.md'),
    note('Notas de la página', 'Información sobre recetas de cocina y café.')
  );
  storage.seedFile(asRelPath('Alpha.md'), note('Alpha', 'beta and gamma'));
  storage.seedFile(asRelPath('Only.md'), note('Alpha', 'beta only'));
  storage.seedFile(
    asRelPath('Largo.md'),
    note('Largo', `${'Texto '.repeat(20)} ñandú ${'más '.repeat(20)}`)
  );
  storage.seedDir(asRelPath('Projects'));
  storage.seedFile(asRelPath('Projects/Plan.md'), note('Plan', 'Body'));
  storage.seedFile(asRelPath('Ignored/Target.md'), note('Target', 'Ignored body'));
  storage.seedFileRaw('.Hidden/Target.md', note('Target', 'Hidden body'));
  storage.seedFile(asRelPath('Plain.md'), 'Target plain markdown');
  const ignored = [asRelPath('Ignored')];
  const pages = await scanNotebook(storage, ignored);
  const reconciled = await reconcileNotebook(storage, 'ws', ignored, null, Date.now());
  return { storage, pages, snapshot: reconciled.index };
}

describe('Indexed tolerant search postings', () => {
  it('matches reference search results and snippets for exact, prefix, substring, and typos', async () => {
    const { storage, pages, snapshot } = await fixture();
    for (const query of [
      'plan',
      'PAGINA',
      'reciepe',
      'recets',
      'cafe',
      'gamma beta',
      'alpha delta',
      'nandu',
      'projects',
      'target',
      'plan notes'
    ]) {
      const reference = await searchFinal(storage, pages, query);
      const indexed = await searchFinal(storage, pages, query, snapshot);
      expect(indexed, query).toEqual(reference);
    }
    expect((await searchFinal(storage, pages, 'recets', snapshot)).map((r) => r.title)).toEqual([
      'Notas de la página'
    ]);
    expect((await searchFinal(storage, pages, 'PAGINA', snapshot)).map((r) => r.title)).toEqual([
      'Notas de la página'
    ]);
  });

  it('answers title-only or pending searches from indexed postings without reading bodies', async () => {
    const { storage, pages, snapshot } = await fixture();
    storage.reads.length = 0;
    const pending = await searchFinal(storage, pages, 'projects', snapshot);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ pending: true, rank: 'title-exact' });
    expect(storage.reads).toEqual([]);
    const bodyQuery = await searchFinal(storage, pages, 'gamma', snapshot);
    expect(bodyQuery).toHaveLength(1);
    expect(new Set(storage.reads).size).toBeLessThan(pages.length);
    expect(storage.reads).toContain('Alpha.md');
  });

  it('updates postings incrementally on replace and remove', async () => {
    const page = createIndexedPage({
      basePath: asRelPath('A'),
      contentPath: asRelPath('A.md'),
      pending: false,
      title: 'A',
      stat: null,
      contentHash: 'a',
      normalizedText: 'oldword'
    });
    const index = SearchIndex.fromSnapshot(buildIndexSnapshot('ws', [page], 1));
    const query = async (term: string): Promise<string[]> => {
      const batches: SearchBatch[] = [];
      await index.search(term, {
        generation: 1,
        emit: (batch) => batches.push(batch),
        getBody: () => 'body'
      });
      return batches.flatMap((batch) => batch.results.map((result) => String(result.basePath)));
    };
    expect(await query('oldword')).toEqual(['A']);
    index.replacePage({ ...page, normalizedText: 'newword' });
    expect(await query('oldword')).toEqual([]);
    expect(await query('newword')).toEqual(['A']);
    index.removePage(asRelPath('A'));
    expect(index.size).toBe(0);
    expect(await query('newword')).toEqual([]);
  });

  it('keeps document parity and incremental cancellation/batches', async () => {
    const documents: SearchDocument[] = [
      { basePath: asRelPath('A'), title: 'Alpha', body: 'beta and gamma', pending: false },
      { basePath: asRelPath('B'), title: 'Beta', body: 'alpha gamma', pending: false }
    ];
    const reference = searchDocuments(documents, 'alpha gamma');
    const index = SearchIndex.fromDocuments(documents);
    const batches: SearchBatch[] = [];
    await index.search('alpha gamma', {
      generation: 4,
      batchPages: 1,
      emit: (batch) => batches.push(batch)
    });
    expect(batches.flatMap((batch) => batch.results)).toEqual(reference);
    expect(batches.length).toBeGreaterThan(1);

    const cancelled: SearchBatch[] = [];
    await index.search('alpha', {
      generation: 5,
      shouldCancel: () => true,
      emit: (batch) => cancelled.push(batch)
    });
    expect(cancelled).toEqual([]);
    const storage = new MemoryStorageAdapter();
    const noCancellation: SearchBatch[] = [];
    await searchBatches(storage, [], 'alpha', {
      generation: 6,
      index,
      emit: (batch) => noCancellation.push(batch)
    });
    expect(noCancellation.at(-1)?.results).toHaveLength(2);
  });
});
