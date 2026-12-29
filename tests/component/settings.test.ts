// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { CAPABILITIES, SHELL_PLUGINS } from '../../src/core/features/index';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type {
  AppPreferencesDto,
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageDto,
  PageReadResult
} from '../../src/core/model/app.js';

function page(
  basePath: string,
  contentPath: string,
  hasContentFile = true,
  subpages: PageDto[] = []
): PageDto {
  return {
    basePath: basePath as never,
    contentPath: contentPath as never,
    name: basePath.split('/').at(-1)!,
    title: basePath.split('/').at(-1)!,
    pending: false,
    hasContentFile,
    subpages
  };
}

interface State {
  preferences: AppPreferencesDto;
  journalFolder: string;
  pageTemplate: string | null;
  productivityLayout: {
    inbox: null;
    actions: null;
    waiting: null;
    someday: null;
    projectsFolder: null;
  };
  ignoredFolders: string[];
  capabilityOverrides: Record<string, boolean>;
  pluginOverrides: Record<string, boolean>;
  diagnostics: { key: string; kind: string }[];
  pages: PageDto[];
  generation: number;
  preferencesError: string | null;
  configError: string | null;
  snapshot: NotebookSnapshotDto;
  calls: { channel: string; payload: unknown }[];
}

function buildSnapshot(state: State): NotebookSnapshotDto {
  const activeFeatures = CAPABILITIES.filter((descriptor) => {
    const enabled =
      state.capabilityOverrides[descriptor.id] ??
      state.preferences.requested[descriptor.id] ??
      descriptor.defaultEnabled;
    return descriptor.availability.kind === 'available' && enabled;
  }).map((descriptor) => descriptor.id);
  const activePlugins = SHELL_PLUGINS.filter((descriptor) => {
    const override =
      descriptor.scope === 'notebook' ? state.pluginOverrides[descriptor.id] : undefined;
    const enabled =
      override ?? state.preferences.requested[descriptor.id] ?? descriptor.defaultEnabled;
    return descriptor.availability.kind === 'available' && enabled;
  }).map((descriptor) => descriptor.id);
  const filterPages = (nodes: PageDto[]): PageDto[] => {
    const result: PageDto[] = [];
    for (const node of nodes) {
      const base = String(node.basePath);
      if (state.ignoredFolders.some((folder) => base === folder || base.startsWith(`${folder}/`))) {
        continue;
      }
      result.push({ ...node, subpages: filterPages(node.subpages) });
    }
    return result;
  };
  const pages = filterPages(state.pages);
  const count = (nodes: PageDto[]): number =>
    nodes.reduce((total, node) => total + 1 + count(node.subpages), 0);
  state.snapshot = {
    workspaceId: 'ws-settings' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation: ++state.generation,
    pageCount: count(pages),
    config: {
      initialPage: null,
      ignoredFolders: [...state.ignoredFolders],
      journalFolder: state.journalFolder,
      pageTemplate: state.pageTemplate,
      productivityLayout: {
        inbox: null,
        actions: null,
        waiting: null,
        someday: null,
        projectsFolder: null
      },
      capabilityOverrides: { ...state.capabilityOverrides },
      pluginOverrides: { ...state.pluginOverrides },
      diagnostics: [...state.diagnostics],
      activeFeatures,
      activePlugins,
      capabilityOverrideIds: Object.keys(state.capabilityOverrides),
      pluginOverrideIds: Object.keys(state.pluginOverrides)
    },
    pages
  };
  return state.snapshot;
}

