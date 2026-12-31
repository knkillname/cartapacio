import { describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import { NOTE_MIME, parseNote } from '../../src/core/document/index.js';
import { defaultNotebookConfig, parseNotebookConfig } from '../../src/core/config/index.js';
import {
  defaultRequestedPreferences,
  featureActive,
  resolveNotebookSettings
} from '../../src/core/features/index.js';
import {
  createNoteWithTemplate,
  createUntitledNoteWithTemplate,
  findPage,
  notePaths,
  openJournalNote,
  planInitialPage,
  resolveTemplateBody,
  scanNotebook
} from '../../src/core/notebook/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-26T00:00:00+00:00';

function noteText(title: string, body = `# ${title}\n`, extra: string[] = []): string {
  const lines = [
    '---',
    `mime: ${NOTE_MIME}`,
    `title: ${title}`,
    ...extra,
    `created: ${NOW}`,
    `updated: ${NOW}`,
    '---',
    body
  ];
  return lines.join('\n');
}

describe('notebook configuration scenarios', () => {
  it('does not list cartapacio.toml as a notebook page', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('cartapacio.toml'), 'initial_page = "Home.md"\n');
    storage.seedFile(asRelPath('Home.md'), noteText('Home'));
    const pages = await scanNotebook(storage);
    expect(notePaths(pages).map(String)).toEqual(['Home.md']);
    expect(findPage(pages, asRelPath('cartapacio.toml'))).toBeNull();
    expect(findPage(pages, asRelPath('cartapacio'))).toBeNull();
  });

  it('opens a configured nested initial page without an extension', async () => {
    const parsed = parseNotebookConfig('initial_page = "Projects/Inicio"\n');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.load.config.initialPage).toBe('Projects/Inicio.md');

    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('Notebook.md'), noteText('Notebook'));
    storage.seedFile(asRelPath('Projects/Inicio.md'), noteText('Inicio', '# Inicio\n'));
    const pages = await scanNotebook(storage);
    const plan = await planInitialPage(storage, pages, 'Notebook', parsed.load.config, NOW);
    expect(plan.target).toEqual({
      kind: 'open',
      contentPath: 'Projects/Inicio.md',
      draft: false
    });
    expect(plan.notices).toEqual([]);
  });

  it('falls back with a warning when the configured initial page is unreadable', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('Notebook.md'), noteText('Notebook'));
    storage.seedFile(asRelPath('Broken.md'), '# Plain Markdown\n');
    const config = defaultNotebookConfig();
    config.initialPage = asRelPath('Broken.md');
    const pages = await scanNotebook(storage);
    const plan = await planInitialPage(storage, pages, 'Notebook', config, NOW);
    expect(plan.target).toEqual({
      kind: 'open',
      contentPath: 'Notebook.md',
      draft: false
    });
    expect(plan.notices).toEqual(['configured-page-unavailable']);
    expect(await storage.readText(asRelPath('Broken.md'))).toBe('# Plain Markdown\n');
  });

  it('rejects invalid initial page paths while keeping other valid settings', () => {
    const invalidValues = [
      'initial_page = "/tmp/home.md"',
      'initial_page = "../escape.md"',
      'initial_page = ""',
      'initial_page = 42'
    ];
    for (const invalid of invalidValues) {
      const parsed = parseNotebookConfig(`${invalid}\nignored_folders = ["Archive"]\n`);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(parsed.load.config.initialPage).toBeNull();
      expect(parsed.load.config.ignoredFolders).toEqual(['Archive']);
      expect(parsed.load.diagnostics.map((item) => item.key)).toContain('initial_page');
    }
  });

  it('rejects a configured initial page inside an ignored folder and uses namesake fallback', async () => {
    const parsed = parseNotebookConfig(
      'initial_page = "Archive/Home.md"\nignored_folders = ["Archive"]\n'
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.load.config.initialPage).toBeNull();
    expect(parsed.load.diagnostics).toEqual([
      { key: 'initial_page', problem: { kind: 'path-inside-ignored-folder' } }
    ]);

    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('Notebook.md'), noteText('Notebook'));
    storage.seedFile(asRelPath('Archive/Home.md'), noteText('Archived'));
    const pages = await scanNotebook(storage, parsed.load.config.ignoredFolders);
    const plan = await planInitialPage(
      storage,
      pages,
      'Notebook',
      parsed.load.config,
      NOW,
      parsed.load.diagnostics.length
    );
    expect(plan.target).toEqual({
      kind: 'open',
      contentPath: 'Notebook.md',
      draft: false
    });
    expect(plan.notices).toEqual(['configuration-warning']);
  });

  it('inherits global capability defaults when the notebook has no override', () => {
    const requested = defaultRequestedPreferences();
    const parsed = parseNotebookConfig('ignored_folders = []\n');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const settings = resolveNotebookSettings(requested, parsed.load.config);
    expect(featureActive(settings.features, 'mermaid')).toBe(true);
    expect(settings.capabilityOverrides.size).toBe(0);
  });

  it('keeps sibling pages visible when a nested ignored folder is excluded', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('Projects/Main.md'), noteText('Main'));
    storage.seedFile(asRelPath('Projects/Other.md'), noteText('Other'));
    storage.seedFile(asRelPath('Projects/Drafts/Draft.md'), noteText('Draft'));
    storage.seedFile(asRelPath('Projects/Drafts/Deep/Child.md'), noteText('Child'));
    const pages = await scanNotebook(storage, [asRelPath('Projects/Drafts')]);
    expect(findPage(pages, asRelPath('Projects/Main'))).not.toBeNull();
    expect(findPage(pages, asRelPath('Projects/Other'))).not.toBeNull();
    expect(findPage(pages, asRelPath('Projects/Drafts'))).toBeNull();
    expect(findPage(pages, asRelPath('Projects/Drafts/Deep'))).toBeNull();
  });

  it('skips invalid ignored folder entries with diagnostics while applying valid settings', () => {
    const parsed = parseNotebookConfig(
      'ignored_folders = ["Valid", "/abs", "../escape", 5]\n[journal]\nfolder = "Diario"\n'
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.load.config.ignoredFolders).toEqual(['Valid']);
    expect(parsed.load.config.journalFolder).toBe('Diario');
    const ignoredDiagnostics = parsed.load.diagnostics.filter(
      (item) => item.key === 'ignored_folders'
    );
    expect(ignoredDiagnostics.map((item) => item.problem.kind)).toEqual([
      'folder-entry-invalid-path',
      'folder-entry-invalid-path',
      'folder-entry-not-string'
    ]);
  });

  it('applies a valid page template to new page, subpage, initial page, and journal flows', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('Parent.md'), noteText('Parent'));
    storage.seedFile(
      asRelPath('Templates/Page.md'),
      noteText('Template', '## Notes\n\n- [ ] Fill in\n')
    );
    const resolved = await resolveTemplateBody(storage, asRelPath('Templates/Page.md'));
    expect(resolved.unavailable).toBe(false);
    const templateBody = resolved.body;
    expect(templateBody).toContain('## Notes');

    const namedPath = await createNoteWithTemplate(
      storage,
      null,
      'Project Plan',
      NOW,
      templateBody
    );
    expect(parseNote(await storage.readText(namedPath), '', NOW, NOW)?.body).toBe(
      '# Project plan\n\n## Notes\n\n- [ ] Fill in\n'
    );

    const subpagePath = await createUntitledNoteWithTemplate(
      storage,
      asRelPath('Parent'),
      NOW,
      templateBody
    );
    expect(subpagePath).toBe('Parent/unnamed-page-1.md');
    expect(parseNote(await storage.readText(subpagePath), '', NOW, NOW)?.body).toContain(
      '# Unnamed Page 1\n\n## Notes'
    );

    const config = defaultNotebookConfig();
    config.pageTemplate = asRelPath('Templates/Page.md');
    const plan = await planInitialPage(storage, [], 'Missing Notebook', config, NOW);
    expect(plan.target.kind).toBe('created');
    if (plan.target.kind !== 'created') return;
    expect(parseNote(await storage.readText(plan.target.relativePath), '', NOW, NOW)?.body).toBe(
      '# Missing notebook\n\n## Notes\n\n- [ ] Fill in\n'
    );

    const journal = await openJournalNote(
      storage,
      'Journal',
      { year: 2026, month: 12, day: 14 },
      NOW,
      templateBody
    );
    expect(parseNote(await storage.readText(journal.relativePath), '', NOW, NOW)?.body).toBe(
      '# 2026-12-14\n\n## Notes\n\n- [ ] Fill in\n'
    );
  });

  it('does not copy template front matter into created pages', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(
      asRelPath('Templates/Page.md'),
      noteText('Template Title', '## Notes\n', [
        'custom: kept-on-template',
        'tags:',
        '  - template-only'
      ])
    );
    const templateBody = (await resolveTemplateBody(storage, asRelPath('Templates/Page.md'))).body;
    const createdPath = await createNoteWithTemplate(
      storage,
      null,
      'Project Plan',
      NOW,
      templateBody
    );
    const text = await storage.readText(createdPath);
    const parsed = parseNote(text, '', NOW, NOW);
    expect(parsed?.metadata.title).toBeUndefined();
    expect(parsed?.metadata.mime).toBe(NOTE_MIME);
    expect(parsed?.metadata.created).toBe(NOW);
    expect(parsed?.metadata.updated).toBe(NOW);
    expect(parsed?.metadata.custom).toBeUndefined();
    expect(parsed?.metadata.tags).toBeUndefined();
    expect(text).not.toContain('Template Title');
    expect(parsed?.body).toBe('# Project plan\n\n## Notes\n');
  });

  it('falls back to a heading-only page with a warning when the template is missing or not a note', async () => {
    for (const templateState of ['missing', 'plain'] as const) {
      const storage = new MemoryStorageAdapter();
      if (templateState === 'plain') {
        storage.seedFile(asRelPath('Templates/Page.md'), '# Plain Markdown\n');
      }
      const config = defaultNotebookConfig();
      config.pageTemplate = asRelPath('Templates/Page.md');
      const plan = await planInitialPage(storage, [], 'My Notebook', config, NOW);
      expect(plan.notices).toEqual(['template-unavailable']);
      expect(plan.target.kind).toBe('created');
      if (plan.target.kind !== 'created') continue;
      expect(parseNote(await storage.readText(plan.target.relativePath), '', NOW, NOW)?.body).toBe(
        '# My notebook\n'
      );
    }
  });
});
