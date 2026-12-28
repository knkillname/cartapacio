// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { CAPABILITIES, defaultRequestedPreferences } from '../../src/core/features/index.js';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PagePropertiesDto,
  PageReadResult
} from '../../src/core/model/app.js';

interface State {
  snapshot: NotebookSnapshotDto;
  generation: number;
  requests: { channel: string; payload: unknown }[];
  saveCalls: string[];
}

function makeSnapshot(activeFeatures: string[]): NotebookSnapshotDto {
  const pages = [
    {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      name: 'Current',
      title: 'Current',
      pending: false,
      hasContentFile: true,
      subpages: []
    },
    {
      basePath: 'Other' as never,
      contentPath: 'Other.md' as never,
      name: 'Other',
      title: 'Other',
      pending: false,
      hasContentFile: true,
      subpages: []
    },
    {
      basePath: 'Related' as never,
      contentPath: 'Related.md' as never,
      name: 'Related',
      title: 'Related',
      pending: false,
      hasContentFile: true,
      subpages: []
    },
    {
      basePath: 'Pending' as never,
      contentPath: 'Pending.md' as never,
      name: 'Pending',
      title: 'Pending',
      pending: true,
      hasContentFile: false,
      subpages: []
    }
  ];
  return {
    workspaceId: 'ws-page-info' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation: 1,
    pageCount: pages.length,
    config: {
      initialPage: null,
      ignoredFolders: [],
      journalFolder: 'Journal',
      pageTemplate: null,
      productivityLayout: {
        inbox: null,
        actions: null,
        waiting: null,
        someday: null,
        projectsFolder: null
      },
      capabilityOverrides: {},
      pluginOverrides: {},
      diagnostics: [],
      activeFeatures,
      activePlugins: ['tasks-explorer', 'journal'],
      capabilityOverrideIds: [],
      pluginOverrideIds: []
    },
    pages
  };
}

const linkOther = {
  basePath: 'Other' as never,
  contentPath: 'Other.md' as never,
  title: 'Other'
};
const linkRelated = {
  basePath: 'Related' as never,
  contentPath: 'Related.md' as never,
  title: 'Related'
};

function propertiesFor(): PagePropertiesDto {
  return {
    basePath: 'Current' as never,
    contentPath: 'Current.md' as never,
    displayTitle: 'Current',
    tags: ['alpha'],
    tagsEditable: true,
    created: '2026-12-01T10:00:00+00:00',
    updated: '2026-12-20T12:30:00+00:00',
    pending: false,
    pageInformation: {
      backlinks: [linkRelated],
      seeAlso: [linkOther],
      related: [linkRelated],
      facts: {
        title: 'Current',
        path: 'Current.md',
        tags: ['alpha'],
        tagsSupported: true,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        headingCount: 4,
        wordCount: 12
      }
    }
  };
}