function installBridge(state: State) {
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    state.calls.push({ channel, payload });
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') return { open: true };
    if (channel === 'notebook:get-snapshot') {
      return {
        snapshot: state.snapshot,
        opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
        notices: []
      } satisfies NotebookOpenResult;
    }
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'resources:list') return [];
    if (channel === 'notebook:refresh') return state.snapshot;
    if (channel === 'preferences:load') return state.preferences;
    if (channel === 'preferences:save') {
      if (state.preferencesError) throw new Error(state.preferencesError);
      const data = payload as { colorTheme?: string; requested?: Record<string, unknown> };
      if (data.colorTheme)
        state.preferences = { ...state.preferences, colorTheme: data.colorTheme };
      if (data.requested) {
        state.preferences = {
          ...state.preferences,
          requested: {
            ...state.preferences.requested,
            ...(data.requested as Record<string, boolean>)
          }
        };
      }
      buildSnapshot(state);
      return state.preferences;
    }
    if (channel === 'config:update') {
      if (state.configError) throw new Error(state.configError);
      const edit = (payload as { edit: Record<string, unknown> }).edit;
      switch (edit.kind) {
        case 'set-journal-folder':
          state.journalFolder = (edit.path as string | null) ?? 'Journal';
          break;
        case 'set-page-template': {
          const path = edit.path as string | null;
          if (path !== null && (path.includes('..') || !path.endsWith('.md'))) {
            throw new Error('path must be a valid notebook-relative Markdown path');
          }
          state.pageTemplate = path ?? null;
          break;
        }
        case 'add-ignored-folder': {
          const path = String(edit.path);
          if (path.includes('..')) throw new Error('folder must be a valid notebook-relative path');
          if (!state.ignoredFolders.includes(path)) state.ignoredFolders.push(path);
          state.ignoredFolders.sort();
          break;
        }
        case 'remove-ignored-folder':
          state.ignoredFolders = state.ignoredFolders.filter((folder) => folder !== edit.path);
          break;
        case 'set-capability-override':
          state.capabilityOverrides[String(edit.id)] = Boolean(edit.enabled);
          break;
        case 'remove-capability-override':
          delete state.capabilityOverrides[String(edit.id)];
          break;
        case 'set-plugin-override':
          state.pluginOverrides[String(edit.id)] = Boolean(edit.enabled);
          break;
        case 'remove-plugin-override':
          delete state.pluginOverrides[String(edit.id)];
          break;
      }
      return { ...buildSnapshot(state), changed: true };
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      const body = `# ${data.contentPath.replace(/\.md$/u, '')}\n`;
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.contentPath.replace(/\.md$/u, ''),
        displayTitle: data.contentPath.replace(/\.md$/u, ''),
        body,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'h', size: body.length, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    return {};
  });
  window.cartapacio = {
    platform: 'linux',
    appReady: vi.fn(),
    request: request as never,
    cancel: vi.fn(async () => true),
    onEvent: vi.fn(() => () => undefined),
    resolveClose: vi.fn(),
    onBeforeClose: vi.fn(() => () => undefined),
    onOpenPath: vi.fn(() => () => undefined),
    onOpenPathError: vi.fn(() => () => undefined)
  };
  return request;
}

function freshState(): State {
  const requested: Record<string, boolean> = {};
  for (const descriptor of CAPABILITIES) requested[descriptor.id] = descriptor.defaultEnabled;
  for (const descriptor of SHELL_PLUGINS) requested[descriptor.id] = descriptor.defaultEnabled;
  const state: State = {
    preferences: { colorTheme: 'automatic', requested },
    journalFolder: 'Journal',
    pageTemplate: null,
    productivityLayout: {
      inbox: null,
      actions: null,
      waiting: null,
      someday: null,
      projectsFolder: null
    },
    ignoredFolders: [],
    capabilityOverrides: {},
    pluginOverrides: {},
    diagnostics: [],
    pages: [
      page('Current', 'Current.md'),
      page('Templates', 'Templates.md', false, [page('Templates/Page', 'Templates/Page.md')])
    ],
    generation: 1,
    preferencesError: null,
    configError: null,
    snapshot: null as never,
    calls: []
  };
  buildSnapshot(state);
  return state;
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
});

