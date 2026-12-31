import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME, parseNote } from '../../src/core/document/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';
import type { SearchBatch } from '../../src/core/search/index.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];
function tempDir(label = 'service'): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body = `# ${title}\n`): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

function makeService(base: string): NotebookService {
  const env = {
    XDG_CONFIG_HOME: join(base, 'xdg-config'),
    XDG_STATE_HOME: join(base, 'xdg-state'),
    XDG_DATA_HOME: join(base, 'xdg-data'),
    XDG_CACHE_HOME: join(base, 'xdg-cache')
  };
  const paths = new NodePlatformPaths({ platform: 'linux', env, home: base });
  return new NotebookService({
    registry: new WorkspaceRegistry(),
    paths,
    jobRunner: new InlineJobRunner()
  });
}

describe('NotebookService open/new/restore and page operations', () => {
  it('creates a new notebook with default config and initial namesake page in Edit', async () => {
    const base = tempDir();
    const root = join(base, 'My Notebook');
    mkdirSync(root);
    const service = makeService(base);
    await service.init();
    const result = await service.openNotebookPath(root, 'new');
    expect(result.snapshot.pageCount).toBe(1);
    expect(result.opened).toEqual({
      basePath: 'my-notebook',
      contentPath: 'my-notebook.md',
      draft: true
    });
    expect(result.snapshot.pages[0]?.title).toBe('My notebook');
    expect(existsSync(join(root, 'cartapacio.toml'))).toBe(true);
    const configText = readFileSync(join(root, 'cartapacio.toml'), 'utf8');
    expect(configText).toContain('[journal]\nfolder = "Journal"');
    expect(configText).toContain('ignored_folders = []');
    const noteText = readFileSync(join(root, 'my-notebook.md'), 'utf8');
    expect(noteText).toContain(`mime: ${NOTE_MIME}`);
    expect(noteText).toContain('# My notebook');
    expect(service.snapshot(service.requireWorkspace(result.snapshot.workspaceId)).rootName).toBe(
      'My Notebook'
    );
    const recent = await service.listRecent();
    expect(recent).toEqual([
      { root: root.replace(/^/u, '') && service.currentWorkspace()!.root, name: 'My Notebook' }
    ]);
  });

  it('derives display titles from filenames and removes legacy YAML title on save', async () => {
    const base = tempDir();
    const root = join(base, 'Legacy Titles');
    mkdirSync(root);
    writeFileSync(join(root, 'Relaciones.md'), note('Informe largo', '# Cuerpo\n'));
    writeFileSync(join(root, 'Mapa_de_personalidad.md'), note('Otro título', '# Mapa\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    expect(opened.snapshot.pages.map((page) => page.title).sort()).toEqual([
      'Legacy titles',
      'Mapa de personalidad',
      'Relaciones'
    ]);
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const read = await service.readPage(ws, 'Relaciones.md');
    expect(read).toMatchObject({
      kind: 'content',
      title: 'Relaciones',
      displayTitle: 'Relaciones'
    });
    if (read.kind !== 'content') return;
    const saved = await service.savePage(ws, {
      contentPath: 'Relaciones.md',
      title: 'Ignored input title',
      body: read.body,
      baseline: read.baseline
    });
    expect(saved).toMatchObject({
      status: 'saved',
      title: 'Relaciones',
      displayTitle: 'Relaciones'
    });
    const text = readFileSync(join(root, 'Relaciones.md'), 'utf8');
    expect(text).not.toMatch(/^title:/mu);
    expect(text).toContain('# Cuerpo');
  });

  it('opens existing notebooks without creating config and restores last page', async () => {
    const base = tempDir();
    const root = join(base, 'Existing');
    mkdirSync(root);
    writeFileSync(join(root, 'Existing.md'), note('Existing', '# Existing\n'));
    writeFileSync(join(root, 'Second.md'), note('Second', '# Second\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    expect(existsSync(join(root, 'cartapacio.toml'))).toBe(false);
    expect(opened.opened?.contentPath).toBe('Existing.md');
    expect(opened.opened?.draft).toBe(false);
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const page = await service.readPage(ws, 'Second.md');
    expect(page.kind).toBe('content');
    if (page.kind !== 'content') return;
    const saved = await service.savePage(ws, {
      contentPath: 'Second.md',
      title: 'Second',
      body: '# Second\n\nUpdated body\n',
      baseline: page.baseline
    });
    expect(saved.status).toBe('saved');
    const nextService = makeService(base);
    await nextService.init();
    const restored = await nextService.initialView();
    expect(restored?.opened?.contentPath).toBe('Second.md');
    expect(restored?.opened?.draft).toBe(false);
    const recent = await nextService.listRecent();
    expect(recent[0]?.name).toBe('Existing');
  });

  it('handles configured initial page, diagnostics, new-notebook rejection, and page drafts', async () => {
    const base = tempDir();
    const root = join(base, 'Configured');
    mkdirSync(root);
    writeFileSync(join(root, 'Home.md'), note('Home', '# Home\n'));
    writeFileSync(
      join(root, 'cartapacio.toml'),
      'initial_page = "Home.md"\nunknown = 1\nignored_folders = "bad"\n'
    );
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    expect(opened.opened?.contentPath).toBe('Home.md');
    expect(opened.notices).toContain('configuration-warning');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const pending = await service.readPage(ws, 'Home/Child.md');
    expect(pending.kind).toBe('draft');
    const missing = await service.readPage(ws, 'New Idea.md', 'New Idea');
    expect(missing).toMatchObject({ kind: 'draft', pending: false, displayTitle: 'New Idea' });
    expect(existsSync(join(root, 'New Idea.md'))).toBe(false);
    const home = await service.readPage(ws, 'Home.md');
    expect(home.kind).toBe('content');
    if (home.kind !== 'content') return;
    const savedDraft = await service.savePage(ws, {
      contentPath: 'Home.md',
      title: 'Home',
      body: '# Home\n\nchanged',
      baseline: home.baseline
    });
    expect(savedDraft.status).toBe('saved');

    const nonEmpty = join(base, 'NonEmpty');
    mkdirSync(nonEmpty);
    writeFileSync(join(nonEmpty, 'Page.md'), note('Page'));
    await expect(service.openNotebookPath(nonEmpty, 'new')).rejects.toThrow(
      'must not contain pages'
    );
  });

  it('detects save conflicts safely and supports config updates and journal open', async () => {
    const base = tempDir();
    const root = join(base, 'Conflict');
    mkdirSync(root);
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const page = await service.readPage(ws, 'Page.md');
    if (page.kind !== 'content') throw new Error('expected content');
    writeFileSync(join(root, 'Page.md'), note('Changed externally', '# Changed\n'));
    const conflict = await service.savePage(ws, {
      contentPath: 'Page.md',
      title: 'Page',
      body: 'local',
      baseline: page.baseline
    });
    expect(conflict).toEqual({ status: 'conflict', conflict: 'modified-note' });
    const overwrite = await service.savePage(ws, {
      contentPath: 'Page.md',
      title: 'Page',
      body: 'local body',
      baseline: page.baseline,
      force: true
    });
    expect(overwrite.status).toBe('saved');
    const parsed = parseNote(readFileSync(join(root, 'Page.md'), 'utf8'), '', NOW, NOW);
    expect(parsed?.body).toBe('local body');

    writeFileSync(join(root, 'NonNote.md'), '# plain markdown\n');
    const nonNote = await service.savePage(ws, {
      contentPath: 'NonNote.md',
      title: 'X',
      body: 'y',
      baseline: null,
      force: true
    });
    expect(nonNote).toEqual({ status: 'conflict', conflict: 'non-note' });

    const config = await service.updateConfig(ws, {
      kind: 'set-capability-override',
      id: 'mermaid',
      enabled: false
    });
    expect(config.changed).toBe(true);
    expect(config.config.activeFeatures).not.toContain('mermaid');
    expect(readFileSync(join(root, 'cartapacio.toml'), 'utf8')).toContain('mermaid = false');

    const journal = await service.openJournal(ws, 2026, 12, 14);
    const journalText = readFileSync(join(root, 'Journal/2026/12/2026-12-14.md'), 'utf8');
    expect(journalText).not.toContain('title:');
    expect(journalText).toContain('# 2026-12-14');
    expect(journal.created).toBe(true);
    const calendar = await service.journalCalendar(ws, 2026, 12);
    expect(calendar).toContain('2026-12-14');
    expect(journal.snapshot.pageCount).toBeGreaterThan(1);
  });

  it('deletes with persistent trash, restores via undo/trash, and mutates rename/move', async () => {
    const base = tempDir();
    const root = join(base, 'Manage');
    mkdirSync(root);
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n'));
    writeFileSync(join(root, 'Target.md'), note('Target', '# Target\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const deleted = await service.deletePage(ws, 'Page');
    expect(existsSync(join(root, 'Page.md'))).toBe(false);
    expect((await service.listTrash()).length).toBe(1);
    await service.restoreDeleted(ws, deleted.deleted, deleted.trashId);
    expect(existsSync(join(root, 'Page.md'))).toBe(true);
    expect((await service.listTrash()).length).toBe(0);
    await service.deletePage(ws, 'Page');
    const restoredFromTrash = await service.restoreTrashEntry(
      ws,
      (await service.listTrash())[0]!.id
    );
    expect(restoredFromTrash.pages.some((page) => page.title === 'Page')).toBe(true);
    const renamed = await service.rename(ws, 'Target', 'Renamed');
    expect(renamed.change).toEqual({ oldBase: 'Target', newBase: 'renamed' });
    const moved = await service.move(ws, 'renamed', 'Page');
    expect(moved.change).toEqual({ oldBase: 'renamed', newBase: 'Page/renamed' });
  });

  it('rewrites referencing note links when a page is renamed and moved', async () => {
    const base = tempDir();
    const root = join(base, 'Rewrite');
    mkdirSync(join(root, 'Target'), { recursive: true });
    writeFileSync(join(root, 'Target.md'), note('Target', '# Target\n'));
    writeFileSync(join(root, 'Target', 'Child.md'), note('Child', '# Child\n'));
    writeFileSync(
      join(root, 'Source.md'),
      note('Source', '# Source\n\n[Target](Target.md) and [Child](Target/Child.md).\n')
    );
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const renamed = await service.rename(ws, 'Target', 'Renamed');
    expect(renamed.rewriteErrors ?? []).toEqual([]);
    expect(readFileSync(join(root, 'Source.md'), 'utf8')).toContain(
      '[Target](renamed.md) and [Child](renamed/Child.md).'
    );
    const moved = await service.move(ws, 'renamed', 'Page');
    expect(moved.rewriteErrors ?? []).toEqual([]);
    const sourceAfterMove = readFileSync(join(root, 'Source.md'), 'utf8');
    expect(sourceAfterMove).toContain(
      '[Target](Page/renamed.md) and [Child](Page/renamed/Child.md).'
    );
  });

  it('streams search batches, collects pending tasks excluding ignored folders, and completes tasks safely', async () => {
    const base = tempDir();
    const root = join(base, 'SearchTasks');
    mkdirSync(join(root, 'Ignored'), { recursive: true });
    writeFileSync(join(root, 'cartapacio.toml'), 'ignored_folders = ["Ignored"]\n');
    writeFileSync(
      join(root, 'Page.md'),
      note('Page', '# Page\n\n- [ ] Alpha task\n- [x] Done task\n\n```md\n- [ ] Fenced task\n```\n')
    );
    writeFileSync(join(root, 'Other.md'), note('Other', '# Other\n\nAlpha body match\n'));
    writeFileSync(
      join(root, 'Ignored', 'Hidden.md'),
      note('Hidden', '# Hidden\n\n- [ ] Hidden task\n')
    );
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    const collected = await service.collectTasks(ws);
    expect(collected.tasks.map((task) => task.text)).toEqual(['Alpha task']);
    const task = collected.tasks[0]!;

    let resolveDone: (() => void) | undefined;
    const done = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });
    const batches: SearchBatch[] = [];
    let errorMessage: string | undefined;
    service.startSearch(ws, 'req-search-test', 'alpha', 1, {
      onBatch: (batch) => batches.push(batch as SearchBatch),
      onDone: (info) => {
        errorMessage = info.error;
        resolveDone?.();
      },
      registerCancel: () => undefined
    });
    await done;
    expect(errorMessage).toBeUndefined();
    const results = batches.flatMap((batch) => batch.results);
    expect(results.map((result) => result.title).sort()).toEqual(['Other', 'Page']);
    expect(results.find((result) => result.title === 'Other')?.snippet).toContain('Alpha');

    await service.completeTask(ws, String(task.noteRelativePath), task.markerStart, task.markerEnd);
    const text = readFileSync(join(root, 'Page.md'), 'utf8');
    expect(text).toContain('- [x] Alpha task');
    expect(text).toContain('- [x] Done task');
    expect(text).toContain('- [ ] Fenced task');
    expect((await service.collectTasks(ws)).tasks).toHaveLength(0);
  });

  it('uses configured journal folders, opens existing entries unchanged, and falls back for ignored folders', async () => {
    const base = tempDir();
    const root = join(base, 'JournalConfig');
    mkdirSync(root);
    writeFileSync(
      join(root, 'cartapacio.toml'),
      'ignored_folders = ["Archive"]\n[journal]\nfolder = "Diario"\n'
    );
    writeFileSync(join(root, 'Home.md'), note('Home', '# Home\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const created = await service.openJournal(ws, 2026, 12, 14);
    expect(created.created).toBe(true);
    expect(created.relativePath).toBe('Diario/2026/12/2026-12-14.md');
    const existingText = readFileSync(join(root, created.relativePath), 'utf8');
    expect(existingText).not.toContain('title:');
    expect(existingText).toContain('# 2026-12-14');
    const existing = await service.openJournal(ws, 2026, 12, 14);
    expect(existing.created).toBe(false);
    expect(readFileSync(join(root, created.relativePath), 'utf8')).toBe(existingText);
    expect(await service.journalCalendar(ws, 2026, 12)).toEqual(['2026-12-14']);

    const fallbackRoot = join(base, 'JournalFallback');
    mkdirSync(fallbackRoot);
    writeFileSync(
      join(fallbackRoot, 'cartapacio.toml'),
      'ignored_folders = ["Archive"]\n[journal]\nfolder = "Archive/Daily"\n'
    );
    writeFileSync(join(fallbackRoot, 'Home.md'), note('Home', '# Home\n'));
    const fallbackOpened = await service.openNotebookPath(fallbackRoot, 'open');
    expect(
      fallbackOpened.snapshot.config.diagnostics.some((item) => item.key === 'journal.folder')
    ).toBe(true);
    const fallbackWs = service.requireWorkspace(fallbackOpened.snapshot.workspaceId);
    const fallback = await service.openJournal(fallbackWs, 2026, 12, 15);
    expect(fallback.relativePath).toBe('Journal/2026/12/2026-12-15.md');
    expect(existsSync(join(fallbackRoot, 'Journal/2026/12/2026-12-15.md'))).toBe(true);
  });

  it('reads page properties with page information and saves tags safely including pending pages', async () => {
    const base = tempDir();
    const root = join(base, 'Properties');
    mkdirSync(join(root, 'Pending'), { recursive: true });
    writeFileSync(
      join(root, 'Target.md'),
      note('Target', '# Target\n\n[Other](Other.md)\n').replace(
        'updated: 2026-12-26T00:00:00+00:00',
        'tags:\n  - alpha\n  - beta\nupdated: 2026-12-26T00:00:00+00:00'
      )
    );
    writeFileSync(
      join(root, 'Other.md'),
      note('Other', '# Other\n\n[Target](Target.md)\n').replace(
        'updated: 2026-12-26T00:00:00+00:00',
        'tags:\n  - alpha\nupdated: 2026-12-26T00:00:00+00:00'
      )
    );
    writeFileSync(
      join(root, 'Odd.md'),
      note('Odd', '# Odd\n').replace(
        'updated: 2026-12-26T00:00:00+00:00',
        'tags: not-a-list\nupdated: 2026-12-26T00:00:00+00:00'
      )
    );
    writeFileSync(join(root, 'Pending', 'Child.md'), note('Child', '# Child\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    const props = await service.pageProperties(ws, 'Target');
    expect(props.displayTitle).toBe('Target');
    expect(props.tags).toEqual(['alpha', 'beta']);
    expect(props.tagsEditable).toBe(true);
    expect(props.created).not.toBeNull();
    expect(props.pending).toBe(false);
    expect(props.pageInformation.backlinks.map((link) => link.title)).toEqual(['Other']);
    expect(props.pageInformation.seeAlso.map((link) => link.title)).toEqual(['Other']);
    expect(props.pageInformation.related.map((link) => link.title)).toEqual(['Other']);
    expect(props.pageInformation.facts).toMatchObject({
      title: 'Target',
      path: 'Target.md',
      tags: ['alpha', 'beta'],
      headingCount: 1
    });

    const saved = await service.savePageTags(ws, 'Target', ['gamma']);
    expect(saved.properties.tags).toEqual(['gamma']);
    expect(saved.properties.pageInformation.related).toEqual([]);
    expect(saved.properties.pageInformation.facts.tags).toEqual(['gamma']);
    expect(saved.properties.updated).not.toBe(props.updated);
    const savedText = readFileSync(join(root, 'Target.md'), 'utf8');
    expect(savedText).toContain('gamma');
    expect(savedText).toContain('# Target');
    expect(savedText).toContain('created: 2026-12-26T00:00:00+00:00');

    const odd = await service.pageProperties(ws, 'Odd');
    expect(odd.tagsEditable).toBe(false);
    expect(odd.pageInformation.facts.tagsSupported).toBe(false);
    const oddBefore = readFileSync(join(root, 'Odd.md'), 'utf8');
    await expect(service.savePageTags(ws, 'Odd', ['new'])).rejects.toThrow(/not a list/i);
    expect(readFileSync(join(root, 'Odd.md'), 'utf8')).toBe(oddBefore);

    const pending = await service.pageProperties(ws, 'Pending');
    expect(pending.pending).toBe(true);
    expect(pending.tags).toEqual([]);
    expect(pending.created).toBeNull();
    const materialized = await service.savePageTags(ws, 'Pending', ['first']);
    expect(materialized.properties.pending).toBe(false);
    expect(materialized.properties.tags).toEqual(['first']);
    expect(
      materialized.snapshot.pages.some((page) => page.basePath === 'Pending' && page.hasContentFile)
    ).toBe(true);
    expect(readFileSync(join(root, 'Pending.md'), 'utf8')).toContain(`mime: ${NOTE_MIME}`);
  });

  it('lists/manages page resources with pending materialization, link rewrites, trash undo, and collisions', async () => {
    const base = tempDir();
    const root = join(base, 'Resources');
    mkdirSync(join(root, 'X', 'Plan'), { recursive: true });
    mkdirSync(join(root, 'Pending'), { recursive: true });
    mkdirSync(join(root, 'Cancel'), { recursive: true });
    writeFileSync(join(root, 'X.md'), note('X', '# X\n\n![Diagram](X/diagram.svg)\n'));
    writeFileSync(join(root, 'X', 'diagram.svg'), '<svg>one</svg>');
    writeFileSync(join(root, 'X', 'notes.md'), '# not a note\n');
    writeFileSync(join(root, 'X', 'Plan.md'), note('Plan', '# Plan\n'));
    writeFileSync(join(root, 'X', 'Plan', 'asset.bin'), 'binary');
    writeFileSync(join(root, 'X.jpg'), 'loose');
    writeFileSync(join(root, 'Pending', 'Child.md'), note('Child', '# Child\n'));
    writeFileSync(join(root, 'Cancel', 'Child.md'), note('Child', '# Child\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    let listed = await service.listResources(ws, 'X');
    expect(listed.map((entry) => String(entry.relativePath))).toEqual(['diagram.svg', 'notes.md']);
    expect(listed[0]?.kind).toBe('image');

    const renamed = await service.renameResource(ws, 'X', 'diagram.svg', 'figure.svg');
    expect(renamed.rewriteErrors ?? []).toEqual([]);
    expect(existsSync(join(root, 'X', 'figure.svg'))).toBe(true);
    expect(readFileSync(join(root, 'X.md'), 'utf8')).toContain('(X/figure.svg)');
    await expect(service.renameResource(ws, 'X', 'figure.svg', 'notes.md')).rejects.toThrow(
      /already exists/i
    );
    expect(existsSync(join(root, 'X', 'figure.svg'))).toBe(true);

    const deleted = await service.deleteResource(ws, 'X', 'figure.svg');
    expect(existsSync(join(root, 'X', 'figure.svg'))).toBe(false);
    expect(await service.listTrash()).toEqual([
      expect.objectContaining({ id: deleted.id, kind: 'resource', label: 'figure.svg' })
    ]);
    await service.restoreTrashEntry(ws, deleted.id!);
    expect(readFileSync(join(root, 'X', 'figure.svg'), 'utf8')).toBe('<svg>one</svg>');
    expect(await service.listTrash()).toHaveLength(0);

    const deletedAgain = await service.deleteResource(ws, 'X', 'figure.svg');
    writeFileSync(join(root, 'X', 'figure.svg'), 'occupying');
    await expect(service.restoreTrashEntry(ws, deletedAgain.id!)).rejects.toThrow(/exists/i);
    expect(readFileSync(join(root, 'X', 'figure.svg'), 'utf8')).toBe('occupying');
    expect(await service.listTrash()).toHaveLength(1);
    await service.deleteTrash(ws, deletedAgain.id!);

    const added = await service.addResources(
      ws,
      'Pending',
      [
        { name: 'photo.png', bytes: new TextEncoder().encode('one') },
        { name: 'photo.png', bytes: new TextEncoder().encode('two') }
      ],
      'Pending Ideas'
    );
    expect(added.cancelled).toBeUndefined();
    expect(readFileSync(join(root, 'Pending.md'), 'utf8')).toContain(`mime: ${NOTE_MIME}`);
    expect(readFileSync(join(root, 'Pending.md'), 'utf8')).not.toContain('title:');
    expect(readFileSync(join(root, 'Pending.md'), 'utf8')).toContain('# Pending');
    expect(readFileSync(join(root, 'Pending', 'photo.png'), 'utf8')).toBe('one');
    expect(readFileSync(join(root, 'Pending', 'photo-2.png'), 'utf8')).toBe('two');
    listed = await service.listResources(ws, 'Pending');
    expect(listed.map((entry) => String(entry.relativePath))).toEqual(['photo-2.png', 'photo.png']);
    expect(
      added.snapshot.pages.some((page) => page.basePath === 'Pending' && page.hasContentFile)
    ).toBe(true);

    const cancelled = await service.addResources(ws, 'Cancel', [], 'Cancel');
    expect(cancelled.cancelled).toBe(true);
    expect(existsSync(join(root, 'Cancel.md'))).toBe(false);
  });

  it('rejects page trash restore collisions without overwriting and keeps the entry', async () => {
    const base = tempDir();
    const root = join(base, 'TrashCollision');
    mkdirSync(root);
    writeFileSync(join(root, 'Keep.md'), note('Keep', '# Keep\n'));
    writeFileSync(join(root, 'Other.md'), note('Other', '# Other\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const deleted = await service.deletePage(ws, 'Keep');
    writeFileSync(join(root, 'Keep.md'), note('Keep', '# Occupying\n'));
    await expect(service.restoreTrashEntry(ws, deleted.trashId!)).rejects.toMatchObject({
      code: 'already-exists'
    });
    expect(readFileSync(join(root, 'Keep.md'), 'utf8')).toContain('# Occupying');
    expect(await service.listTrash()).toHaveLength(1);
    await service.deleteTrash(ws, deleted.trashId!);
    expect(await service.listTrash()).toHaveLength(0);
  });
});
