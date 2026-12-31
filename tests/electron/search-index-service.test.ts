import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService, type ActiveWorkspace } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-30T12:00:00+00:00';
const temps: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'cartapacio-search-index-'));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body: string): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

function makeService(base: string): NotebookService {
  const env = {
    XDG_CONFIG_HOME: join(base, 'xdg-config'),
    XDG_STATE_HOME: join(base, 'xdg-state'),
    XDG_DATA_HOME: join(base, 'xdg-data'),
    XDG_CACHE_HOME: join(base, 'xdg-cache')
  };
  return new NotebookService({
    registry: new WorkspaceRegistry(),
    paths: new NodePlatformPaths({ platform: 'linux', env, home: base }),
    jobRunner: new InlineJobRunner(),
    persistGuiState: false
  });
}

let requestCounter = 0;
async function search(service: NotebookService, ws: ActiveWorkspace, query: string) {
  let resolveDone: (error?: string) => void = () => undefined;
  const done = new Promise<string | undefined>((resolve) => {
    resolveDone = resolve;
  });
  const results: { title: string; snippet: string }[] = [];
  service.startSearch(ws, `search-${++requestCounter}`, query, 1, {
    onBatch: (batch) => {
      results.push(
        ...(batch as { results: { title: string; snippet: string }[] }).results.map((result) => ({
          title: result.title,
          snippet: result.snippet
        }))
      );
    },
    onDone: (info) => resolveDone(info.error),
    registerCancel: () => undefined
  });
  const error = await done;
  if (error) throw new Error(error);
  return results;
}

describe('service indexed search invalidation', () => {
  it('uses the workspace snapshot and updates it after save and external refresh', async () => {
    const base = tempDir();
    const root = join(base, 'SearchIndex');
    mkdirSync(root);
    writeFileSync(join(root, 'SearchIndex.md'), note('SearchIndex', '# SearchIndex\n'));
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n\noldterm content\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    expect((await search(service, ws, 'oldterm')).map((result) => result.title)).toEqual(['Page']);

    const read = await service.readPage(ws, 'Page.md');
    if (read.kind !== 'content') throw new Error('expected content');
    const saved = await service.savePage(ws, {
      contentPath: 'Page.md',
      title: 'Page',
      body: '# Page\n\nnewterm content\n',
      baseline: read.baseline
    });
    expect(saved.status).toBe('saved');
    expect(await search(service, ws, 'oldterm')).toEqual([]);
    expect((await search(service, ws, 'newterm')).map((result) => result.title)).toEqual(['Page']);

    writeFileSync(join(root, 'External.md'), note('External', '# External\n\nexternalterm\n'));
    await service.refresh(ws);
    const external = await search(service, ws, 'externalterm');
    expect(external.map((result) => result.title)).toEqual(['External']);
    expect(external[0]?.snippet).toContain('externalterm');
  });
});