async function menuAction(wrapper: ReturnType<typeof mount>, label: string): Promise<void> {
  await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
  const item = wrapper.findAll('[role="menuitem"]').find((entry) => entry.text().trim() === label);
  if (item) await item.trigger('click');
}

function overrideRow(dialog: Element, label: string): Element {
  const row = Array.from(dialog.querySelectorAll('.cp-settings-override')).find(
    (element) => element.querySelector('label')?.textContent?.trim() === label
  );
  if (!row) throw new Error(`override row not found: ${label}`);
  return row;
}

function switchInput(row: Element): HTMLInputElement {
  return row.querySelector('input[role="switch"]') as HTMLInputElement;
}

function toggleSwitch(row: Element, checked: boolean): void {
  const input = switchInput(row);
  input.checked = checked;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Preferences dialog', () => {
  it('selects alphabetical color theme, toggles global plugin immediately, handles save failure, and closes with Esc', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    await menuAction(wrapper, 'Preferences');
    await flushPromises();
    let dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Preferences"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    const select = dialog.querySelector('#preferences-color-theme') as HTMLSelectElement;
    const options = Array.from(select.options).map((option) => option.textContent?.trim());
    expect(options[0]).toBe('Automatic');
    expect(options).toHaveLength(15);
    expect(options).toEqual([...options].sort((a, b) => a!.localeCompare(b!)));
    expect(select.value).toBe('automatic');

    select.value = 'monokai';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await flushPromises();
    const app = useAppStore();
    expect(state.preferences.colorTheme).toBe('monokai');
    expect(app.colorTheme).toBe('monokai');
    expect(document.documentElement.dataset.theme).toBe('monokai');
    expect(dialog.textContent).not.toContain('Tasks Explorer');
    expect(dialog.textContent).not.toContain('Journal');
    const breadcrumbsSwitch = dialog.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(breadcrumbsSwitch.checked).toBe(false);
    expect(dialog.textContent).toContain('Breadcrumbs');
    breadcrumbsSwitch.checked = true;
    breadcrumbsSwitch.dispatchEvent(new Event('change', { bubbles: true }));
    await flushPromises();
    expect(state.preferences.requested.breadcrumbs).toBe(true);
    expect(useNotebookStore().snapshot?.config.activePlugins).toContain('breadcrumbs');

    // Save failure reverts select and keeps previous theme.
    state.preferencesError = 'Disk full';
    select.value = 'github-light';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await flushPromises();
    expect(app.toasts.at(-1)?.message).toBe('Disk full');
    expect(app.colorTheme).toBe('monokai');
    expect(state.preferences.colorTheme).toBe('monokai');
    expect(select.value).toBe('monokai');
    state.preferencesError = null;

    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();
    dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Preferences"]'
    ) as HTMLElement;
    expect(dialog).toBeNull();
    wrapper.unmount();
  });
});

