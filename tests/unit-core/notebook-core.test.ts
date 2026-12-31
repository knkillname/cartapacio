import { describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import { NOTE_MIME, parseNote } from '../../src/core/document/index.js';
import { defaultNotebookConfig } from '../../src/core/config/index.js';
import {
  comparePageNodes,
  createNoteWithTemplate,
  createUntitledNoteWithTemplate,
  deletePage,
  entryDays,
  findPage,
  initialPageBase,
  journalRelativePath,
  materializeDraftNote,
  monthGrid,
  movePage,
  nextUnnamedBase,
  notePaths,
  openJournalNote,
  pageDisplayTitle,
  planInitialPage,
  remapBasePath,
  renamePage,
  restoreDeletedPage,
  scanNotebook,
  slugifyTitle,
  splitNameSegments,
  unnamedPageNumber
} from '../../src/core/notebook/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-26T00:00:00+00:00';

function noteText(title: string, body = `# ${title}\n`): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

function seeded(): MemoryStorageAdapter {
  const storage = new MemoryStorageAdapter();
  storage.seedFile(asRelPath('Projects.md'), noteText('Projects'));
  storage.seedFile(asRelPath('Projects/Plan.md'), noteText('Plan'));
  storage.seedFile(asRelPath('Projects/assets/notes.md'), '# not a note\n');
  storage.seedFile(asRelPath('Journal/2026/12/2026-12-17.md'), noteText('2026-12-17'));
  storage.seedFile(asRelPath('Archive.md'), noteText('Archive'));
  storage.seedFile(asRelPath('Archive/Old.md'), noteText('Old'));
  storage.seedFile(asRelPath('loose.md'), '# plain\n');
  storage.seedFileRaw('.hidden.md', noteText('Hidden'));
  storage.seedDir(asRelPath('pictures'));
  storage.seedFile(asRelPath('pictures/pic.png'), 'png');
  storage.seedFile(asRelPath('zeta.md'), noteText('zeta'));
  storage.seedFile(asRelPath('Beta.md'), noteText('Beta'));
  return storage;
}

describe('slug and page ordering helpers', () => {
  it('ports slug, segments, unnamed, display titles, and remapping', () => {
    expect(slugifyTitle('My First Note!')).toBe('my-first-note');
    expect(slugifyTitle('  ¡¡¡  ')).toBe('note');
    expect(slugifyTitle('Café Déjà Vu')).toBe('café-déjà-vu');
    expect(splitNameSegments(' Projects / Plan \\ Sub ')).toEqual(['Projects', 'Plan', 'Sub']);
    expect(unnamedPageNumber('unnamed-page-12')).toBe(12);
    expect(unnamedPageNumber('unnamed-page-0')).toBeNull();
    expect(pageDisplayTitle(asRelPath('unnamed-page-3'))).toBe('Unnamed Page 3');
    expect(pageDisplayTitle(asRelPath('Mapa_de_personalidad'))).toBe('Mapa de personalidad');
    expect(pageDisplayTitle(asRelPath('preferences-and-plugins'))).toBe('Preferences and plugins');
    expect(pageDisplayTitle(asRelPath('2026-12-14'))).toBe('2026-12-14');
    expect(
      remapBasePath(asRelPath('Projects/Plan'), asRelPath('Projects'), asRelPath('Work'))
    ).toBe('Work/Plan');
    expect(
      remapBasePath(asRelPath('Other/Plan'), asRelPath('Projects'), asRelPath('Work'))
    ).toBeNull();
    expect(
      nextUnnamedBase(asRelPath('P'), (b) => b === 'P/unnamed-page-1' || b === 'P/unnamed-page-2')
    ).toBe('P/unnamed-page-3');
    expect(
      comparePageNodes(
        { name: 'beta', basePath: asRelPath('beta'), hasContentFile: true, subpages: [] },
        { name: 'Beta', basePath: asRelPath('Beta'), hasContentFile: true, subpages: [] }
      )
    ).toBeGreaterThan(0);
  });
});

describe('notebook scanning', () => {
  it('builds bundle/pending trees and excludes hidden, plain, ignored, and asset-only entries', async () => {
    const storage = seeded();
    const pages = await scanNotebook(storage, [asRelPath('Archive')]);
    expect(pages.map((p) => p.name)).toEqual(['Beta', 'Journal', 'Projects', 'zeta']);
    const projects = findPage(pages, asRelPath('Projects'));
    expect(projects).toMatchObject({ hasContentFile: true });
    expect(projects?.subpages.map((p) => p.name)).toEqual(['Plan']);
    expect(findPage(pages, asRelPath('Projects/assets'))).toBeNull();
    expect(findPage(pages, asRelPath('Journal/2026/12'))).toMatchObject({ hasContentFile: false });
    expect(findPage(pages, asRelPath('Archive'))).toBeNull();
    expect(findPage(pages, asRelPath('pictures'))).toBeNull();
    expect(findPage(pages, asRelPath('loose'))).toBeNull();
    expect(notePaths(pages)).toContain('Projects/Plan.md');
    expect(initialPageBase(pages, 'projects')).toBe('Projects');
    expect(initialPageBase(pages, 'Journal')).toBe('Journal');
  });

  it('supports cancellation and metadata cache reuse', async () => {
    const storage = seeded();
    let cancelled = false;
    const calls: string[] = [];
    const cache = {
      get(path: string) {
        calls.push(path);
        return undefined;
      },
      set() {}
    };
    const pages = await scanNotebook(storage, [], {
      shouldCancel: () => cancelled,
      cache: cache as never
    });
    expect(pages.length).toBeGreaterThan(0);
    expect(calls.length).toBeGreaterThan(0);
    cancelled = true;
    await expect(scanNotebook(storage, [], { shouldCancel: () => cancelled })).rejects.toThrow(
      'cancelled'
    );
  });
});

describe('notebook management and journal core', () => {
  it('creates named, nested, untitled, and template pages with headings and markers', async () => {
    const storage = new MemoryStorageAdapter();
    const p1 = await createNoteWithTemplate(storage, null, 'My First Note!', NOW, '## Notes\n');
    expect(p1).toBe('my-first-note.md');
    let text = await storage.readText(p1);
    expect(parseNote(text, 'x', NOW, NOW)?.body).toBe('# My first note\n\n## Notes\n');
    expect(text).toContain(`mime: ${NOTE_MIME}`);
    const nested = await createNoteWithTemplate(storage, null, 'Projects/Plan', NOW);
    expect(nested).toBe('projects/plan.md');
    const untitled1 = await createUntitledNoteWithTemplate(storage, null, NOW);
    expect(untitled1).toBe('unnamed-page-1.md');
    text = await storage.readText(untitled1);
    expect(text).toContain('# Unnamed Page 1');
    expect(text).not.toMatch(/^title:/mu);
    const untitled2 = await createUntitledNoteWithTemplate(storage, null, NOW);
    expect(untitled2).toBe('unnamed-page-2.md');
    await expect(createNoteWithTemplate(storage, null, 'My First Note!', NOW)).rejects.toThrow();
  });

  it('renames, moves, deletes, restores, and remaps open pages', async () => {
    const storage = new MemoryStorageAdapter();
    await createNoteWithTemplate(storage, null, 'Projects', NOW);
    await createNoteWithTemplate(storage, asRelPath('projects'), 'Plan', NOW);
    await storage.writeExclusive(
      asRelPath('projects/asset.txt'),
      new TextEncoder().encode('asset'),
      { createParents: true }
    );
    const renamed = await renamePage(
      storage,
      asRelPath('projects'),
      'Work',
      '2026-12-27T00:00:00+00:00'
    );
    expect(renamed).toEqual({ oldBase: 'projects', newBase: 'work' });
    expect(await storage.stat(asRelPath('projects.md'))).toBeNull();
    expect(await storage.readText(asRelPath('work/plan.md'))).not.toContain('title:');
    expect(await storage.readText(asRelPath('work.md'))).not.toMatch(/^title:/mu);
    expect(await storage.readText(asRelPath('work/asset.txt'))).toBe('asset');
    const pending = asRelPath('work/pending');
    await storage.mkdir(pending, { recursive: true });
    const cleared = await renamePage(storage, pending, '', NOW);
    expect(cleared.newBase).toBe('work/unnamed-page-1');
    const moved = await movePage(storage, asRelPath('work/plan'), null);
    expect(moved).toEqual({ oldBase: 'work/plan', newBase: 'plan' });
    await expect(movePage(storage, asRelPath('work'), asRelPath('work/plan'))).rejects.toThrow();
    const snapshot = await deletePage(storage, asRelPath('work'));
    expect(await storage.stat(asRelPath('work.md'))).toBeNull();
    expect(await storage.stat(asRelPath('work'))).toBeNull();
    await restoreDeletedPage(storage, snapshot);
    expect(await storage.readText(asRelPath('work/asset.txt'))).toBe('asset');
    await expect(restoreDeletedPage(storage, snapshot)).rejects.toThrow();
    await materializeDraftNote(storage, asRelPath('Draft.md'), 'Draft', 'Body unchanged', NOW);
    expect(parseNote(await storage.readText(asRelPath('Draft.md')), 'x', NOW, NOW)?.body).toBe(
      'Body unchanged'
    );
  });

  it('handles journal paths, open-or-create, and calendar grids', async () => {
    const storage = new MemoryStorageAdapter();
    expect(journalRelativePath('Journal', { year: 2026, month: 12, day: 14 })).toBe(
      'Journal/2026/12/2026-12-14.md'
    );
    expect(journalRelativePath('Diario', { year: 2025, month: 1, day: 5 })).toBe(
      'Diario/2025/01/2025-01-05.md'
    );
    const created = await openJournalNote(
      storage,
      'Journal',
      { year: 2026, month: 12, day: 14 },
      NOW,
      '## Day\n'
    );
    expect(created).toEqual({ relativePath: 'Journal/2026/12/2026-12-14.md', created: true });
    const text = await storage.readText(asRelPath('Journal/2026/12/2026-12-14.md'));
    expect(text).not.toMatch(/^title:/mu);
    expect(text).toContain('# 2026-12-14\n\n## Day');
    const reopened = await openJournalNote(
      storage,
      'Journal',
      { year: 2026, month: 12, day: 14 },
      NOW
    );
    expect(reopened.created).toBe(false);
    const grid = monthGrid(2026, 12);
    expect(grid.length % 7).toBe(0);
    expect(grid.find((cell) => cell !== null)).toEqual({ year: 2026, month: 12, day: 1 });
    expect(monthGrid(2026, 13)).toEqual([]);
    const days = await entryDays(storage, 'Journal', 2026, 12);
    expect(days.has('2026-12-14')).toBe(true);
    expect(days.has('2026-12-15')).toBe(false);
  });

  it('plans configured, namesake, pending, and created initial pages', async () => {
    const storage = new MemoryStorageAdapter();
    await createNoteWithTemplate(storage, null, 'My Notebook', NOW);
    let pages = await scanNotebook(storage);
    const existing = await planInitialPage(
      storage,
      pages,
      'My Notebook',
      defaultNotebookConfig(),
      NOW
    );
    expect(existing.target).toEqual({
      kind: 'open',
      contentPath: 'my-notebook.md',
      draft: false
    });
    expect(findPage(pages, asRelPath('my-notebook'))).not.toBeNull();

    const storage2 = new MemoryStorageAdapter();
    await createNoteWithTemplate(storage2, null, 'Home', NOW);
    await storage2.writeExclusive(
      asRelPath('Templates/Page.md'),
      new TextEncoder().encode(noteText('Template', '## Notes\n')),
      { createParents: true }
    );
    pages = await scanNotebook(storage2);
    const config = defaultNotebookConfig();
    config.initialPage = asRelPath('home.md');
    const configured = await planInitialPage(storage2, pages, 'My Notebook', config, NOW);
    expect(configured.target).toEqual({ kind: 'open', contentPath: 'home.md', draft: false });
    const missingConfig = defaultNotebookConfig();
    missingConfig.initialPage = asRelPath('Missing.md');
    missingConfig.pageTemplate = asRelPath('Templates/Page.md');
    const created = await planInitialPage(storage2, pages, 'My Notebook', missingConfig, NOW, 4);
    expect(created.notices).toEqual(['configuration-warning', 'configured-page-unavailable']);
    expect(created.target).toMatchObject({ kind: 'created', relativePath: 'my-notebook.md' });
    expect(await storage2.readText(asRelPath('my-notebook.md'))).toContain(
      '# My notebook\n\n## Notes'
    );
    const pending = await planInitialPage(
      storage2,
      [{ name: 'Pending', basePath: asRelPath('Pending'), hasContentFile: false, subpages: [] }],
      'Pending',
      defaultNotebookConfig(),
      NOW
    );
    expect(pending.target).toEqual({ kind: 'open', contentPath: 'Pending.md', draft: true });
    await storage2.writeExclusive(asRelPath('Blocked.md'), new TextEncoder().encode('# plain'));
    const blocked = await planInitialPage(storage2, [], 'Blocked', defaultNotebookConfig(), NOW);
    expect(blocked.target).toEqual({ kind: 'none' });
    expect(blocked.notices).toContain('create-failed');
  });
});
