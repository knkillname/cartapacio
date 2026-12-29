import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { findTool, MCP_TOOLS, validateCatalog } from '../../src/core/mcp/index.js';
import type { SearchBatch, SearchResult } from '../../src/core/search/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService, type ActiveWorkspace } from '../../src/electron/main/notebook/service.js';
import { McpRuntime } from '../../src/mcp/runtime.js';

const OLD = '2026-01-01T00:00:00+00:00';
const temps: string[] = [];

function tempDir(label = 'mcp-scenarios'): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `cartapacio-${label}-`)));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body = `# ${title}\n`, extraMetadata = ''): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\n${extraMetadata}created: ${OLD}\nupdated: ${OLD}\n---\n${body}`;
}

function makePaths(base: string): NodePlatformPaths {
  return new NodePlatformPaths({
    platform: 'linux',
    env: {
      XDG_CONFIG_HOME: join(base, 'xdg-config'),
      XDG_STATE_HOME: join(base, 'xdg-state'),
      XDG_DATA_HOME: join(base, 'xdg-data'),
      XDG_CACHE_HOME: join(base, 'xdg-cache')
    },
    home: base
  });
}

function makeRuntime(base: string): {
  runtime: McpRuntime;
  stateFile: string;
  preferencesFile: string;
} {
  return {
    runtime: new McpRuntime({
      service: new NotebookService({
        registry: new WorkspaceRegistry(),
        paths: makePaths(base),
        jobRunner: new InlineJobRunner(),
        persistGuiState: false
      })
    }),
    stateFile: join(base, 'xdg-state', 'cartapacio', 'state.conf'),
    preferencesFile: join(base, 'xdg-config', 'cartapacio', 'preferences.conf')
  };
}

function makeNotebook(base: string, name: string, config?: string): string {
  const dir = join(base, name);
  mkdirSync(dir, { recursive: true });
  if (config !== undefined) writeFileSync(join(dir, 'cartapacio.toml'), config);
  return dir;
}

function snapshotTree(root: string, map = new Map<string, string>()): Map<string, string> {
  if (!existsSync(root)) return map;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = join(root, entry.name);
    const rel = relative(root, full).split('\\').join('/');
    if (entry.isDirectory()) {
      map.set(`${rel}/`, 'dir');
      snapshotTree(full, map);
    } else if (entry.isFile()) {
      map.set(rel, readFileSync(full).toString('base64'));
    }
  }
  return map;
}

let searchRequest = 0;
async function desktopSearch(
  service: NotebookService,
  workspace: ActiveWorkspace,
  query: string
): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  let doneResolve: (info: { generation: number; error?: string }) => void = () => undefined;
  const done = new Promise<{ generation: number; error?: string }>((resolve) => {
    doneResolve = resolve;
  });
  service.startSearch(workspace, `desktop-search-${++searchRequest}`, query, 1, {
    onBatch: (batch) => results.push(...(batch as SearchBatch).results),
    onDone: (info) => doneResolve(info),
    registerCancel: () => undefined
  });
  const info = await done;
  if (info.error) throw new Error(info.error);
  return results;
}

async function makeDesktopService(
  base: string,
  root: string
): Promise<{ service: NotebookService; workspace: ActiveWorkspace }> {
  const service = new NotebookService({
    registry: new WorkspaceRegistry(),
    paths: makePaths(base),
    jobRunner: new InlineJobRunner(),
    persistGuiState: false
  });
  await service.init();
  const opened = await service.openNotebookPath(root, 'open');
  return { service, workspace: service.requireWorkspace(opened.snapshot.workspaceId) };
}

describe('MCP scenario coverage', () => {
  it('searches pages with the same tolerance, ranking, snippets, and exclusions as desktop search', async () => {
    const base = tempDir('mcp-search');
    const root = makeNotebook(base, 'Search', 'ignored_folders = ["Ignored"]\n');
    const files: [string, string][] = [
      ['Plan.md', note('Plan', '# Plan\n\nBody without query\n')],
      ['Plan-notes.md', note('Plan Notes', '# Plan Notes\n\nNotes\n')],
      ['Roadmap.md', note('Roadmap', '# Roadmap\n\nThe plan for launch is here.\n')],
      ['Other.md', note('Other', '# Other\n\nAnother plan mention.\n')],
      [
        'Notas.md',
        note('Notas de la página', '# Notas\n\nInformación sobre recetas de cocina y café.\n')
      ],
      ['Alpha.md', note('Alpha', '# Alpha\n\nbeta and gamma\n')],
      ['Largo.md', note('Largo', `# Largo\n\n${'Texto '.repeat(20)} ñandú ${'más '.repeat(20)}\n`)],
      ['Visible.md', note('Target', '# Target\n\nBody\n')],
      ['Ignored/Target.md', note('Target', '# Target\n\nIgnored body\n')],
      ['.Hidden/Target.md', note('Target', '# Target\n\nHidden body\n')],
      ['Plain.md', '# Plain markdown target\n'],
      ['asset.txt', 'Target asset\n'],
      ['Projects/Child.md', note('Child', '# Child\n')]
    ];
    for (const [relativePath, contents] of files) {
      mkdirSync(join(root, relativePath, '..'), { recursive: true });
      writeFileSync(join(root, relativePath), contents);
    }
    const { runtime } = makeRuntime(base);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;
    const desktop = await makeDesktopService(join(base, 'desktop'), root);

    const queries = [
      'plan',
      'PAGINA',
      'cafe',
      'recets',
      'gamma beta',
      'alpha delta',
      'nandu',
      'projects',
      'target'
    ];
    for (const query of queries) {
      const mcpResults = (await runtime.searchPages(workspaceId, query)).results;
      const desktopResults = await desktopSearch(desktop.service, desktop.workspace, query);
      expect(mcpResults, query).toEqual(desktopResults);
    }

    const cafe = (await runtime.searchPages(workspaceId, 'cafe')).results;
    expect(cafe[0]?.snippet).toContain('café');
    expect(cafe[0]?.snippet).not.toContain('\n');
    const long = (await runtime.searchPages(workspaceId, 'nandu')).results;
    expect(long[0]?.snippet.startsWith('…')).toBe(true);
    expect(long[0]?.snippet.endsWith('…')).toBe(true);
    const pending = (await runtime.searchPages(workspaceId, 'projects')).results;
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      pending: true,
      contentPath: 'Projects.md',
      rank: 'title-exact'
    });
    expect(existsSync(join(root, 'Projects.md'))).toBe(false);
    const target = (await runtime.searchPages(workspaceId, 'target')).results;
    expect(target.map((result) => result.basePath)).toEqual(['Visible']);
  });

  it('leaves notebook files and app state byte-for-byte unchanged for read-only MCP calls', async () => {
    const base = tempDir('mcp-readonly');
    const root = makeNotebook(base, 'Readonly', 'ignored_folders = ["Archive"]\n');
    mkdirSync(join(root, 'Archive'), { recursive: true });
    mkdirSync(join(root, 'Pending'), { recursive: true });
    writeFileSync(
      join(root, 'Welcome.md'),
      note('Welcome', '# Welcome\n\nHello [Other](Other.md) and [Missing](Missing.md).\n')
    );
    writeFileSync(join(root, 'Other.md'), note('Other', '# Other\n\n- [ ] Task\n'));
    writeFileSync(join(root, 'Archive', 'Hidden.md'), note('Hidden', '# Hidden\n'));
    writeFileSync(join(root, 'Pending', 'Child.md'), note('Child', '# Child\n'));
    mkdirSync(join(root, 'Welcome'), { recursive: true });
    writeFileSync(join(root, 'Welcome', 'diagram.svg'), '<svg/>');
    writeFileSync(join(root, 'Welcome', 'notes.txt'), 'asset');
    const { runtime, stateFile, preferencesFile } = makeRuntime(base);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;
    const before = snapshotTree(base);
    expect(existsSync(stateFile)).toBe(false);
    expect(existsSync(preferencesFile)).toBe(false);

    const notebooks = runtime.listNotebooks();
    expect(notebooks.notebooks).toHaveLength(1);
    const pages = runtime.listPages(workspaceId).pages;
    expect(pages.map((page) => page.path)).toEqual(
      expect.arrayContaining(['Welcome', 'Other', 'Pending'])
    );
    const read = await runtime.readPage(workspaceId, 'Welcome');
    expect(read.body).toContain('Hello');
    const pending = await runtime.readPage(workspaceId, 'Pending');
    expect(pending.pending).toBe(true);
    const classified = await runtime.classifyLink(workspaceId, 'Welcome', [
      'Other.md',
      '../escape.md'
    ]);
    expect(Object.keys(classified.results)).toHaveLength(2);
    const search = await runtime.searchPages(workspaceId, 'hello');
    expect(search.results[0]?.title).toBe('Welcome');
    const props = await runtime.getPageProperties(workspaceId, 'Welcome');
    expect(props.displayTitle).toBe('Welcome');
    const tasks = await runtime.listPendingTasks(workspaceId);
    expect(tasks.tasks).toHaveLength(1);
    const calendar = await runtime.journalCalendar(workspaceId, 2026, 12);
    expect(calendar.days).toEqual([]);
    const resources = await runtime.listResources(workspaceId, 'Welcome');
    expect(resources.resources.map((resource) => resource.name)).toEqual([
      'diagram.svg',
      'notes.txt'
    ]);
    const config = runtime.getNotebookConfig(workspaceId);
    expect(config.config.ignoredFolders).toEqual(['Archive']);
    expect(await runtime.listTrash()).toEqual({ entries: [] });
    expect(snapshotTree(base)).toEqual(before);
    expect(existsSync(stateFile)).toBe(false);
    expect(existsSync(preferencesFile)).toBe(false);
  });

  it('renames and moves pages together with bundles while rewriting links and leaving unrelated files alone', async () => {
    const base = tempDir('mcp-rename');
    const root = makeNotebook(base, 'Rename');
    mkdirSync(join(root, 'Bundle'), { recursive: true });
    writeFileSync(
      join(root, 'Bundle.md'),
      note('Bundle', '# Bundle\n\n![Asset](Bundle/asset.txt)\n')
    );
    writeFileSync(join(root, 'Bundle', 'asset.txt'), 'asset-bytes');
    writeFileSync(join(root, 'Bundle', 'Child.md'), note('Child', '# Child\n'));
    writeFileSync(
      join(root, 'Source.md'),
      note(
        'Source',
        '# Source\n\n[Bundle](Bundle.md)\n[Child](Bundle/Child.md)\n![Asset](Bundle/asset.txt)\n'
      )
    );
    const unrelated = note('Unrelated', '# Unrelated\n\nNo links here.\n');
    writeFileSync(join(root, 'Unrelated.md'), unrelated);
    const { runtime } = makeRuntime(base);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;

    const renamed = await runtime.renamePage(workspaceId, 'Bundle', 'Renamed Bundle');
    expect(renamed.path).toBe('renamed-bundle');
    expect(renamed.contentPath).toBe('renamed-bundle.md');
    expect(renamed.rewriteErrors).toEqual([]);
    expect(existsSync(join(root, 'renamed-bundle.md'))).toBe(true);
    expect(readFileSync(join(root, 'renamed-bundle', 'asset.txt'), 'utf8')).toBe('asset-bytes');
    expect(existsSync(join(root, 'renamed-bundle', 'Child.md'))).toBe(true);
    expect(existsSync(join(root, 'Bundle.md'))).toBe(false);
    expect(existsSync(join(root, 'Bundle'))).toBe(false);
    const sourceAfterRename = readFileSync(join(root, 'Source.md'), 'utf8');
    expect(sourceAfterRename).toContain(
      '[Bundle](renamed-bundle.md)\n[Child](renamed-bundle/Child.md)\n![Asset](renamed-bundle/asset.txt)'
    );
    expect(readFileSync(join(root, 'renamed-bundle.md'), 'utf8')).toContain(
      '![Asset](renamed-bundle/asset.txt)'
    );
    expect(readFileSync(join(root, 'Unrelated.md'), 'utf8')).toBe(unrelated);

    const moved = await runtime.movePage(workspaceId, 'renamed-bundle', 'Source');
    expect(moved.path).toBe('Source/renamed-bundle');
    expect(moved.contentPath).toBe('Source/renamed-bundle.md');
    expect(moved.rewriteErrors).toEqual([]);
    expect(existsSync(join(root, 'Source', 'renamed-bundle.md'))).toBe(true);
    expect(readFileSync(join(root, 'Source', 'renamed-bundle', 'asset.txt'), 'utf8')).toBe(
      'asset-bytes'
    );
    expect(existsSync(join(root, 'Source', 'renamed-bundle', 'Child.md'))).toBe(true);
    expect(existsSync(join(root, 'renamed-bundle.md'))).toBe(false);
    const sourceAfterMove = readFileSync(join(root, 'Source.md'), 'utf8');
    expect(sourceAfterMove).toContain('[Bundle](Source/renamed-bundle.md)');
    expect(sourceAfterMove).toContain('[Child](Source/renamed-bundle/Child.md)');
    expect(readFileSync(join(root, 'Unrelated.md'), 'utf8')).toBe(unrelated);
  });

  it('deletes pages into restorable Trash with exact content and bundle structure', async () => {
    const base = tempDir('mcp-delete');
    const root = makeNotebook(base, 'Delete');
    mkdirSync(join(root, 'Doomed', 'Empty'), { recursive: true });
    const content = note('Doomed', '# Doomed\n\nDelete me.\n');
    const child = note('Child', '# Child\n');
    writeFileSync(join(root, 'Doomed.md'), content);
    writeFileSync(join(root, 'Doomed', 'Child.md'), child);
    writeFileSync(join(root, 'Doomed', 'asset.bin'), Buffer.from([0, 1, 2, 255]));
    const { runtime } = makeRuntime(base);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;

    const deleted = await runtime.deletePage(workspaceId, 'Doomed');
    expect(existsSync(join(root, 'Doomed.md'))).toBe(false);
    expect(existsSync(join(root, 'Doomed'))).toBe(false);
    const trash = await runtime.listTrash();
    expect(trash.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: deleted.trashId,
          kind: 'page',
          notebookRoot: root,
          pageBase: 'Doomed'
        })
      ])
    );
    expect(await runtime.restoreTrashEntry(workspaceId, deleted.trashId)).toEqual({
      workspaceId,
      restored: true
    });
    expect(readFileSync(join(root, 'Doomed.md'), 'utf8')).toBe(content);
    expect(readFileSync(join(root, 'Doomed', 'Child.md'), 'utf8')).toBe(child);
    expect(readFileSync(join(root, 'Doomed', 'asset.bin'))).toEqual(Buffer.from([0, 1, 2, 255]));
    expect(existsSync(join(root, 'Doomed', 'Empty'))).toBe(true);
    expect((await runtime.listTrash()).entries).toHaveLength(0);
  });

  it('reads properties and updates tags, materializing pending pages only when changed', async () => {
    const base = tempDir('mcp-properties');
    const root = makeNotebook(base, 'Properties');
    mkdirSync(join(root, 'Pending'), { recursive: true });
    writeFileSync(
      join(root, 'Target.md'),
      note(
        'Target',
        '# Target\n\n[Other](Other.md)\n',
        'custom: keep\ntags:\n  - alpha\n  - beta\n'
      )
    );
    writeFileSync(
      join(root, 'Other.md'),
      note('Other', '# Other\n\n[Target](Target.md)\n', 'tags:\n  - alpha\n')
    );
    writeFileSync(join(root, 'Pending', 'Child.md'), note('Child', '# Child\n'));
    const { runtime } = makeRuntime(base);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;

    const props = await runtime.getPageProperties(workspaceId, 'Target');
    expect(props.displayTitle).toBe('Target');
    expect(props.tags).toEqual(['alpha', 'beta']);
    expect(props.tagsEditable).toBe(true);
    expect(props.pending).toBe(false);
    expect(props.pageInformation.backlinks.map((link) => link.title)).toEqual(['Other']);
    expect(props.pageInformation.seeAlso.map((link) => link.title)).toEqual(['Other']);
    expect(props.pageInformation.related.map((link) => link.title)).toEqual(['Other']);

    const updated = await runtime.setPageTags(workspaceId, 'Target', ['gamma']);
    expect(updated.properties.tags).toEqual(['gamma']);
    expect(updated.properties.created).toBe(OLD);
    expect(updated.properties.updated).not.toBe(OLD);
    const targetText = readFileSync(join(root, 'Target.md'), 'utf8');
    expect(targetText).toContain('custom: keep');
    expect(targetText).toContain('# Target');
    expect(targetText).toContain('gamma');
    expect(targetText).toContain('[Other](Other.md)');

    const pendingProps = await runtime.getPageProperties(workspaceId, 'Pending');
    expect(pendingProps.pending).toBe(true);
    expect(pendingProps.tags).toEqual([]);
    expect(existsSync(join(root, 'Pending.md'))).toBe(false);
    const pendingRead = await runtime.readPage(workspaceId, 'Pending');
    expect(pendingRead).toMatchObject({ pending: true, contentHash: null });
    const materialized = await runtime.setPageTags(workspaceId, 'Pending', ['newtag']);
    expect(materialized.properties.pending).toBe(false);
    expect(materialized.properties.tags).toEqual(['newtag']);
    expect(existsSync(join(root, 'Pending.md'))).toBe(true);
    expect(readFileSync(join(root, 'Pending.md'), 'utf8')).toContain(`mime: ${NOTE_MIME}`);
  });

  it('lists and completes tasks and opens journal entries using notebook configuration and templates', async () => {
    const base = tempDir('mcp-tasks-journal');
    const root = makeNotebook(
      base,
      'TasksJournal',
      'ignored_folders = ["Archive"]\n[journal]\nfolder = "Diario"\n[page]\ntemplate = "Templates/Page.md"\n'
    );
    mkdirSync(join(root, 'Archive'), { recursive: true });
    mkdirSync(join(root, 'Templates'), { recursive: true });
    writeFileSync(
      join(root, 'Templates', 'Page.md'),
      note('Template', '## Template Section\n\nTemplate body.\n')
    );
    writeFileSync(
      join(root, 'Main.md'),
      note('Main', '# Main\n\n- [ ] Alpha task\n- [x] Done task\n\n```md\n- [ ] Fenced\n```\n')
    );
    writeFileSync(
      join(root, 'Archive', 'Secret.md'),
      note('Secret', '# Secret\n\n- [ ] Hidden task\n')
    );
    const { runtime } = makeRuntime(base);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;
    const config = runtime.getNotebookConfig(workspaceId);
    expect(config.config.activePlugins).toEqual(
      expect.arrayContaining(['journal', 'productivity'])
    );
    expect(config.config.activePlugins).not.toContain('tasks-explorer');

    const pending = await runtime.listPendingTasks(workspaceId);
    expect(pending.tasks.map((task) => task.text)).toEqual(['Alpha task']);
    expect(pending.tasks[0]?.noteRelativePath).toBe('Main.md');
    const task = pending.tasks[0]!;
    expect(
      await runtime.completeTask(
        workspaceId,
        task.noteRelativePath,
        task.markerStart,
        task.markerEnd
      )
    ).toEqual({ ok: true });
    const mainText = readFileSync(join(root, 'Main.md'), 'utf8');
    expect(mainText).toContain('- [x] Alpha task');
    expect(mainText).toContain('- [ ] Fenced');
    expect((await runtime.listPendingTasks(workspaceId)).tasks).toHaveLength(0);

    const opened = await runtime.openJournal(workspaceId, 2026, 12, 27);
    expect(opened).toEqual({ path: 'Diario/2026/12/2026-12-27.md', created: true });
    const journalPath = join(root, 'Diario', '2026', '12', '2026-12-27.md');
    const journalText = readFileSync(journalPath, 'utf8');
    expect(journalText).toContain('title: 2026-12-27');
    expect(journalText).toContain('# 2026-12-27');
    expect(journalText).toContain('## Template Section');
    expect(journalText).toContain('Template body.');
    const again = await runtime.openJournal(workspaceId, 2026, 12, 27);
    expect(again).toEqual({ path: 'Diario/2026/12/2026-12-27.md', created: false });
    expect(readFileSync(journalPath, 'utf8')).toBe(journalText);
    expect((await runtime.journalCalendar(workspaceId, 2026, 12)).days).toEqual(['2026-12-27']);
  });

  it('adds inline resources collision-safely, rewrites links on rename, and deletes into Trash', async () => {
    const base = tempDir('mcp-resources');
    const root = makeNotebook(base, 'Resources');
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n\n[File](Page/note.txt)\n'));
    const outside = join(base, 'outside.txt');
    const { runtime } = makeRuntime(base);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;

    const added = await runtime.addResource(workspaceId, {
      path: 'Page',
      name: 'note.txt',
      text: 'first'
    });
    expect(added.resources.map((resource) => resource.name)).toContain('note.txt');
    expect(readFileSync(join(root, 'Page', 'note.txt'), 'utf8')).toBe('first');
    const collided = await runtime.addResource(workspaceId, {
      path: 'Page',
      name: 'note.txt',
      text: 'second'
    });
    expect(collided.resources.map((resource) => resource.name)).toEqual(
      expect.arrayContaining(['note-2.txt', 'note.txt'])
    );
    expect(readFileSync(join(root, 'Page', 'note.txt'), 'utf8')).toBe('first');
    expect(readFileSync(join(root, 'Page', 'note-2.txt'), 'utf8')).toBe('second');
    const binary = Buffer.from([0, 255, 10, 65]);
    const addedBinary = await runtime.addResource(workspaceId, {
      path: 'Page',
      name: 'data.bin',
      base64: binary.toString('base64')
    });
    expect(addedBinary.resources.map((resource) => resource.name)).toContain('data.bin');
    expect(readFileSync(join(root, 'Page', 'data.bin'))).toEqual(binary);

    const renamed = await runtime.renameResource(workspaceId, 'Page', 'note.txt', 'renamed.txt');
    expect(renamed.resources.map((resource) => resource.name)).toEqual(
      expect.arrayContaining(['renamed.txt', 'note-2.txt'])
    );
    expect(existsSync(join(root, 'Page', 'note.txt'))).toBe(false);
    expect(readFileSync(join(root, 'Page', 'renamed.txt'), 'utf8')).toBe('first');
    expect(readFileSync(join(root, 'Page.md'), 'utf8')).toContain('(Page/renamed.txt)');

    const deleted = await runtime.deleteResource(workspaceId, 'Page', 'renamed.txt');
    expect(deleted.relativePath).toBe('renamed.txt');
    expect(existsSync(join(root, 'Page', 'renamed.txt'))).toBe(false);
    expect(deleted.resources.map((resource) => resource.name)).not.toContain('renamed.txt');
    const trash = await runtime.listTrash();
    expect(trash.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: deleted.id,
          kind: 'resource',
          label: 'renamed.txt'
        })
      ])
    );
    expect(await runtime.restoreTrashEntry(workspaceId, deleted.id)).toEqual({
      workspaceId,
      restored: true
    });
    expect(readFileSync(join(root, 'Page', 'renamed.txt'), 'utf8')).toBe('first');

    for (const badName of ['/tmp/escape.txt', '../escape.txt', '.hidden']) {
      await expect(
        runtime.addResource(workspaceId, { path: 'Page', name: badName, text: 'x' }),
        badName
      ).rejects.toMatchObject({ code: 'invalid-arguments' });
    }
    await expect(
      runtime.addResource(workspaceId, {
        path: 'Page',
        name: 'both.txt',
        text: 'a',
        base64: 'YQ=='
      })
    ).rejects.toMatchObject({ code: 'invalid-arguments' });
    expect(existsSync(outside)).toBe(false);
    expect(existsSync(join(root, 'Page', 'both.txt'))).toBe(false);
  });

  it('restores free Trash entries and rejects collisions without overwriting or consuming the entry', async () => {
    const base = tempDir('mcp-restore');
    const root = makeNotebook(base, 'Restore');
    const original = note('Keep', '# Keep\n\nOriginal bytes.\n');
    writeFileSync(join(root, 'Keep.md'), original);
    const { runtime } = makeRuntime(base);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;

    const first = await runtime.deletePage(workspaceId, 'Keep');
    expect(await runtime.restoreTrashEntry(workspaceId, first.trashId)).toEqual({
      workspaceId,
      restored: true
    });
    expect(readFileSync(join(root, 'Keep.md'), 'utf8')).toBe(original);
    expect((await runtime.listTrash()).entries).toHaveLength(0);

    const second = await runtime.deletePage(workspaceId, 'Keep');
    const occupying = note('Keep', '# Occupying\n');
    writeFileSync(join(root, 'Keep.md'), occupying);
    await expect(runtime.restoreTrashEntry(workspaceId, second.trashId)).rejects.toMatchObject({
      code: 'already-exists'
    });
    expect(readFileSync(join(root, 'Keep.md'), 'utf8')).toBe(occupying);
    expect((await runtime.listTrash()).entries.map((entry) => entry.id)).toContain(second.trashId);
  });

  it('keeps global visual preferences outside the MCP catalog and app state writes', async () => {
    const base = tempDir('mcp-preferences');
    const root = makeNotebook(base, 'Preferences');
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n'));
    const { runtime, preferencesFile, stateFile } = makeRuntime(base);
    mkdirSync(join(base, 'xdg-config', 'cartapacio'), { recursive: true });
    const preferences = 'version=2\ncolor-theme=monokai\nbreadcrumbs=true\n';
    writeFileSync(preferencesFile, preferences);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;

    const catalogText = JSON.stringify(MCP_TOOLS);
    expect(catalogText).not.toMatch(/color.?theme|\btheme\b|preferences|global plugin/iu);
    const names = MCP_TOOLS.map((tool) => tool.name);
    expect(names.some((name) => /theme|preference|global/iu.test(name))).toBe(false);
    expect(runtime.getNotebookConfig(workspaceId).config).not.toHaveProperty('colorTheme');
    await runtime.updateNotebookConfig(workspaceId, {
      kind: 'add-ignored-folder',
      path: 'Archive'
    });
    expect(readFileSync(preferencesFile, 'utf8')).toBe(preferences);
    expect(existsSync(stateFile)).toBe(false);
  });

  it('preserves original notebook and app state when mutations fail validation, authorization, or Trash persistence', async () => {
    const base = tempDir('mcp-failures');
    const root = makeNotebook(base, 'Failures');
    const keep = note('Keep', '# Keep\n\nOriginal content.\n');
    const tags = note('Tags', '# Tags\n', 'tags: not-a-list\n');
    writeFileSync(join(root, 'Keep.md'), keep);
    writeFileSync(join(root, 'Tags.md'), tags);
    const outside = join(base, 'Outside.md');
    writeFileSync(outside, note('Outside', '# Outside\n'));
    const outsideBytes = readFileSync(outside);
    const { runtime, preferencesFile, stateFile } = makeRuntime(base);
    mkdirSync(join(base, 'xdg-config', 'cartapacio'), { recursive: true });
    const preferences = 'version=2\ncolor-theme=automatic\n';
    writeFileSync(preferencesFile, preferences);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;
    const before = snapshotTree(root);
    const trashBlocker = join(base, 'xdg-data', 'cartapacio', 'trash');
    mkdirSync(join(base, 'xdg-data', 'cartapacio'), { recursive: true });
    writeFileSync(trashBlocker, 'blocks Trash directory creation');

    await expect(
      runtime.addResource(workspaceId, {
        path: 'Keep',
        name: 'both.txt',
        text: 'a',
        base64: 'YQ=='
      })
    ).rejects.toMatchObject({ code: 'invalid-arguments' });
    await expect(
      runtime.updatePage(workspaceId, {
        path: '../Outside',
        expectedHash: '',
        body: '# Changed\n'
      })
    ).rejects.toMatchObject({ code: 'invalid-path' });
    await expect(runtime.setPageTags(workspaceId, 'Tags', ['x'])).rejects.toThrow(/not a list/iu);
    await expect(runtime.deletePage(workspaceId, 'Keep')).rejects.toMatchObject({ code: 'io' });

    expect(readFileSync(outside)).toEqual(outsideBytes);
    expect(snapshotTree(root)).toEqual(before);
    expect(readFileSync(preferencesFile, 'utf8')).toBe(preferences);
    expect(existsSync(stateFile)).toBe(false);
  });

  it('exposes only overview and raw inbox capture productivity tools without classification mutation', async () => {
    expect(validateCatalog()).toEqual([]);
    const productivityTools = MCP_TOOLS.filter((tool) => /productivity/iu.test(tool.name));
    expect(productivityTools.map((tool) => tool.name)).toEqual([
      'get_productivity_overview',
      'capture_productivity_item'
    ]);
    const overviewTool = findTool('get_productivity_overview')!;
    const captureTool = findTool('capture_productivity_item')!;
    expect(overviewTool.readOnly).toBe(true);
    expect(Object.keys(overviewTool.input.properties ?? {})).toEqual(['workspaceId']);
    expect(Object.keys(captureTool.input.properties ?? {})).toEqual(['workspaceId', 'text']);
    expect(captureTool.readOnly).not.toBe(true);
    for (const tool of MCP_TOOLS) {
      const fields = Object.keys(tool.input.properties ?? {});
      for (const forbidden of [
        'classification',
        'classified',
        'clarify',
        'destination',
        'priority',
        'projectPath',
        'status'
      ]) {
        expect(fields, tool.name).not.toContain(forbidden);
      }
    }
    const openMcp = JSON.parse(readFileSync(join(process.cwd(), 'openmcp.json'), 'utf8')) as {
      tools: Record<string, unknown>;
    };
    expect(Object.keys(openMcp.tools)).not.toEqual(
      expect.arrayContaining(['clarify_productivity_item', 'classify_productivity_item'])
    );
    expect(Object.keys(openMcp.tools)).toEqual(
      expect.arrayContaining(['get_productivity_overview', 'capture_productivity_item'])
    );

    const base = tempDir('mcp-productivity-policy');
    const root = makeNotebook(
      base,
      'Productivity',
      '[plugins]\nproductivity = true\n[productivity]\ninbox = "Productivity/Inbox.md"\nactions = "Productivity/Actions.md"\nwaiting = "Productivity/Waiting.md"\nsomeday = "Productivity/Someday.md"\nprojects_folder = "Projects"\n'
    );
    const { runtime } = makeRuntime(base);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;
    const captured = await runtime.captureProductivityItem(workspaceId, 'Call Ana');
    expect(captured.captured).toBe(true);
    const inbox = readFileSync(join(root, 'Productivity', 'Inbox.md'), 'utf8');
    expect(inbox).toContain('- Call Ana');
    expect(inbox).not.toContain('- [ ] Call Ana');
    const overview = await runtime.getProductivityOverview(workspaceId);
    expect(overview.inbox.map((item) => item.text)).toEqual(['Call Ana']);
    expect(overview.nextActions).toEqual([]);
    expect(overview.projects).toEqual([]);
    expect(existsSync(join(root, 'Productivity', 'Actions.md'))).toBe(false);
  });
});
