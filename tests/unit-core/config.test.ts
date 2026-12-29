import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import {
  DEFAULT_CONFIG_TEMPLATE,
  applyConfigEdit,
  contentPathIsIgnored,
  defaultNotebookConfig,
  normalizeFolderPath,
  normalizeMarkdownPath,
  parseNotebookConfig
} from '../../src/core/config/index.js';
import {
  CAPABILITIES,
  SHELL_PLUGINS,
  defaultRequestedPreferences,
  featureActive,
  pluginActive,
  resolveFeatures,
  resolveNotebookSettings,
  resolvePlugins,
  setRequested,
  validateCapabilityDescriptors,
  validateShellPluginDescriptors
} from '../../src/core/features/index.js';

const FIXTURES = join(process.cwd(), 'tests', 'fixtures');

describe('notebook config parser', () => {
  it('parses supported settings and ignores unknown keys', () => {
    const parsed = parseNotebookConfig(
      'initial_page = "home"\nignored_folders = ["Archive", "Projects/Drafts"]\n[journal]\nfolder = "Diario"\n[page]\ntemplate = "Templates/Page.md"\n[capabilities]\nmermaid = false\n[plugins]\njournal = false\n[trash]\nretention = "7d"\n[unknown]\nfoo = 1\n'
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.load.config).toMatchObject({
      initialPage: 'home.md',
      ignoredFolders: ['Archive', 'Projects/Drafts'],
      journalFolder: 'Diario',
      pageTemplate: 'Templates/Page.md',
      capabilityOverrides: { mermaid: false },
      pluginOverrides: { journal: false },
      trashRetention: '7d'
    });
  });

  it('accepts only discrete Trash retention tokens and reports invalid values', () => {
    for (const token of ['1h', '1d', '3d', '7d', '14d', '30d']) {
      const parsed = parseNotebookConfig(`[trash]\nretention = "${token}"\n`);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.load.config.trashRetention).toBe(token);
      expect(parsed.load.diagnostics).toEqual([]);
    }
    expect(parseNotebookConfig('').ok && parseNotebookConfig('')).toMatchObject({
      ok: true,
      load: { config: { trashRetention: null } }
    });
    for (const invalid of ['"2d"', '0', '30', 'true', '""']) {
      const parsed = parseNotebookConfig(`[trash]\nretention = ${invalid}\n`);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.load.config.trashRetention).toBeNull();
      expect(parsed.load.diagnostics).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: 'trash.retention',
            problem: { kind: 'invalid-trash-retention' }
          })
        ])
      );
    }
    const badTable = parseNotebookConfig('[trash]\nretention = "1d"\nunknown = 1\n');
    expect(badTable.ok && badTable.load.config.trashRetention).toBe('1d');
  });

  it('reports per-key diagnostics while keeping valid settings', () => {
    const parsed = parseNotebookConfig(
      'initial_page = "home.md"\nignored_folders = "bad"\n[journal]\nfolder = "../escape"\n[capabilities]\nmermaid = "no"\n'
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.load.config.initialPage).toBe('home.md');
    expect(parsed.load.config.ignoredFolders).toEqual([]);
    expect(parsed.load.config.capabilityOverrides).toEqual({});
    expect(parsed.load.diagnostics.map((d) => d.key)).toEqual(
      expect.arrayContaining(['ignored_folders', 'journal.folder', 'capabilities.mermaid'])
    );
  });

  it('rejects malformed TOML and invalid/ignored paths', () => {
    expect(parseNotebookConfig('initial_page = "unterminated').ok).toBe(false);
    expect(normalizeMarkdownPath('../x').ok).toBe(false);
    expect(normalizeMarkdownPath('/abs').ok).toBe(false);
    expect(normalizeMarkdownPath('.hidden').ok).toBe(false);
    expect(normalizeMarkdownPath('home')).toMatchObject({ ok: true, path: 'home.md' });
    expect(normalizeFolderPath('Archive/')).toMatchObject({ ok: true, path: 'Archive' });
    expect(contentPathIsIgnored(asRelPath('Archive.md'), [asRelPath('Archive')])).toBe(true);
    expect(contentPathIsIgnored(asRelPath('Diario/2026/12/x.md'), [asRelPath('Archive')])).toBe(
      false
    );
  });

  it('provides a default new-notebook template with explicit own settings', () => {
    const parsed = parseNotebookConfig(DEFAULT_CONFIG_TEMPLATE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.load.config.ignoredFolders).toEqual([]);
    expect(parsed.load.config.journalFolder).toBe('Journal');
    expect(parsed.load.config.capabilityOverrides).toEqual({});
    expect(parsed.load.config.pluginOverrides).toEqual({});
  });
});

