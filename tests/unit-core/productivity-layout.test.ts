import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG_TEMPLATE,
  applyConfigEdit,
  defaultNotebookConfig,
  parseNotebookConfig
} from '../../src/core/config/index.js';
import {
  SHELL_PLUGINS,
  defaultRequestedPreferences,
  pluginActive,
  pluginDescriptorFor,
  resolvePlugins
} from '../../src/core/features/index.js';
import { asRelPath } from '../../src/core/model/index.js';
import {
  completeProductivityLayout,
  layoutToInput,
  productivityLayoutLocale,
  suggestProductivityLayout,
  validateProductivityLayout
} from '../../src/core/productivity/index.js';

const FIXTURES = join(process.cwd(), 'tests', 'fixtures');

describe('productivity layout suggestions', () => {
  it('provides generic localized defaults for every shipped locale', () => {
    expect(suggestProductivityLayout('en')).toEqual({
      inbox: 'Productivity/Inbox.md',
      actions: 'Productivity/Actions.md',
      waiting: 'Productivity/Waiting.md',
      someday: 'Productivity/Someday.md',
      projectsFolder: 'Projects'
    });
    expect(suggestProductivityLayout('es')).toEqual({
      inbox: 'Productividad/Bandeja de entrada.md',
      actions: 'Productividad/Acciones.md',
      waiting: 'Productividad/En espera.md',
      someday: 'Productividad/Algún día.md',
      projectsFolder: 'Proyectos'
    });
    expect(suggestProductivityLayout('fr')).toMatchObject({
      inbox: 'Productivité/Boîte de réception.md',
      projectsFolder: 'Projets'
    });
    expect(suggestProductivityLayout('de')).toMatchObject({
      inbox: 'Produktivität/Posteingang.md',
      projectsFolder: 'Projekte'
    });
    expect(suggestProductivityLayout('pt-BR')).toMatchObject({
      inbox: 'Produtividade/Caixa de entrada.md',
      projectsFolder: 'Projetos'
    });
    expect(suggestProductivityLayout('it')).toMatchObject({
      inbox: 'Produttività/Posta in arrivo.md',
      projectsFolder: 'Progetti'
    });
    expect(productivityLayoutLocale('fr-CA')).toBe('fr');
    expect(productivityLayoutLocale('pt_BR')).toBe('pt_BR');
    expect(productivityLayoutLocale('xx-YY')).toBe('en');
    expect(productivityLayoutLocale(undefined)).toBe('en');
  });

  it('normalizes suggestions to NFC and keeps generic terminology', () => {
    const layout = suggestProductivityLayout('es');
    expect(layout.someday).toBe('Productividad/Algu\u0301n di\u0301a.md'.normalize('NFC'));
    expect(Object.keys(layout)).toEqual([
      'inbox',
      'actions',
      'waiting',
      'someday',
      'projectsFolder'
    ]);
  });

  it('validates all fields and reports ignored or unsafe paths', () => {
    const input = layoutToInput(suggestProductivityLayout('en'));
    expect(validateProductivityLayout(input, [])).toMatchObject({ ok: true });
    const ignored = [asRelPath('Productivity')];
    const result = validateProductivityLayout(input, ignored);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problems.map((problem) => problem.field)).toEqual([
        'inbox',
        'actions',
        'waiting',
        'someday'
      ]);
    }
    const unsafe = validateProductivityLayout({ ...input, inbox: '../escape.md' }, []);
    expect(unsafe.ok).toBe(false);
  });

  it('exposes completeness helpers', () => {
    const config = defaultNotebookConfig();
    expect(completeProductivityLayout(config.productivityLayout)).toBeNull();
    const layout = suggestProductivityLayout('en');
    expect(
      completeProductivityLayout({
        inbox: layout.inbox,
        actions: layout.actions,
        waiting: layout.waiting,
        someday: layout.someday,
        projectsFolder: layout.projectsFolder
      })
    ).toEqual(layout);
  });
});

