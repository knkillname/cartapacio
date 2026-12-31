import { performance } from 'node:perf_hooks';
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { NodeStorageAdapter } from '../../src/electron/main/adapters/node-storage.js';
import { NodeFileWatcher } from '../../src/electron/main/adapters/node-watcher.js';
import { ZipStorageAdapter } from '../../src/electron/main/adapters/zip-storage.js';
import { encodeZipEntry, writeZipArchive } from '../../src/electron/main/adapters/zip-codec.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';
import { parseNote } from '../../src/core/document/note.js';
import { parseMarkdown } from '../../src/core/document/markdown.js';
import { rewriteLinks } from '../../src/core/links/index.js';
import { asRelPath, asWorkspaceId } from '../../src/core/model/index.js';
import {
  WorkspaceIndex,
  computePageInformation,
  reconcileNotebook,
  renamePage,
  scanNotebook
} from '../../src/core/notebook/index.js';
import { readProductivityOverview } from '../../src/core/productivity/views.js';
import {
  flattenPages,
  normalizeText,
  saveIndexSnapshot,
  searchFinal
} from '../../src/core/search/index.js';
import { collectPendingTasks } from '../../src/core/tasks/index.js';

const ROOT = process.argv[2] ?? process.cwd() + '/tmp/benchmarks/Don_Quijote';
const NOW = '2026-12-30T12:00:00+00:00';
const key = 'don-quijote-bench';

function elapsed(start: number): number {
  return Number((performance.now() - start).toFixed(2));
}