describe('format-preserving config edits', () => {
  it('preserves comments, unknown keys, and unrelated settings', () => {
    const original = readFileSync(join(FIXTURES, 'config', 'commented.toml'), 'utf8');
    const result = applyConfigEdit(original, {
      kind: 'set-capability-override',
      id: 'mermaid',
      enabled: true
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changed).toBe(true);
    expect(result.contents).toContain('# keep this comment');
    expect(result.contents).toContain('# trailing comment');
    expect(result.contents).toContain('future = true');
    expect(result.contents).toMatch(/mermaid\s*=\s*true/u);
    expect(result.load.config.capabilityOverrides.mermaid).toBe(true);
  });

  it('adds/removes overrides and own settings without pinning defaults', () => {
    let result = applyConfigEdit(DEFAULT_CONFIG_TEMPLATE, {
      kind: 'set-plugin-override',
      id: 'journal',
      enabled: false
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.contents).toContain('[plugins]');
    expect(result.load.config.pluginOverrides.journal).toBe(false);
    result = applyConfigEdit(result.contents, { kind: 'remove-plugin-override', id: 'journal' });
    expect(result.ok && result.load.config.pluginOverrides).toEqual({});

    result = applyConfigEdit(null, { kind: 'set-journal-folder', path: 'Diario' });
    expect(result.ok && result.contents).toContain('folder = "Diario"');
    result = applyConfigEdit(result.ok ? result.contents : '', {
      kind: 'add-ignored-folder',
      path: 'Archive'
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.load.config.ignoredFolders).toEqual(['Archive']);
    const afterIgnore = result.contents;
    const blocked = applyConfigEdit(afterIgnore, {
      kind: 'set-initial-page',
      path: 'Archive/home'
    });
    expect(blocked.ok).toBe(false);
    result = applyConfigEdit(afterIgnore, { kind: 'set-initial-page', path: 'home' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.load.config.initialPage).toBe('home.md');
    result = applyConfigEdit(result.contents, {
      kind: 'remove-ignored-folder',
      path: 'Archive'
    });
    expect(result.ok && result.load.config.ignoredFolders).toEqual([]);
  });

  it('does not create a config for no-op remove edits on a missing file', () => {
    const result = applyConfigEdit(null, { kind: 'remove-capability-override', id: 'mermaid' });
    expect(result).toMatchObject({ ok: true, changed: false });
  });

  it('adds, updates, and removes Trash retention without losing formatting', () => {
    const original = readFileSync(join(FIXTURES, 'config', 'commented.toml'), 'utf8');
    let result = applyConfigEdit(original, { kind: 'set-trash-retention', retention: '7d' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changed).toBe(true);
    expect(result.contents).toContain('# keep this comment');
    expect(result.contents).toContain('future = true');
    expect(result.contents).toContain('[trash]\nretention = "7d"');
    expect(result.load.config.trashRetention).toBe('7d');
    result = applyConfigEdit(result.contents, { kind: 'set-trash-retention', retention: '1h' });
    expect(result.ok && result.load.config.trashRetention).toBe('1h');
    if (!result.ok) return;
    const removed = applyConfigEdit(result.contents, {
      kind: 'set-trash-retention',
      retention: null
    });
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(removed.changed).toBe(true);
    expect(removed.contents).not.toContain('retention = "1h"');
    expect(removed.contents).toContain('# keep this comment');
    expect(removed.load.config.trashRetention).toBeNull();
    expect(applyConfigEdit(null, { kind: 'set-trash-retention', retention: null })).toMatchObject({
      ok: true,
      changed: false
    });
    expect(applyConfigEdit(null, { kind: 'set-trash-retention', retention: '30d' })).toMatchObject({
      ok: true,
      load: { config: { trashRetention: '30d' } }
    });
    expect(
      applyConfigEdit(null, { kind: 'set-trash-retention', retention: '2d' as never }).ok
    ).toBe(false);
  });
});

describe('feature registry and settings resolution', () => {
  it('registers valid capabilities and plugins with expected scopes/defaults', () => {
    expect(() => validateCapabilityDescriptors(CAPABILITIES)).not.toThrow();
    expect(() => validateShellPluginDescriptors(SHELL_PLUGINS)).not.toThrow();
    expect(CAPABILITIES.map((c) => c.id)).toEqual([
      'toc',
      'math',
      'mermaid',
      'page-information',
      'tables'
    ]);
    expect(SHELL_PLUGINS.map((p) => [p.id, p.scope, p.defaultEnabled])).toEqual([
      ['tasks-explorer', 'notebook', false],
      ['journal', 'notebook', true],
      ['productivity', 'notebook', true],
      ['github-markdown', 'notebook', true],
      ['trash', 'notebook', true],
      ['breadcrumbs', 'global', false]
    ]);
    expect(() => validateCapabilityDescriptors([{ ...CAPABILITIES[0]!, id: 'Bad_ID' }])).toThrow();
  });

  it('resolves requested features, ignores unknown ids, and overlays notebook overrides', () => {
    const requested = defaultRequestedPreferences();
    expect(featureActive(resolveFeatures(requested), 'mermaid')).toBe(true);
    const defaultPlugins = resolvePlugins(requested);
    expect(pluginActive(defaultPlugins, 'tasks-explorer')).toBe(false);
    expect(pluginActive(defaultPlugins, 'journal')).toBe(true);
    expect(pluginActive(defaultPlugins, 'productivity')).toBe(true);
    expect(pluginActive(defaultPlugins, 'github-markdown')).toBe(true);
    expect(pluginActive(defaultPlugins, 'trash')).toBe(true);
    expect(pluginActive(defaultPlugins, 'breadcrumbs')).toBe(false);
    expect(setRequested(requested, 'unknown', true)).toBe(false);

    const config = defaultNotebookConfig();
    config.ignoredFolders = [];
    config.capabilityOverrides = { mermaid: false, unknown: false };
    config.pluginOverrides = {
      'tasks-explorer': false,
      'github-markdown': false,
      breadcrumbs: true
    };
    const settings = resolveNotebookSettings(requested, config);
    expect(featureActive(settings.features, 'mermaid')).toBe(false);
    expect(pluginActive(settings.plugins, 'tasks-explorer')).toBe(false);
    expect(pluginActive(settings.plugins, 'github-markdown')).toBe(false);
    expect(pluginActive(settings.plugins, 'breadcrumbs')).toBe(false);
    expect(requested.values.mermaid).toBe(true);
    expect(settings.pluginOverrides.has('tasks-explorer')).toBe(true);
    expect(settings.pluginOverrides.has('breadcrumbs')).toBe(false);
    expect(settings.journalFolder).toBe('Journal');
  });
});
