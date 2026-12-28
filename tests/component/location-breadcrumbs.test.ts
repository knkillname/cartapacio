// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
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
  title: string,
  hasContentFile = true,
  pending = false,
  subpages: PageDto[] = []
): PageDto {
  return {
    basePath: basePath as never,
    contentPath: `${basePath}.md` as never,
    name: basePath.split('/').at(-1)!,
    title,
    pending,
    hasContentFile,
    subpages
  };
}

interface State {
  snapshot: NotebookSnapshotDto;
  preferences: AppPreferencesDto;
  generation: number;
  calls: { channel: string; payload: unknown }[];
}

function buildSnapshot(state: State, breadcrumbs: boolean): NotebookSnapshotDto {
  const plugins = ['tasks-explorer', 'journal'];
  if (breadcrumbs) plugins.push('breadcrumbs');
  state.snapshot = {
    workspaceId: 'ws-location' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation: ++state.generation,
    pageCount: 5,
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
      activeFeatures: ['tables', 'math', 'mermaid', 'page-information', 'toc'],
      activePlugins: plugins,
      capabilityOverrideIds: [],
      pluginOverrideIds: []
    },
    pages: [
      page('Projects', 'Projects', true, false, [
        page('Projects/Plan', 'Plan', false, true, [page('Projects/Plan/Detail', 'Detail')])
      ]),
      page('Other', 'Other'),
      page('Cafe', 'Café')
    ]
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
        opened: {
          basePath: 'Projects/Plan/Detail' as never,
          contentPath: 'Projects/Plan/Detail.md' as never,
          draft: false
        },
        notices: []
      } satisfies NotebookOpenResult;
    }
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'resources:list') return [];
    if (channel === 'preferences:load') return state.preferences;
    if (channel === 'preferences:save') {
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
      buildSnapshot(state, Boolean(state.preferences.requested.breadcrumbs));
      return state.preferences;
    }
    if (channel === 'notebook:refresh') return state.snapshot;
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string; draftTitle?: string };
      if (data.contentPath === 'Projects/Plan.md') {
        return {
          kind: 'draft',
          contentPath: 'Projects/Plan.md' as never,
          basePath: 'Projects/Plan' as never,
          title: 'Plan',
          displayTitle: 'Plan',
          body: '',
          pending: true,
          draftKind: 'pending',
          baseline: null
        } satisfies PageReadResult;
      }
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.contentPath.replace(/\.md$/u, ''),
        displayTitle: data.contentPath.replace(/\.md$/u, ''),
        body: `# ${data.contentPath.replace(/\.md$/u, '')}\n`,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'h', size: 10, mtimeMs: 1, exists: true }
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

