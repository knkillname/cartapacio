import { describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import { NOTE_MIME } from '../../src/core/document/index.js';
import {
  JobRegistry,
  acceptsJobResult,
  buildIndexSnapshot,
  canReuseIndexedPage,
  createIndexedPage,
  emptyIndexSnapshot,
  normalizeText,
  parseIndexSnapshot,
  reconcileIndex,
  searchBatches,
  searchDocuments,
  searchFinal,
  serializeIndexSnapshot,
  type SearchBatch,
  snippetAround
} from '../../src/core/search/index.js';
import { scanNotebook } from '../../src/core/notebook/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-26T00:00:00+00:00';

function note(title: string, body: string): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

function seededStorage(): MemoryStorageAdapter {
  const storage = new MemoryStorageAdapter();
  storage.seedFile(asRelPath('Plan.md'), note('Plan', 'Body without query'));
  storage.seedFile(asRelPath('Plan-notes.md'), note('Plan Notes', 'Notes'));
  storage.seedFile(asRelPath('Roadmap.md'), note('Roadmap', 'The plan for launch is here.'));
  storage.seedFile(asRelPath('Other.md'), note('Other', 'Another plan mention.'));
  storage.seedFile(
    asRelPath('Notas.md'),
    note('Notas de la página', 'Información sobre recetas de cocina y café.')
  );
  storage.seedFile(asRelPath('Alpha.md'), note('Alpha', 'beta and gamma'));
  storage.seedFile(asRelPath('Only.md'), note('Alpha', 'beta only'));
  storage.seedFile(
    asRelPath('Largo.md'),
    note('Largo', `${'Texto '.repeat(20)} ñandú ${'más '.repeat(20)}`)
  );
  storage.seedFile(asRelPath('Visible.md'), note('Target', 'Body'));
  storage.seedFile(asRelPath('Ignored/Target.md'), note('Target', 'Ignored body'));
  storage.seedFileRaw('.Hidden/Target.md', note('Target', 'Hidden body'));
  storage.seedFile(asRelPath('Plain.md'), 'Target plain markdown');
  storage.seedFile(asRelPath('asset.txt'), 'Target');
  return storage;
}

describe('tolerant notebook search', () => {
  it('ranks title exact/prefix/substring before body with deterministic snippets', async () => {
    const storage = seededStorage();
    const pages = await scanNotebook(storage, [asRelPath('Ignored')]);
    const results = await searchFinal(storage, pages, 'plan');
    expect(results.map((result) => result.title)).toEqual([
      'Plan',
      'Plan Notes',
      'Other',
      'Roadmap'
    ]);
    expect(results.map((result) => result.rank)).toEqual([
      'title-exact',
      'title-prefix',
      'body',
      'body'
    ]);
    expect(results[2]?.snippet).toContain('plan');
    expect(results[0]?.contentPath).toBe('Plan.md');
  });

  it('tolerates case, accents, one- or two-char typos, and multi-token order', async () => {
    const storage = seededStorage();
    const pages = await scanNotebook(storage, [asRelPath('Ignored')]);
    expect((await searchFinal(storage, pages, 'PAGINA')).length).toBe(1);
    expect((await searchFinal(storage, pages, 'reciepe')).length).toBe(0);
    expect((await searchFinal(storage, pages, 'recets')).length).toBe(1);
    const cafe = await searchFinal(storage, pages, 'cafe');
    expect(cafe[0]?.snippet).toContain('café');
    expect(cafe[0]?.snippet).not.toContain('\n');
    expect((await searchFinal(storage, pages, 'gamma beta')).map((r) => r.title)).toEqual([
      'Alpha'
    ]);
    expect((await searchFinal(storage, pages, 'alpha delta')).length).toBe(0);
    const long = await searchFinal(storage, pages, 'nandu');
    expect(long[0]?.snippet).toContain('ñandú');
    expect(long[0]?.snippet.startsWith('…')).toBe(true);
    expect(long[0]?.snippet.endsWith('…')).toBe(true);
  });

  it('matches pending pages by title without creating files and excludes ignored/hidden/plain', async () => {
    const storage = seededStorage();
    storage.seedFile(asRelPath('Projects/Plan.md'), note('Plan', 'Body'));
    const pages = await scanNotebook(storage, [asRelPath('Ignored')]);
    const pending = await searchFinal(storage, pages, 'projects');
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      pending: true,
      contentPath: 'Projects.md',
      rank: 'title-exact'
    });
    expect(await storage.stat(asRelPath('Projects.md'))).toBeNull();
    const target = await searchFinal(storage, pages, 'target');
    expect(target.map((result) => result.basePath)).toEqual(['Visible']);
  });

  it('coalesces empty queries and emits incremental cancellable batches', async () => {
    const storage = seededStorage();
    const pages = await scanNotebook(storage, [asRelPath('Ignored')]);
    const batches: { generation: number; count: number; isFinal: boolean }[] = [];
    await searchBatches(storage, pages, '   ', {
      generation: 9,
      emit: (batch) =>
        batches.push({
          generation: batch.generation,
          count: batch.results.length,
          isFinal: batch.isFinal
        })
    });
    expect(batches).toEqual([{ generation: 9, count: 0, isFinal: true }]);

    const streamed: SearchBatch[] = [];
    await searchBatches(storage, pages, 'plan', {
      generation: 3,
      batchPages: 1,
      emit: (batch) => streamed.push(batch)
    });
    expect(streamed.length).toBeGreaterThan(1);
    expect(streamed.at(-1)?.isFinal).toBe(true);
    expect(streamed.reduce((sum, batch) => sum + batch.results.length, 0)).toBe(4);

    const none: SearchBatch[] = [];
    await searchBatches(storage, pages, 'plan', {
      generation: 5,
      shouldCancel: () => true,
      emit: (batch) => none.push(batch)
    });
    expect(none).toEqual([]);
  });

  it('snippets are single-line Unicode safe', () => {
    expect(snippetAround('', 0)).toBe('');
    expect(snippetAround('hello world', 0)).toBe('hello world');
    expect(normalizeText('Café Página ÑANDÚ')).toBe('cafe pagina nandu');
    const direct = searchDocuments(
      [{ basePath: asRelPath('A'), title: 'Alpha', body: 'beta', pending: false }],
      'alpha beta'
    );
    expect(direct).toHaveLength(1);
  });
});