function tempCopy(root: string): { base: string; root: string } {
  const base = mkdtempSync(join(tmpdir(), 'dq-bench-'));
  const copy = join(base, 'Don_Quijote');
  cpSync(root, copy, { recursive: true });
  return { base, root: copy };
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

async function main(): Promise<void> {
  const out: Record<string, unknown> = {};
  let largestBody = '';
  const storage = new NodeStorageAdapter(ROOT);

  let t = performance.now();
  const pages = await scanNotebook(storage, []);
  out.scanNotebookMs = elapsed(t);
  out.topLevelPages = pages.length;
  out.flatPages = flattenPages(pages).length;

  const markdownFiles = flattenPages(pages)
    .filter((page) => page.hasContentFile)
    .map((page) => ({ page, size: statSync(join(ROOT, `${page.basePath}.md`)).size }))
    .sort((a, b) => b.size - a.size);
  out.largestPage = markdownFiles[0]?.page.basePath;
  out.largestPageBytes = markdownFiles[0]?.size;

  t = performance.now();
  const first = await reconcileNotebook(storage, key, [], null, Date.now());
  out.reconcileColdMs = elapsed(t);
  out.reconcileColdUpdated = first.updatedEntries;

  t = performance.now();
  const second = await reconcileNotebook(storage, key, [], first.index, Date.now());
  out.reconcileWarmMs = elapsed(t);
  out.reconcileWarmReused = second.reusedEntries;
  out.reconcileWarmUpdated = second.updatedEntries;

  t = performance.now();
  const searchResults = await searchFinal(storage, pages, 'molinos', second.index);
  out.searchFinalMs = elapsed(t);
  out.searchResults = searchResults.length;

  t = performance.now();
  const tasks = await collectPendingTasks(storage, pages);
  out.collectPendingTasksMs = elapsed(t);
  out.pendingTasks = tasks.tasks.length;

  t = performance.now();
  const pageInfo = await computePageInformation(
    storage,
    pages,
    asRelPath('Personajes/Amigos/Sancho Panza'),
    { ignoredFolders: [] }
  );
  out.computePageInformationMs = elapsed(t);
  out.backlinks = pageInfo.backlinks.length;
  out.related = pageInfo.related.length;

  const layout = {
    inbox: asRelPath('Bitácora/Inbox'),
    actions: asRelPath('Bitácora/Acciones'),
    waiting: asRelPath('Bitácora/Espera'),
    someday: asRelPath('Bitácora/Algún día'),
    projectsFolder: asRelPath('Historias')
  };
  const overviewIndex = new WorkspaceIndex();
  await overviewIndex.update(storage, pages, []);
  t = performance.now();
  const overview = await readProductivityOverview(storage, pages, layout, NOW, {
    workspaceIndex: overviewIndex
  });
  out.productivityOverviewMs = elapsed(t);
  out.productivityProjects = overview.projects.length;

  const largest = markdownFiles[0]?.page;
  if (largest) {
    const text = readFileSync(join(ROOT, `${largest.basePath}.md`), 'utf8');
    const note = parseNote(text, '', NOW, NOW);
    const body = note?.body ?? '';
    largestBody = body;
    t = performance.now();
    parseMarkdown(body, { tables: true, math: true, githubMarkdown: true });
    out.parseLargestNoteMs = elapsed(t);
    t = performance.now();
    normalizeText(body);
    out.normalizeLargestNoteMs = elapsed(t);
  }

  if (largest) {
    const storageCopy = tempCopy(ROOT);
    try {
      const copyStorage = new NodeStorageAdapter(storageCopy.root);
      const largeRel = asRelPath(`${largest.basePath}.md`);
      const bytes = new Uint8Array(readFileSync(join(storageCopy.root, largeRel)));
      t = performance.now();
      const coldBaseline = await copyStorage.baseline(largeRel);
      out.storageBaselineColdMs = elapsed(t);
      t = performance.now();
      const warmBaseline = await copyStorage.baseline(largeRel);
      out.storageBaselineWarmMs = elapsed(t);
      t = performance.now();
      await copyStorage.hash(largeRel);
      out.storageHashWarmMs = elapsed(t);
      const modified = new Uint8Array(bytes);
      modified[0] = modified[0] === 97 ? 98 : 97;
      t = performance.now();
      await copyStorage.writeAtomic(largeRel, modified, {
        expected: warmBaseline,
        preserveMode: true
      });
      out.storageSaveLargeMs = elapsed(t);
      out.storageBaselineHashLength = coldBaseline.hash.length;
      const watcher = new NodeFileWatcher();
      const workspaceId = asWorkspaceId('don-quijote-watch');
      watcher.registerWorkspace(workspaceId, storageCopy.root);
      t = performance.now();
      const stopWatching = watcher.watch(workspaceId, () => undefined);
      out.watcherSetupMs = elapsed(t);
      stopWatching();
    } finally {
      rmSync(storageCopy.base, { recursive: true, force: true });
    }
  }

  if (largest) {
    const zipBase = mkdtempSync(join(tmpdir(), 'dq-zip-'));
    const zipFile = join(zipBase, 'Don_Quijote.zip');
    try {
      const entries: ReturnType<typeof encodeZipEntry>[] = [];
      const walk = (dir: string): void => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          if (entry.name.startsWith('.')) continue;
          const full = join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (entry.isFile()) {
            const rel = relative(ROOT, full).split(sep).join('/');
            entries.push(encodeZipEntry(rel, readFileSync(full)));
          }
        }
      };
      walk(ROOT);
      entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
      writeFileSync(zipFile, writeZipArchive(entries));
      const archive = ZipStorageAdapter.open(zipFile, { lock: true });
      const largeZipRel = asRelPath(`${largest.basePath}.md`);
      t = performance.now();
      await archive.rename(largeZipRel, asRelPath('Historias/Manuscrito renombrado.md'));
      out.zipRenameLargeMs = elapsed(t);
      archive.close();
    } finally {
      rmSync(zipBase, { recursive: true, force: true });
    }
  }

  const cacheDir = mkdtempSync(join(tmpdir(), 'dq-index-cache-'));
  try {
    const cacheStorage = new NodeStorageAdapter(cacheDir, { create: true });
    t = performance.now();
    await saveIndexSnapshot(cacheStorage, key, second.index);
    out.indexCacheSaveMs = elapsed(t);
  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }

  // Link rewrite in isolation on a throwaway copy.
  let copy = tempCopy(ROOT);
  try {
    const copyStorage = new NodeStorageAdapter(copy.root);
    t = performance.now();
    const renamed = await renamePage(
      copyStorage,
      asRelPath('Personajes/Amigos/Sancho Panza'),
      'Escudero Fiel',
      NOW
    );
    out.renameFileOnlyMs = elapsed(t);
    t = performance.now();
    const errors = await rewriteLinks(copyStorage, renamed.oldBase, renamed.newBase, NOW, []);
    out.rewriteLinksMs = elapsed(t);
    out.rewriteErrors = errors.length;
  } finally {
    rmSync(copy.base, { recursive: true, force: true });
  }

  // End-to-end service rename on another throwaway copy.
  copy = tempCopy(ROOT);
  try {
    const service = makeService(copy.base);
    await service.init();
    t = performance.now();
    const opened = await service.openNotebookPath(copy.root, 'open');
    out.serviceOpenMs = elapsed(t);
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    t = performance.now();
    const firstProperties = await service.pageProperties(ws, 'Personajes/Amigos/Sancho Panza');
    out.servicePropertiesFirstMs = elapsed(t);
    out.servicePageInfoBacklinks = firstProperties.pageInformation.backlinks.length;
    t = performance.now();
    const warmProperties = await service.pageProperties(ws, 'Personajes/Amigos/Sancho Panza');
    out.servicePropertiesWarmMs = elapsed(t);
    out.servicePageInfoRelated = warmProperties.pageInformation.related.length;
    t = performance.now();
    const firstTasks = await service.collectTasks(ws);
    out.serviceTasksFirstMs = elapsed(t);
    out.servicePendingTasks = firstTasks.tasks.length;
    t = performance.now();
    const warmTasks = await service.collectTasks(ws);
    out.serviceTasksWarmMs = elapsed(t);
    out.servicePendingTasksWarm = warmTasks.tasks.length;
    t = performance.now();
    const searchCount = await new Promise<number>((resolve, reject) => {
      let count = 0;
      service.startSearch(ws, 'bench-search', 'molinos', 1, {
        onBatch: (batch) => {
          count += (batch as { results: unknown[] }).results.length;
        },
        onDone: (info) => (info.error ? reject(new Error(info.error)) : resolve(count)),
        registerCancel: () => undefined
      });
    });
    out.serviceSearchMs = elapsed(t);
    out.serviceSearchResults = searchCount;
    if (largest && largestBody) {
      const recoverySnapshot = {
        notebookRoot: copy.root,
        relativePath: `${largest.basePath}.md`,
        draft: false,
        title: 'Manuscrito en edición',
        body: largestBody,
        capturedAt: NOW
      };
      t = performance.now();
      await service.captureRecovery(recoverySnapshot);
      out.recoveryLargeFirstMs = elapsed(t);
      t = performance.now();
      await service.captureRecovery({
        ...recoverySnapshot,
        capturedAt: '2026-12-30T12:00:01+00:00'
      });
      out.recoveryRepeatMs = elapsed(t);
      out.recoverySnapshots = (await service.listRecovery()).length;
    }
    t = performance.now();
    const result = await service.rename(ws, 'Personajes/Amigos/Sancho Panza', 'Escudero Fiel');
    out.serviceRenameMs = elapsed(t);
    out.serviceRenameNewBase = result.change?.newBase;
  } finally {
    rmSync(copy.base, { recursive: true, force: true });
  }

  console.log(JSON.stringify(out, null, 2));
}

await main();