describe('Notebook Settings dialog', () => {
  it('shows Tasks Explorer off and Productivity on by default', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const notebook = useNotebookStore();
    expect(notebook.snapshot?.config.activePlugins).toContain('productivity');
    expect(notebook.snapshot?.config.activePlugins).toContain('journal');
    expect(notebook.snapshot?.config.activePlugins).not.toContain('tasks-explorer');
    expect(wrapper.find('button[aria-label="Tasks"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Productivity"]').exists()).toBe(true);
    await menuAction(wrapper, 'Notebook Settings');
    await flushPromises();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Notebook Settings"]'
    ) as HTMLElement;
    expect(notebook.snapshot?.config.activePlugins).toContain('github-markdown');
    expect(switchInput(overrideRow(dialog, 'Tasks Explorer')).checked).toBe(false);
    expect(switchInput(overrideRow(dialog, 'Productivity')).checked).toBe(true);
    expect(switchInput(overrideRow(dialog, 'GitHub Markdown')).checked).toBe(true);
    expect(switchInput(overrideRow(dialog, 'Journal')).checked).toBe(true);
    wrapper.unmount();
  });

  it('edits journal folder/template/ignored folders, overrides capabilities and notebook plugins live, resets defaults, and guards failures', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    await menuAction(wrapper, 'Notebook Settings');
    await flushPromises();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Notebook Settings"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).not.toContain('Breadcrumbs');
    expect(dialog.textContent).toContain('Capabilities');
    expect(dialog.textContent).toContain('Plugins');
    const journalInput = dialog.querySelector('#settings-journal-folder') as HTMLInputElement;
    const templateInput = dialog.querySelector('#settings-page-template') as HTMLInputElement;
    expect(journalInput.value).toBe('Journal');
    expect(templateInput.value).toBe('');

    // Choose journal folder from in-notebook candidates; Clear restores default.
    const chooseJournal = dialog.querySelector(
      'button[title="Choose Journal Folder"]'
    ) as HTMLButtonElement;
    chooseJournal.click();
    await flushPromises();
    const journalChoices = Array.from(dialog.querySelectorAll('.cp-settings-choice')).map(
      (button) => button.textContent?.trim()
    );
    expect(journalChoices).toContain('Templates');
    const templatesChoice = Array.from(dialog.querySelectorAll('.cp-settings-choice')).find(
      (button) => button.textContent?.trim() === 'Templates'
    ) as HTMLButtonElement;
    templatesChoice.click();
    await flushPromises();
    expect(state.journalFolder).toBe('Templates');
    expect(journalInput.value).toBe('Templates');
    const clearButtons = Array.from(dialog.querySelectorAll('button')).filter(
      (button) => button.textContent?.trim() === 'Clear'
    );
    clearButtons[0]!.click();
    await flushPromises();
    expect(state.journalFolder).toBe('Journal');
    expect(journalInput.value).toBe('Journal');

    // Choose page template from readable pages; Clear removes template.
    const chooseTemplate = dialog.querySelector(
      'button[title="Choose Page Template"]'
    ) as HTMLButtonElement;
    chooseTemplate.click();
    await flushPromises();
    const templateChoice = Array.from(dialog.querySelectorAll('.cp-settings-choice')).find(
      (button) => button.textContent?.trim() === 'Templates/Page.md'
    ) as HTMLButtonElement;
    templateChoice.click();
    await flushPromises();
    expect(state.pageTemplate).toBe('Templates/Page.md');
    expect(templateInput.value).toBe('Templates/Page.md');
    const clearTemplate = Array.from(dialog.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Clear Page Template'
    ) as HTMLButtonElement;
    clearTemplate.click();
    await flushPromises();
    expect(state.pageTemplate).toBeNull();
    expect(templateInput.value).toBe('');

    // Invalid template path shows error toast and keeps previous value.
    templateInput.value = '..';
    templateInput.dispatchEvent(new Event('input'));
    templateInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushPromises();
    expect(useAppStore().toasts.at(-1)?.kind).toBe('error');
    expect(state.pageTemplate).toBeNull();
    expect(templateInput.value).toBe('');

    // Ignored folder add, remove, invalid rejection, and live close of ignored open page.
    const ignoredInput = dialog.querySelector('#settings-ignored-folder') as HTMLInputElement;
    const addIgnoredButton = Array.from(dialog.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Add Ignored Folder'
    ) as HTMLButtonElement;
    ignoredInput.value = 'Archive';
    ignoredInput.dispatchEvent(new Event('input'));
    addIgnoredButton.click();
    await flushPromises();
    expect(state.ignoredFolders).toEqual(['Archive']);
    expect(dialog.textContent).toContain('Archive');
    const removeArchive = dialog.querySelector(
      'button[aria-label="Remove Archive from Ignored Folders"]'
    ) as HTMLButtonElement;
    expect(removeArchive).toBeTruthy();
    removeArchive.click();
    await flushPromises();
    expect(state.ignoredFolders).toEqual([]);

    ignoredInput.value = '..';
    ignoredInput.dispatchEvent(new Event('input'));
    addIgnoredButton.click();
    await flushPromises();
    expect(state.ignoredFolders).toEqual([]);
    expect(useAppStore().toasts.at(-1)?.message).toContain('valid notebook-relative path');

    ignoredInput.value = 'Current';
    ignoredInput.dispatchEvent(new Event('input'));
    addIgnoredButton.click();
    await flushPromises();
    expect(state.ignoredFolders).toEqual(['Current']);
    const notebook = useNotebookStore();
    expect(notebook.activePage).toBeNull();
    expect(notebook.activeBasePath).toBeNull();
    expect(notebook.snapshot?.pages.some((item) => item.basePath === 'Current')).toBe(false);
    const removeCurrent = dialog.querySelector(
      'button[aria-label="Remove Current from Ignored Folders"]'
    ) as HTMLButtonElement;
    removeCurrent.click();
    await flushPromises();
    expect(state.ignoredFolders).toEqual([]);

    // Capability override toggle writes override, Use Global Default removes it.
    let tablesRow = overrideRow(dialog, 'Tables');
    expect(tablesRow.textContent).toContain('Inherits Global Default');
    expect(switchInput(tablesRow).checked).toBe(true);
    toggleSwitch(tablesRow, false);
    await flushPromises();
    expect(state.capabilityOverrides.tables).toBe(false);
    expect(notebook.snapshot?.config.activeFeatures).not.toContain('tables');
    tablesRow = overrideRow(dialog, 'Tables');
    expect(switchInput(tablesRow).checked).toBe(false);
    const resetTables = tablesRow.querySelector(
      'button[aria-label="Use Global Default for Tables"]'
    ) as HTMLButtonElement;
    expect(resetTables).toBeTruthy();
    resetTables.click();
    await flushPromises();
    expect(state.capabilityOverrides.tables).toBeUndefined();
    expect(notebook.snapshot?.config.activeFeatures).toContain('tables');
    tablesRow = overrideRow(dialog, 'Tables');
    expect(
      tablesRow.querySelector('button[aria-label="Use Global Default for Tables"]')
    ).toBeNull();
    expect(switchInput(tablesRow).checked).toBe(true);

    // Notebook-scoped plugin override hides entry points immediately; reset restores.
    let journalRow = overrideRow(dialog, 'Journal');
    expect(switchInput(journalRow).checked).toBe(true);
    toggleSwitch(journalRow, false);
    await flushPromises();
    expect(state.pluginOverrides.journal).toBe(false);
    expect(notebook.snapshot?.config.activePlugins).not.toContain('journal');
    expect(wrapper.find('button[aria-label="Journal Calendar"]').exists()).toBe(false);
    await menuAction(wrapper, 'Today’s Journal');
    journalRow = overrideRow(dialog, 'Journal');
    const resetJournal = journalRow.querySelector(
      'button[aria-label="Use Global Default for Journal"]'
    ) as HTMLButtonElement;
    resetJournal.click();
    await flushPromises();
    expect(state.pluginOverrides.journal).toBeUndefined();
    expect(notebook.snapshot?.config.activePlugins).toContain('journal');
    expect(wrapper.find('button[aria-label="Journal Calendar"]').exists()).toBe(true);

    // Config save failure shows toast and keeps previous effective value.
    state.configError = 'Could not write config';
    tablesRow = overrideRow(dialog, 'Tables');
    toggleSwitch(tablesRow, false);
    await flushPromises();
    expect(useAppStore().toasts.at(-1)?.message).toBe('Could not write config');
    expect(state.capabilityOverrides.tables).toBeUndefined();
    tablesRow = overrideRow(dialog, 'Tables');
    expect(switchInput(tablesRow).checked).toBe(true);
    state.configError = null;

    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();
    expect(
      document.body.querySelector('[role="dialog"][aria-label="Notebook Settings"]')
    ).toBeNull();
    wrapper.unmount();
  });
});