function installBridge(state: State) {
  const openResult = (): NotebookOpenResult => ({
    snapshot: state.snapshot,
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  });
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    state.requests.push({ channel, payload });
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') return { open: true };
    if (channel === 'app:set-toc-open') return { open: true };
    if (channel === 'notebook:get-snapshot') return openResult();
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'resources:list') return [];
    if (channel === 'preferences:load')
      return { colorTheme: 'automatic', requested: defaultRequestedPreferences().values };
    if (channel === 'pages:properties') return propertiesFor();
    if (channel === 'config:update') {
      const edit = (payload as { edit: Record<string, unknown> }).edit;
      if (edit.kind === 'set-capability-override') {
        const id = String(edit.id);
        const enabled = Boolean(edit.enabled);
        const overrides = {
          ...state.snapshot.config.capabilityOverrides,
          [id]: enabled
        };
        const features = new Set(state.snapshot.config.activeFeatures);
        if (enabled) features.add(id);
        else features.delete(id);
        state.snapshot = {
          ...state.snapshot,
          generation: ++state.generation,
          config: {
            ...state.snapshot.config,
            capabilityOverrides: overrides,
            capabilityOverrideIds: Object.keys(overrides),
            activeFeatures: [...features]
          }
        };
      }
      return { ...state.snapshot, changed: true };
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      const basePath = data.contentPath.replace(/\.md$/u, '');
      if (data.contentPath === 'Pending.md') {
        return {
          kind: 'draft',
          contentPath: 'Pending.md' as never,
          basePath: 'Pending' as never,
          title: 'Pending',
          displayTitle: 'Pending',
          body: '',
          pending: true,
          draftKind: 'pending',
          baseline: null
        } satisfies PageReadResult;
      }
      const body = `# ${basePath}\n\nRead view for ${basePath}.\n`;
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: basePath as never,
        title: basePath,
        displayTitle: basePath,
        body,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'h', size: body.length, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'pages:save' || channel === 'pages:save-tags') {
      state.saveCalls.push(channel);
      return {};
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

function freshState(activeFeatures = ['toc', 'tables', 'page-information']): State {
  return { snapshot: makeSnapshot(activeFeatures), generation: 1, requests: [], saveCalls: [] };
}

async function mountApp(state: State) {
  installBridge(state);
  const wrapper = mount(App, { attachTo: document.body });
  await flushPromises();
  await flushPromises();
  return wrapper;
}

async function openProperties(wrapper: Awaited<ReturnType<typeof mountApp>>): Promise<HTMLElement> {
  await wrapper.find('button[aria-label="Page Menu"]').trigger('click');
  const item = wrapper
    .findAll('[role="menuitem"]')
    .find((candidate) => candidate.text().trim() === 'Properties');
  await item!.trigger('click');
  await flushPromises();
  return document.body.querySelector('[role="dialog"][aria-label="Properties"]') as HTMLElement;
}

async function openNotebookSettings(
  wrapper: Awaited<ReturnType<typeof mountApp>>
): Promise<HTMLElement> {
  await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
  const item = wrapper
    .findAll('[role="menuitem"]')
    .find((candidate) => candidate.text().trim() === 'Notebook Settings');
  await item!.trigger('click');
  await flushPromises();
  return document.body.querySelector(
    '[role="dialog"][aria-label="Notebook Settings"]'
  ) as HTMLElement;
}

async function closeDialog(dialog: HTMLElement): Promise<void> {
  dialog.parentElement?.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
  );
  await flushPromises();
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('page information interactions', () => {
  it('activates an outgoing See Also entry to open the target in Read view', async () => {
    const state = freshState();
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    const dialog = await openProperties(wrapper);
    const entry = dialog.querySelector(
      'section[aria-label="See Also"] .cp-info-link'
    ) as HTMLButtonElement;
    expect(entry.textContent?.trim()).toBe('Other');
    entry.click();
    await flushPromises();
    expect(document.body.querySelector('[role="dialog"][aria-label="Properties"]')).toBeNull();
    expect(notebook.activeContentPath).toBe('Other.md');
    expect(notebook.activeBasePath).toBe('Other');
    expect(notebook.openInEdit).toBe(false);
    expect(wrapper.find('.cp-read-view').text()).toContain('Read view for Other');
    expect(wrapper.find('[data-base-path="Other"]').attributes('aria-current')).toBe('page');
    expect(state.saveCalls).toEqual([]);
    wrapper.unmount();
  });

  it('activates a Related Pages entry to open the target in Read view', async () => {
    const state = freshState();
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    const dialog = await openProperties(wrapper);
    const entry = dialog.querySelector(
      'section[aria-label="Related Pages"] .cp-info-link'
    ) as HTMLButtonElement;
    expect(entry.textContent?.trim()).toBe('Related');
    entry.click();
    await flushPromises();
    expect(document.body.querySelector('[role="dialog"][aria-label="Properties"]')).toBeNull();
    expect(notebook.activeContentPath).toBe('Related.md');
    expect(notebook.openInEdit).toBe(false);
    expect(wrapper.find('.cp-read-view').text()).toContain('Read view for Related');
    wrapper.unmount();
  });

  it('inherits Page Information enabled in Notebook Settings by default', async () => {
    const defaultFeatures = CAPABILITIES.filter(
      (descriptor) => descriptor.defaultEnabled && descriptor.availability.kind === 'available'
    ).map((descriptor) => descriptor.id);
    expect(defaultFeatures).toContain('page-information');
    const state = freshState(defaultFeatures);
    const wrapper = await mountApp(state);
    const settings = await openNotebookSettings(wrapper);
    const rows = Array.from(settings.querySelectorAll('.cp-row'));
    const row = rows.find((candidate) =>
      candidate.querySelector('.cp-row-label')?.textContent?.includes('Page Information')
    )!;
    expect(row).toBeTruthy();
    const switchInput = row.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(switchInput.checked).toBe(true);
    expect(row.parentElement?.textContent).toContain('Page Information — Inherits Global Default');
    expect(row.parentElement?.textContent).toContain(
      'Show backlinks, related pages, and page facts'
    );
    await closeDialog(settings);
    const dialog = await openProperties(wrapper);
    expect(dialog.querySelector('.cp-info-toggle')).toBeTruthy();
    wrapper.unmount();
  });

  it('keeps Read view free of Page Information panels and widgets', async () => {
    const state = freshState();
    const wrapper = await mountApp(state);
    expect(wrapper.find('.cp-read-view').exists()).toBe(true);
    expect(wrapper.find('.cp-read-view').text()).toContain('Read view for Current');
    expect(wrapper.find('.cp-page-information').exists()).toBe(false);
    expect(wrapper.find('[aria-label="Page Information"]').exists()).toBe(false);
    expect(wrapper.find('[aria-label="What Links Here"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('What Links Here');
    expect(wrapper.text()).not.toContain('Page Facts');
    wrapper.unmount();
  });

  it('keeps Edit view free of Page Information widgets while raw Markdown stays editable', async () => {
    const state = freshState();
    const wrapper = await mountApp(state);
    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('section[aria-label="Edit page"]').exists()).toBe(true);
    const title = wrapper.find('input[aria-label="Page title"]');
    expect(title.exists()).toBe(true);
    expect((title.element as HTMLInputElement).value).toBe('Current');
    expect(wrapper.find('.cp-edit-view').exists()).toBe(true);
    expect(wrapper.find('.cp-page-information').exists()).toBe(false);
    expect(wrapper.find('[aria-label="Page Information"]').exists()).toBe(false);
    expect(wrapper.find('.cp-edit-view').text()).not.toContain('What Links Here');
    expect(wrapper.find('.cp-edit-view').text()).not.toContain('Page Facts');
    wrapper.unmount();
  });

  it('toggles the capability in Notebook Settings and refreshes the next Properties dialog', async () => {
    const state = freshState();
    const wrapper = await mountApp(state);
    let settings = await openNotebookSettings(wrapper);
    let row = Array.from(settings.querySelectorAll('.cp-row')).find((candidate) =>
      candidate.querySelector('.cp-row-label')?.textContent?.includes('Page Information')
    )!;
    let switchInput = row.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(switchInput.checked).toBe(true);
    switchInput.checked = false;
    switchInput.dispatchEvent(new Event('change', { bubbles: true }));
    await flushPromises();
    expect(state.snapshot.config.activeFeatures).not.toContain('page-information');
    expect(state.snapshot.config.capabilityOverrides['page-information']).toBe(false);
    await closeDialog(settings);

    let dialog = await openProperties(wrapper);
    expect(dialog.querySelector('.cp-info-toggle')).toBeNull();
    expect(dialog.textContent).not.toContain('Page Facts');
    expect(dialog.querySelector('#properties-tags-input')).toBeTruthy();
    await closeDialog(dialog);

    settings = await openNotebookSettings(wrapper);
    row = Array.from(settings.querySelectorAll('.cp-row')).find((candidate) =>
      candidate.querySelector('.cp-row-label')?.textContent?.includes('Page Information')
    )!;
    switchInput = row.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(switchInput.checked).toBe(false);
    switchInput.checked = true;
    switchInput.dispatchEvent(new Event('change', { bubbles: true }));
    await flushPromises();
    expect(state.snapshot.config.activeFeatures).toContain('page-information');
    await closeDialog(settings);

    dialog = await openProperties(wrapper);
    expect(dialog.querySelector('.cp-info-toggle')).toBeTruthy();
    expect(dialog.textContent).toContain('What Links Here');
    expect(dialog.textContent).toContain('See Also');
    expect(dialog.textContent).toContain('Related Pages');
    expect(dialog.textContent).toContain('Page Facts');
    expect(state.saveCalls).toEqual([]);
    wrapper.unmount();
  });

  it('exposes descriptive, keyboard-focusable Page Information controls', async () => {
    const state = freshState();
    const wrapper = await mountApp(state);
    const dialog = await openProperties(wrapper);
    const toggle = dialog.querySelector('.cp-info-toggle') as HTMLButtonElement;
    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle.type).toBe('button');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toContain('Page Information');

    const entries = Array.from(dialog.querySelectorAll<HTMLButtonElement>('.cp-info-link'));
    expect(entries.map((entry) => entry.textContent?.trim())).toEqual([
      'Related',
      'Other',
      'Related'
    ]);
    for (const entry of entries) {
      expect(entry.tagName).toBe('BUTTON');
      expect(entry.type).toBe('button');
      expect(entry.tabIndex).toBe(0);
      expect(entry.disabled).toBe(false);
      expect(entry.getAttribute('aria-hidden')).toBeNull();
      expect(entry.getAttribute('aria-label') ?? entry.textContent?.trim()).toBeTruthy();
    }
    expect(dialog.querySelector('section[aria-label="See Also"] h3')?.textContent?.trim()).toBe(
      'See Also'
    );
    expect(
      dialog.querySelector('section[aria-label="See Also"] .cp-info-link')?.textContent?.trim()
    ).toBe('Other');
    expect(
      dialog.querySelector('section[aria-label="What Links Here"] .cp-info-link')
    ).toBeTruthy();
    expect(dialog.querySelector('section[aria-label="Related Pages"] .cp-info-link')).toBeTruthy();

    entries[1]!.focus();
    expect(document.activeElement).toBe(entries[1]);
    entries[1]!.click();
    await flushPromises();
    expect(document.body.querySelector('[role="dialog"][aria-label="Properties"]')).toBeNull();
    expect(useNotebookStore().activeContentPath).toBe('Other.md');
    wrapper.unmount();
  });
});