describe('productivity notebook configuration', () => {
  it('parses valid layout paths and reports per-key failures', () => {
    const parsed = parseNotebookConfig(`[productivity]
inbox = "Work/In.md"
actions = "Work/Next.md"
waiting = "Work/Wait.md"
someday = "Work/Later.md"
projects_folder = "Work/Projects"
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.load.config.productivityLayout).toEqual({
      inbox: 'Work/In.md',
      actions: 'Work/Next.md',
      waiting: 'Work/Wait.md',
      someday: 'Work/Later.md',
      projectsFolder: 'Work/Projects'
    });
    expect(parsed.load.diagnostics).toEqual([]);

    const bad = parseNotebookConfig(`ignored_folders = ["Archive"]
[productivity]
inbox = "Archive/in.md"
actions = 42
waiting = "../escape.md"
projects_folder = "Archive/Projects"
`);
    expect(bad.ok).toBe(true);
    if (!bad.ok) return;
    expect(bad.load.config.productivityLayout).toEqual({
      inbox: null,
      actions: null,
      waiting: null,
      someday: null,
      projectsFolder: null
    });
    expect(bad.load.diagnostics.map((entry) => entry.key)).toEqual(
      expect.arrayContaining([
        'productivity.inbox',
        'productivity.actions',
        'productivity.waiting',
        'productivity.projects_folder'
      ])
    );

    const missing = parseNotebookConfig('');
    expect(missing.ok && missing.load.config.productivityLayout).toEqual({
      inbox: null,
      actions: null,
      waiting: null,
      someday: null,
      projectsFolder: null
    });
  });

  it('edits all layout keys atomically while preserving comments and unrelated keys', () => {
    const original = readFileSync(join(FIXTURES, 'config', 'commented.toml'), 'utf8');
    const result = applyConfigEdit(original, {
      kind: 'set-productivity-layout',
      layout: layoutToInput(suggestProductivityLayout('es'))
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changed).toBe(true);
    expect(result.contents).toContain('# keep this comment');
    expect(result.contents).toContain('future = true');
    expect(result.load.config.productivityLayout.inbox).toBe('Productividad/Bandeja de entrada.md');
    expect(result.load.config.productivityLayout.projectsFolder).toBe('Proyectos');

    const failed = applyConfigEdit(original, {
      kind: 'set-productivity-layout',
      layout: { ...layoutToInput(suggestProductivityLayout('en')), waiting: '../bad.md' }
    });
    expect(failed.ok).toBe(false);

    const ignored = applyConfigEdit(original, {
      kind: 'add-ignored-folder',
      path: 'Productivity'
    });
    expect(ignored.ok).toBe(true);
    if (!ignored.ok) return;
    const blocked = applyConfigEdit(ignored.contents, {
      kind: 'set-productivity-layout',
      layout: layoutToInput(suggestProductivityLayout('en'))
    });
    expect(blocked.ok).toBe(false);
  });

  it('documents a commented productivity example in the default template', () => {
    expect(DEFAULT_CONFIG_TEMPLATE).toContain('# [productivity]');
    const parsed = parseNotebookConfig(DEFAULT_CONFIG_TEMPLATE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.load.config.productivityLayout.inbox).toBeNull();
  });
});

describe('productivity plugin registration', () => {
  it('registers a default-enabled notebook plugin with generic identity', () => {
    const descriptor = pluginDescriptorFor('productivity');
    expect(descriptor).toMatchObject({
      id: 'productivity',
      label: 'Productivity',
      defaultEnabled: true,
      scope: 'notebook',
      availability: { kind: 'available' }
    });
    expect(descriptor?.description).toBe(
      'Capture ideas, organize projects and next actions, and review commitments'
    );
    expect(SHELL_PLUGINS.map((plugin) => plugin.id)).toContain('productivity');
    const requested = defaultRequestedPreferences();
    expect(requested.values['tasks-explorer']).toBe(false);
    expect(requested.values.productivity).toBe(true);
    const plugins = resolvePlugins(requested);
    expect(pluginActive(plugins, 'productivity')).toBe(true);
    expect(pluginActive(plugins, 'tasks-explorer')).toBe(false);
  });
});
