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
    expect(result.snapshot.pages[0]?.title).toBe('My Notebook');
    expect(existsSync(join(root, 'cartapacio.toml'))).toBe(true);
    const configText = readFileSync(join(root, 'cartapacio.toml'), 'utf8');
    expect(configText).toContain('[journal]\nfolder = "Journal"');
    expect(configText).toContain('ignored_folders = []');
    const noteText = readFileSync(join(root, 'my-notebook.md'), 'utf8');
    expect(noteText).toContain(`mime: ${NOTE_MIME}`);
    expect(noteText).toContain('# My Notebook');
    expect(service.snapshot(service.requireWorkspace(result.snapshot.workspaceId)).rootName).toBe(
      'My Notebook'
    );
    const recent = await service.listRecent();
    expect(recent).toEqual([
      { root: root.replace(/^/u, '') && service.currentWorkspace()!.root, name: 'My Notebook' }
    ]);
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
    expect(journalText).toContain('title: 2026-12-14');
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
});