describe('index snapshots and job contracts', () => {
  it('serializes/parses versioned snapshots and rejects corrupt/unknown versions', () => {
    const snapshot = emptyIndexSnapshot('ws-1', 100);
    expect(parseIndexSnapshot(serializeIndexSnapshot(snapshot))).toEqual(snapshot);
    expect(parseIndexSnapshot('{bad json')).toBeNull();
    expect(parseIndexSnapshot(JSON.stringify({ ...snapshot, version: 99 }))).toBeNull();
    expect(
      parseIndexSnapshot(JSON.stringify({ ...snapshot, pages: [{ basePath: '../x' }] }))
    ).toBeNull();
  });

  it('reuses unchanged entries and invalidates changed stat/hash', () => {
    const entry = createIndexedPage({
      basePath: asRelPath('Page'),
      contentPath: asRelPath('Page.md'),
      pending: false,
      title: 'Page',
      stat: { kind: 'file', size: 10, mtimeMs: 100 },
      contentHash: 'abc',
      normalizedText: 'page body'
    });
    expect(canReuseIndexedPage(entry, { kind: 'file', size: 10, mtimeMs: 100 }, 'abc')).toBe(true);
    expect(canReuseIndexedPage(entry, { kind: 'file', size: 11, mtimeMs: 100 }, 'abc')).toBe(false);
    expect(canReuseIndexedPage(entry, { kind: 'file', size: 10, mtimeMs: 101 }, 'abc')).toBe(false);
    expect(canReuseIndexedPage(entry, { kind: 'file', size: 10, mtimeMs: 100 }, 'def')).toBe(false);
    const first = buildIndexSnapshot('ws', [entry], 1);
    const reconciled = reconcileIndex(first, 'ws', [entry], 2);
    expect(reconciled).toMatchObject({ reused: 1, updated: 0 });
    const changed = { ...entry, contentHash: 'new', normalizedText: 'changed' };
    expect(reconcileIndex(first, 'ws', [changed], 3)).toMatchObject({ reused: 0, updated: 1 });
    expect(reconcileIndex(first, 'other-ws', [entry], 4)).toMatchObject({ reused: 0, updated: 1 });
  });

  it('correlates request ids, cancels, and ignores stale completions', () => {
    const registry = new JobRegistry();
    const first = registry.create('search', 'ws', { query: 'a' });
    const second = registry.create('search', 'ws', { query: 'b' });
    expect(first.request.requestId).not.toBe(second.request.requestId);
    expect(registry.activeIds()).toEqual([first.request.requestId, second.request.requestId]);
    expect(acceptsJobResult(registry, first.request.requestId, second.request.requestId)).toBe(
      false
    );
    expect(acceptsJobResult(registry, second.request.requestId, second.request.requestId)).toBe(
      true
    );
    expect(registry.cancel(first.request.requestId)).toBe(true);
    expect(registry.complete(first.request.requestId)).toBe(false);
    expect(registry.complete(second.request.requestId)).toBe(true);
    expect(registry.complete(second.request.requestId)).toBe(false);
    expect(registry.cancel('unknown')).toBe(false);
  });
});

describe('large notebook pure stress', () => {
  it('scans and searches 1,000 pages with deterministic results and timings', async () => {
    const storage = new MemoryStorageAdapter();
    const count = 1000;
    for (let index = 0; index < count; index += 1) {
      const name = `Page-${String(index).padStart(4, '0')}`;
      const body = index % 100 === 0 ? `needle content ${index}` : `ordinary content ${index}`;
      storage.seedFile(asRelPath(`${name}.md`), note(`Title ${index}`, body));
    }
    const scanStarted = performance.now();
    const pages = await scanNotebook(storage);
    const scanMs = performance.now() - scanStarted;
    expect(pages).toHaveLength(count);
    const searchStarted = performance.now();
    const results = await searchFinal(storage, pages, 'needle');
    const searchMs = performance.now() - searchStarted;
    expect(results).toHaveLength(10);
    expect(results.every((result) => result.rank === 'body')).toBe(true);
    console.log(
      `large notebook timings: scan=${scanMs.toFixed(1)}ms search=${searchMs.toFixed(1)}ms`
    );
  });
});