function freshState(breadcrumbs = false): State {
  const requested: Record<string, boolean> = {
    toc: true,
    math: true,
    mermaid: true,
    'page-information': true,
    tables: true,
    'tasks-explorer': true,
    journal: true,
    breadcrumbs
  };
  const state: State = {
    snapshot: null as never,
    preferences: { colorTheme: 'automatic', requested },
    generation: 1,
    calls: []
  };
  buildSnapshot(state, breadcrumbs);
  return state;
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('header location entry', () => {
  it('opens on title click and Ctrl+L prefilled/focused with suggestions, supports keyboard/pointer navigation, Escape cancel, and normal flush/navigation', async () => {
    const state = freshState(false);
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const notebook = useNotebookStore();
    expect(notebook.activeContentPath).toBe('Projects/Plan/Detail.md');
    const titleButton = wrapper.find('button[aria-label="Enter Location"]');
    expect(titleButton.exists()).toBe(true);
    expect(titleButton.attributes('title')).toBe('Enter Location (Ctrl+L)');
    expect(titleButton.text().trim()).toBe('Detail');
    expect(wrapper.find('.cp-location-entry').exists()).toBe(false);

    // Click title opens focused entry prefilled with current relative path.
    await titleButton.trigger('click');
    await flushPromises();
    const input = wrapper.find('input[aria-label="Enter Location"]');
    expect(input.exists()).toBe(true);
    expect(document.activeElement).toBe(input.element);
    expect((input.element as HTMLInputElement).value).toBe('Projects/Plan/Detail.md');
    expect(wrapper.find('[role="listbox"][aria-label="Page Suggestions"]').exists()).toBe(true);

    // Escape closes and restores title without changing page.
    await input.trigger('keydown', { key: 'Escape' });
    await flushPromises();
    expect(wrapper.find('.cp-location-entry').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Enter Location"]').text().trim()).toBe('Detail');
    expect(notebook.activeContentPath).toBe('Projects/Plan/Detail.md');
    expect(notebook.canGoBack).toBe(false);

    // Ctrl+L opens the entry; autocomplete tolerates case/accent and arrow+Return opens pending draft.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', ctrlKey: true }));
    await flushPromises();
    let activeInput = wrapper.find('input[aria-label="Enter Location"]');
    expect(document.activeElement).toBe(activeInput.element);
    await activeInput.setValue('cafe');
    await flushPromises();
    let options = wrapper.findAll('[role="option"]');
    expect(options.some((option) => option.text().includes('Café'))).toBe(true);
    await activeInput.setValue('plan');
    await flushPromises();
    options = wrapper.findAll('[role="option"]');
    const planOption = options.find((option) => option.text().includes('Projects/Plan.md'));
    expect(planOption?.exists()).toBe(true);
    await activeInput.trigger('keydown', { key: 'ArrowDown' });
    expect(wrapper.findAll('[role="option"]')[0]?.attributes('aria-selected')).toBe('true');
    await activeInput.trigger('keydown', { key: 'Enter' });
    await flushPromises();
    expect(wrapper.find('.cp-location-entry').exists()).toBe(false);
    expect(notebook.activeContentPath).toBe('Projects/Plan.md');
    expect(notebook.openInEdit).toBe(true);
    expect(notebook.canGoBack).toBe(true);
    expect(state.calls.some((call) => call.channel === 'pages:create-untitled')).toBe(false);

    // Ctrl+L from Edit flushes/opens existing target in Read view by typed title without selection.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', ctrlKey: true }));
    await flushPromises();
    activeInput = wrapper.find('input[aria-label="Enter Location"]');
    await activeInput.setValue('other');
    await flushPromises();
    await activeInput.trigger('keydown', { key: 'Enter' });
    await flushPromises();
    expect(notebook.activeBasePath).toBe('Other');
    expect(notebook.activeContentPath).toBe('Other.md');
    expect(notebook.openInEdit).toBe(false);
    expect(notebook.canGoBack).toBe(true);

    // Pointer activation opens suggestion directly.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', ctrlKey: true }));
    await flushPromises();
    activeInput = wrapper.find('input[aria-label="Enter Location"]');
    await activeInput.setValue('Café');
    await flushPromises();
    const cafeOption = wrapper
      .findAll('[role="option"]')
      .find((option) => option.text().includes('Café'));
    expect(cafeOption).toBeTruthy();
    await cafeOption!.trigger('mousedown');
    await cafeOption!.trigger('click');
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Cafe.md');
    expect(notebook.openInEdit).toBe(false);
    wrapper.unmount();
  });

  it('does not open location when no notebook is open', async () => {
    const state = freshState(false);
    installBridge(state);
    const request = window.cartapacio!.request as unknown as ReturnType<typeof vi.fn>;
    request.mockImplementation(async (channel: string) => {
      if (channel === 'app:get-appearance')
        return { dark: false, highContrast: false, textScale: 1 };
      if (channel === 'app:get-platform-capabilities') return {};
      if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
      if (channel === 'app:get-toc-open') return { open: true };
      if (channel === 'notebook:get-snapshot') return null;
      if (channel === 'notebook:list-recent') return { entries: [] };
      if (channel === 'recovery:list') return { snapshots: [] };
      if (channel === 'preferences:load') return state.preferences;
      return {};
    });
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    expect(wrapper.find('button[aria-label="Enter Location"]').exists()).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', ctrlKey: true }));
    await flushPromises();
    expect(wrapper.find('.cp-location-entry').exists()).toBe(false);
    wrapper.unmount();
  });
});

describe('breadcrumbs plugin and hierarchy bar', () => {
  it('shows a dedicated bar under header with ancestor buttons and current label independent of location, hides in Edit/Tasks/disabled, and toggles live from Preferences', async () => {
    const state = freshState(false);
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    expect(wrapper.find('nav[aria-label="Page breadcrumbs"]').exists()).toBe(false);
    expect(wrapper.find('.cp-breadcrumbs').exists()).toBe(false);

    // Enable global Breadcrumbs in Preferences; bar appears immediately in active notebook.
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    await wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Preferences')!
      .trigger('click');
    await flushPromises();
    const preferences = document.body.querySelector(
      '[role="dialog"][aria-label="Preferences"]'
    ) as HTMLElement;
    const breadcrumbsSwitch = preferences.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(breadcrumbsSwitch.checked).toBe(false);
    breadcrumbsSwitch.checked = true;
    breadcrumbsSwitch.dispatchEvent(new Event('change', { bubbles: true }));
    await flushPromises();
    preferences.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();
    const notebook = useNotebookStore();
    expect(notebook.snapshot?.config.activePlugins).toContain('breadcrumbs');
    expect(wrapper.find('nav[aria-label="Page breadcrumbs"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Enter Location"]').text().trim()).toBe('Detail');

    // Trail has ancestor buttons and non-link current label.
    let crumbs = wrapper.findAll('.cp-breadcrumb-item');
    expect(crumbs).toHaveLength(3);
    expect(crumbs[0]!.find('button').text().trim()).toBe('Projects');
    expect(crumbs[1]!.find('button').text().trim()).toBe('Plan');
    expect(crumbs[2]!.find('button').exists()).toBe(false);
    expect(crumbs[2]!.text().trim()).toBe('Detail');

    // Location entry replaces only header title; breadcrumbs remain visible and unchanged.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', ctrlKey: true }));
    await flushPromises();
    expect(wrapper.find('.cp-location-entry').exists()).toBe(true);
    expect(wrapper.find('nav[aria-label="Page breadcrumbs"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Enter Location"]').exists()).toBe(false);
    const locationInput = wrapper.find('input[aria-label="Enter Location"]');
    await locationInput.trigger('keydown', { key: 'Escape' });
    await flushPromises();
    expect(wrapper.find('button[aria-label="Enter Location"]').exists()).toBe(true);
    expect(wrapper.findAll('.cp-breadcrumb-item')).toHaveLength(3);
    expect(notebook.activeContentPath).toBe('Projects/Plan/Detail.md');

    // Ancestor pending page opens as Edit draft and hides breadcrumb bar outside page surface.
    await crumbs[1]!.find('button').trigger('click');
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Projects/Plan.md');
    expect(notebook.openInEdit).toBe(true);
    expect(wrapper.find('nav[aria-label="Page breadcrumbs"]').exists()).toBe(false);
    expect(wrapper.find('.cp-breadcrumbs').exists()).toBe(false);

    // Existing ancestor opens Read and bar visible again; Tasks hides it too.
    await notebook.openContentPath('Projects/Plan/Detail.md');
    await flushPromises();
    crumbs = wrapper.findAll('.cp-breadcrumb-item');
    await crumbs[0]!.find('button').trigger('click');
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Projects.md');
    expect(notebook.openInEdit).toBe(false);
    expect(wrapper.find('nav[aria-label="Page breadcrumbs"]').exists()).toBe(true);
    expect(wrapper.findAll('.cp-breadcrumb-item')).toHaveLength(1);
    expect(wrapper.find('.cp-breadcrumb-current').text().trim()).toBe('Projects');

    await notebook.openContentPath('Projects/Plan/Detail.md');
    await flushPromises();
    await wrapper.find('button[aria-label="Tasks"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('nav[aria-label="Page breadcrumbs"]').exists()).toBe(false);
    await wrapper.find('button[aria-label="Tasks"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('nav[aria-label="Page breadcrumbs"]').exists()).toBe(true);

    // Resources keeps bar; disabling global plugin hides it immediately.
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('nav[aria-label="Page breadcrumbs"]').exists()).toBe(true);
    notebook.applyExternalSnapshot(buildSnapshot(state, false));
    await flushPromises();
    expect(wrapper.find('nav[aria-label="Page breadcrumbs"]').exists()).toBe(false);
    expect(wrapper.find('.cp-breadcrumbs').exists()).toBe(false);
    wrapper.unmount();
  });
});
