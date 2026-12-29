// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  OpenPageTarget,
  PageDto,
  PageReadResult,
  SavePageResult
} from '../../src/core/model/app.js';
import type { SystemAppearance } from '../../src/core/model/types.js';

function page(
  basePath: string,
  title = basePath.split('/').at(-1)!,
  subpages: PageDto[] = []
): PageDto {
  return {
    basePath: basePath as never,
    contentPath: `${basePath}.md` as never,
    name: basePath.split('/').at(-1)!,
    title,
    pending: false,
    hasContentFile: true,
    subpages
  };
}

function countPages(pages: PageDto[]): number {
  return pages.reduce((total, item) => total + 1 + countPages(item.subpages), 0);
}

function makeSnapshot(
  options: {
    pages?: PageDto[];
    rootName?: string;
    generation?: number;
    activePlugins?: string[];
    activeFeatures?: string[];
  } = {}
): NotebookSnapshotDto {
  const pages = options.pages ?? [page('Current'), page('Other')];
  return {
    workspaceId: 'ws-shell' as never,
    rootDisplayPath: '/notebook',
    rootName: options.rootName ?? 'Notebook',
    generation: options.generation ?? 1,
    pageCount: countPages(pages),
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
      activeFeatures: options.activeFeatures ?? ['toc', 'tables'],
      activePlugins: options.activePlugins ?? ['tasks-explorer', 'journal'],
      capabilityOverrideIds: [],
      pluginOverrideIds: []
    },
    pages
  };
}

interface BridgeState {
  snapshot: NotebookSnapshotDto | null;
  opened: OpenPageTarget | null;
  notices: string[];
  recents: { root: string; name: string }[];
  calls: { channel: string; payload: unknown; workspaceId: unknown }[];
  appearance: SystemAppearance;
  openDialogError: string | null;
  openPathError: string | null;
  openPathResult: ((root: string) => NotebookOpenResult) | null;
  failures: Record<string, unknown>;
  saves: { contentPath: string; title: string; body: string }[];
}

function freshState(options: Partial<BridgeState> = {}): BridgeState {
  const snapshot = options.snapshot === undefined ? makeSnapshot() : options.snapshot;
  return {
    snapshot,
    opened:
      options.opened === undefined
        ? snapshot
          ? { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false }
          : null
        : options.opened,
    notices: options.notices ?? [],
    recents: options.recents ?? [],
    calls: options.calls ?? [],
    appearance: options.appearance ?? { dark: false, highContrast: false, textScale: 1 },
    openDialogError: options.openDialogError ?? null,
    openPathError: options.openPathError ?? null,
    openPathResult: options.openPathResult ?? null,
    failures: options.failures ?? {},
    saves: options.saves ?? []
  };
}

function installBridge(state: BridgeState) {
  let closeCallback: (() => void) | null = null;
  const resolveClose = vi.fn();
  const request = vi.fn(async (channel: string, payload?: unknown, workspaceId?: unknown) => {
    state.calls.push({ channel, payload, workspaceId });
    if (Object.prototype.hasOwnProperty.call(state.failures, channel)) {
      throw state.failures[channel];
    }
    if (channel === 'app:get-info') return { name: 'Cartapacio', version: '1.0.0' };
    if (channel === 'app:get-appearance') return state.appearance;
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') return { open: true };
    if (channel === 'app:set-toc-open') return { open: (payload as { open: boolean }).open };
    if (channel === 'notebook:get-snapshot') {
      if (!state.snapshot) {
        return { snapshot: null, opened: null, notices: state.notices };
      }
      return {
        snapshot: state.snapshot,
        opened: state.opened,
        notices: state.notices
      } satisfies NotebookOpenResult;
    }
    if (channel === 'notebook:list-recent')
      return { entries: state.recents.map((entry) => ({ ...entry })) };
    if (channel === 'notebook:open-dialog') {
      if (state.openDialogError) throw new Error(state.openDialogError);
      return null;
    }
    if (channel === 'notebook:open-new-dialog') return null;
    if (channel === 'notebook:open-path') {
      if (state.openPathError) throw new Error(state.openPathError);
      const root = (payload as { path: string }).path;
      if (state.openPathResult) {
        const result = state.openPathResult(root);
        state.snapshot = result.snapshot;
        state.opened = result.opened;
        return result;
      }
      return { snapshot: state.snapshot, opened: null, notices: [] };
    }
    if (channel === 'notebook:refresh') return state.snapshot;
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'recovery:capture' || channel === 'recovery:discard') return { ok: true };
    if (channel === 'links:classify') return {};
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'resources:list') return [];
    if (channel === 'journal:calendar') return { days: [] };
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string; draftTitle?: string };
      const basePath = data.contentPath.replace(/\.md$/u, '');
      const title = basePath.split('/').at(-1) ?? basePath;
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: basePath as never,
        title,
        displayTitle: title,
        body: `# ${title}\n`,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'h', size: 10, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'pages:save') {
      const data = payload as { contentPath: string; title: string; body: string };
      state.saves.push({ contentPath: data.contentPath, title: data.title, body: data.body });
      return {
        status: 'saved',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.title,
        displayTitle: data.title || 'Unnamed Page 1',
        body: data.body,
        baseline: {
          hash: `h${state.saves.length}`,
          size: data.body.length,
          mtimeMs: 2,
          exists: true
        },
        created: false,
        createdTimestamp: '2026-12-01T10:00:00+00:00',
        updatedTimestamp: '2026-12-26T00:00:00+00:00'
      } satisfies SavePageResult;
    }
    return {};
  });
  window.cartapacio = {
    platform: 'linux',
    appReady: vi.fn(),
    request: request as never,
    cancel: vi.fn(async () => true),
    onEvent: vi.fn(() => () => undefined),
    resolveClose,
    onBeforeClose: vi.fn((callback: () => void) => {
      closeCallback = callback;
      return () => undefined;
    }),
    onOpenPath: vi.fn(() => () => undefined),
    onOpenPathError: vi.fn(() => () => undefined)
  };
  return {
    request,
    resolveClose,
    runBeforeClose: () => closeCallback?.(),
    hasCloseCallback: () => closeCallback !== null
  };
}

const mountedWrappers: ReturnType<typeof mount>[] = [];

async function mountApp() {
  const wrapper = mount(App, { attachTo: document.body });
  mountedWrappers.push(wrapper);
  await flushPromises();
  await flushPromises();
  return wrapper;
}

let closeSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-polarity');
  document.documentElement.removeAttribute('data-high-contrast');
  vi.restoreAllMocks();
  closeSpy = vi.spyOn(window, 'close').mockImplementation(() => undefined);
});

afterEach(() => {
  for (const wrapper of mountedWrappers.splice(0)) wrapper.unmount();
  vi.restoreAllMocks();
});

describe('notebook interface scenarios', () => {
  it('reveals collapsed ancestors and selects the active nested page in the sidebar', async () => {
    const detail = page('Projects/Plan/Detail', 'Detail');
    const state = freshState({
      snapshot: makeSnapshot({
        pages: [
          page('Current'),
          page('Projects', 'Projects', [page('Projects/Plan', 'Plan', [detail])])
        ]
      })
    });
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    expect(notebook.expanded.has('Projects')).toBe(false);
    expect(wrapper.find('[data-base-path="Projects/Plan/Detail"]').exists()).toBe(false);
    await notebook.openBasePath(detail);
    await flushPromises();
    expect(notebook.activeBasePath).toBe('Projects/Plan/Detail');
    expect(notebook.isExpanded('Projects')).toBe(true);
    expect(notebook.isExpanded('Projects/Plan')).toBe(true);
    const row = wrapper.find('[data-base-path="Projects/Plan/Detail"]');
    expect(row.exists()).toBe(true);
    expect(row.attributes('aria-current')).toBe('page');
  });

  it('preserves collapsed and expanded branches across a sidebar refresh', async () => {
    const state = freshState({
      snapshot: makeSnapshot({
        pages: [
          page('Current'),
          page('Projects', 'Projects', [page('Projects/Plan', 'Plan')]),
          page('Work', 'Work', [page('Work/Plan', 'Plan')])
        ]
      })
    });
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    notebook.expandAncestors('Projects/Plan');
    notebook.expandAncestors('Work/Plan');
    notebook.toggleBranch('Projects');
    state.snapshot = {
      ...state.snapshot!,
      generation: 2,
      pages: state.snapshot!.pages.map((node) => ({ ...node }))
    };
    await notebook.refresh();
    await flushPromises();
    expect(notebook.isExpanded('Projects')).toBe(false);
    expect(notebook.isExpanded('Work')).toBe(true);
    expect(wrapper.find('[data-base-path="Projects/Plan"]').exists()).toBe(false);
    expect(wrapper.find('[data-base-path="Work/Plan"]').exists()).toBe(true);
    expect(wrapper.find('.cp-disclosure[aria-label="Expand Projects, collapsed"]').exists()).toBe(
      true
    );
  });

  it('closes cleanly with Ctrl+Q and Ctrl+W through the flush handshake', async () => {
    const state = freshState();
    const bridge = installBridge(state);
    closeSpy.mockImplementation(() => bridge.runBeforeClose());
    await mountApp();
    expect(bridge.hasCloseCallback()).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', ctrlKey: true }));
    await flushPromises();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(bridge.resolveClose).toHaveBeenLastCalledWith(true);
    expect(state.saves).toHaveLength(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', ctrlKey: true }));
    await flushPromises();
    expect(closeSpy).toHaveBeenCalledTimes(2);
    expect(bridge.resolveClose).toHaveBeenCalledTimes(2);
    expect(bridge.resolveClose).toHaveBeenLastCalledWith(true);
  });

  it('flushes pending edits before closing on Ctrl+Q and Ctrl+W', async () => {
    const state = freshState();
    const bridge = installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    await notebook.toggleEditMode();
    notebook.bodyDraft = '# Current\n\nFirst unsaved edit\n';
    await nextTick();
    closeSpy.mockImplementation(() => bridge.runBeforeClose());
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', ctrlKey: true }));
    await flushPromises();
    await flushPromises();
    expect(state.saves).toHaveLength(1);
    expect(state.saves[0]).toMatchObject({
      contentPath: 'Current.md',
      body: '# Current\n\nFirst unsaved edit\n'
    });
    expect(bridge.resolveClose).toHaveBeenLastCalledWith(true);
    expect(notebook.dirty).toBe(false);
    notebook.bodyDraft = '# Current\n\nSecond unsaved edit\n';
    await nextTick();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', ctrlKey: true }));
    await flushPromises();
    await flushPromises();
    expect(state.saves).toHaveLength(2);
    expect(state.saves[1]?.body).toContain('Second unsaved edit');
    expect(bridge.resolveClose).toHaveBeenLastCalledWith(true);
    expect(wrapper.find('article[aria-label="Page content"]').exists()).toBe(false);
  });

  it('runs Ctrl+Q from Read view, editor, title field, and header control focus', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    closeSpy.mockImplementation(() => undefined);
    const readTarget = wrapper.find('article[aria-label="Page content"]').element as HTMLElement;
    readTarget.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'q', ctrlKey: true, bubbles: true })
    );
    expect(closeSpy).toHaveBeenCalledTimes(1);
    await notebook.toggleEditMode();
    await flushPromises();
    await nextTick();
    const targets = [
      wrapper.find('.cp-editor-title').element as HTMLElement,
      wrapper.find('.cm-content').element as HTMLElement,
      wrapper.find('button[aria-label="Sidebar"]').element as HTMLElement
    ];
    for (const target of targets) {
      expect(target).toBeTruthy();
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'q', ctrlKey: true, bubbles: true })
      );
      await Promise.resolve();
    }
    expect(closeSpy).toHaveBeenCalledTimes(4);
  });

  it('uses ellipses only on actions that open further input', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = await mountApp();
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    let labels = wrapper.findAll('[role="menuitem"]').map((item) => item.text().trim());
    expect(labels).toEqual(
      expect.arrayContaining(['Open Notebook…', 'New Notebook…', 'Journal for Date…'])
    );
    expect(labels).toContain('Notebook Settings');
    expect(labels).not.toContain('Notebook Settings…');
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    await wrapper.find('button[aria-label="Page Menu"]').trigger('click');
    labels = wrapper.findAll('[role="menuitem"]').map((item) => item.text().trim());
    expect(labels).toEqual(expect.arrayContaining(['Move…', 'Properties']));
    expect(labels).toContain('Properties');
    expect(labels).not.toContain('Properties…');
    await wrapper.find('button[aria-label="Page Menu"]').trigger('click');
    await wrapper.find('[data-base-path="Other"]').trigger('contextmenu');
    await flushPromises();
    const contextMenu = document.body.querySelector('[role="menu"][aria-label="Page actions"]');
    expect(contextMenu).toBeTruthy();
    const contextLabels = Array.from(contextMenu!.querySelectorAll('[role="menuitem"]')).map(
      (item) => item.textContent?.trim()
    );
    expect(contextLabels).toEqual(expect.arrayContaining(['Rename…', 'Move…', 'Properties']));
    expect(contextLabels).not.toContain('Properties…');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPromises();
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    const addButton = Array.from(wrapper.findAll('button')).find(
      (button) => button.text().trim() === 'Add…'
    );
    expect(addButton).toBeTruthy();
    expect(addButton!.text().trim()).toBe('Add…');
  });

  it('shows a minimal header when no notebook is open', async () => {
    const state = freshState({ snapshot: null, opened: null });
    installBridge(state);
    const wrapper = await mountApp();
    expect(wrapper.find('button[aria-label="New Page"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Search Pages"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Page Menu"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Edit Page"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Tasks"]').exists()).toBe(false);
    expect(wrapper.find('header').text()).not.toContain('Open Notebook');
    const placeholderButtons = wrapper
      .findAll('.cp-placeholder button')
      .map((button) => button.text().trim());
    expect(placeholderButtons).toEqual(['Open Notebook…', 'New Notebook…']);
  });

  it('shows a brief localized toast when the remembered last notebook is unavailable', async () => {
    const state = freshState({
      snapshot: null,
      opened: null,
      notices: ['last-notebook-unavailable']
    });
    installBridge(state);
    const wrapper = await mountApp();
    const app = useAppStore();
    expect(useNotebookStore().hasNotebook).toBe(false);
    expect(wrapper.find('.cp-placeholder').text()).toContain('Open a notebook');
    expect(app.toasts.at(-1)).toMatchObject({
      kind: 'error',
      message: 'Last notebook is unavailable; choose a notebook to continue'
    });
    expect(document.body.querySelector('.cp-toast[role="alert"]')).toBeTruthy();
  });

  it('shows the complete contextual header for an open page in Read view', async () => {
    const state = freshState({
      snapshot: makeSnapshot({
        pages: [page('Current'), page('Other'), page('Third')]
      })
    });
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    await notebook.openContentPath('Other.md');
    await notebook.openContentPath('Third.md');
    await notebook.goBack();
    await flushPromises();
    expect(notebook.canGoBack).toBe(true);
    expect(notebook.canGoForward).toBe(true);
    for (const label of [
      'Back',
      'Forward',
      'New Page',
      'Page Menu',
      'Tasks',
      'Table of Contents',
      'Resources',
      'Edit Page',
      'Search Pages'
    ]) {
      expect(wrapper.find(`button[aria-label="${label}"]`).exists(), label).toBe(true);
    }
    expect(wrapper.find('button[aria-label="Open Notebook…"]').exists()).toBe(false);
    expect(wrapper.find('header').text()).not.toContain('Open Notebook');
  });

  it('applies header visibility rules in Resources, Tasks, and Edit views', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = await mountApp();
    expect(wrapper.find('button[aria-label="Table of Contents"]').exists()).toBe(true);
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Resources"]').attributes('aria-pressed')).toBe('true');
    expect(wrapper.find('button[aria-label="Tasks"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Table of Contents"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="New Page"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Search Pages"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Page Menu"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Resources"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Edit Page"]').exists()).toBe(true);
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    await wrapper.find('button[aria-label="Tasks"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Tasks"]').attributes('aria-pressed')).toBe('true');
    expect(wrapper.find('button[aria-label="Page Menu"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Table of Contents"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Resources"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Edit Page"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="New Page"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Search Pages"]').exists()).toBe(true);
    await wrapper.find('button[aria-label="Tasks"]').trigger('click');
    await flushPromises();
    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('section[aria-label="Edit page"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Done Editing"]').exists()).toBe(true);
    for (const label of [
      'New Page',
      'Search Pages',
      'Page Menu',
      'Tasks',
      'Table of Contents',
      'Resources',
      'Edit Page'
    ]) {
      expect(wrapper.find(`button[aria-label="${label}"]`).exists(), label).toBe(false);
    }
  });

  it('separates header groups with spacer separators without orphan separators', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = await mountApp();
    let spacers = wrapper.findAll('.cp-header > .cp-header-spacer');
    expect(spacers).toHaveLength(2);
    for (const spacer of spacers) {
      expect(spacer.element.previousElementSibling).not.toBeNull();
      expect(spacer.element.nextElementSibling).not.toBeNull();
    }
    expect(spacers[0]!.element.nextElementSibling?.classList.contains('cp-header-spacer')).toBe(
      false
    );
    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await flushPromises();
    spacers = wrapper.findAll('.cp-header > .cp-header-spacer');
    expect(spacers).toHaveLength(2);
    for (const spacer of spacers) {
      expect(spacer.element.previousElementSibling).not.toBeNull();
      expect(spacer.element.nextElementSibling).not.toBeNull();
    }
  });

  it('starts on the page tree and toggles the sidebar between tree and journal calendar', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    expect(wrapper.find('ul[aria-label="Pages"]').exists()).toBe(true);
    const toggle = wrapper.find('button[aria-label="Journal Calendar"]');
    expect(toggle.exists()).toBe(true);
    expect(toggle.attributes('aria-pressed')).toBe('false');
    await toggle.trigger('click');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Journal Calendar"]').attributes('aria-pressed')).toBe(
      'true'
    );
    expect(wrapper.find('.cp-sidebar-calendar').exists()).toBe(true);
    expect(wrapper.find('ul[aria-label="Pages"]').exists()).toBe(false);
    expect(notebook.activeBasePath).toBe('Current');
    await wrapper.find('button[aria-label="Journal Calendar"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Journal Calendar"]').attributes('aria-pressed')).toBe(
      'false'
    );
    expect(wrapper.find('.cp-sidebar-calendar').exists()).toBe(false);
    expect(wrapper.find('ul[aria-label="Pages"]').exists()).toBe(true);
    expect(wrapper.find('[data-base-path="Current"]').attributes('aria-current')).toBe('page');
    expect(notebook.activeBasePath).toBe('Current');
  });

  it('opens the HIG notebook picker and folder chooser with Ctrl+O', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = await mountApp();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', ctrlKey: true }));
    await flushPromises();
    const picker = document.body.querySelector('[role="dialog"][aria-label="Open Notebook"]');
    expect(picker).toBeTruthy();
    const folder = Array.from(picker!.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Folder…')
    ) as HTMLButtonElement;
    folder.click();
    await flushPromises();
    expect(state.calls.some((call) => call.channel === 'notebook:open-dialog')).toBe(true);
    wrapper.unmount();
  });

  it('exposes accessible labels and header tooltips for shell controls', async () => {
    const state = freshState({
      snapshot: makeSnapshot({ pages: [page('Current'), page('Other'), page('Third')] })
    });
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    await notebook.openContentPath('Other.md');
    await notebook.openContentPath('Third.md');
    await notebook.goBack();
    await flushPromises();
    const headerButtons = wrapper.findAll('header button');
    expect(headerButtons.length).toBeGreaterThan(5);
    for (const button of headerButtons) {
      const label = button.attributes('aria-label');
      const title = button.attributes('title');
      expect(label, button.html()).toBeTruthy();
      expect(title, button.html()).toBeTruthy();
      expect(label!.charAt(0)).toBe(label!.charAt(0).toUpperCase());
      expect(title!.charAt(0)).toBe(title!.charAt(0).toUpperCase());
    }
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const menuItems = wrapper.findAll('[role="menuitem"]');
    expect(menuItems.length).toBeGreaterThan(0);
    for (const item of menuItems) {
      expect(item.text().trim().length).toBeGreaterThan(0);
    }
  });

  it('keeps labels, focus cues, and task colors readable in high contrast with large text', async () => {
    const state = freshState({
      appearance: {
        dark: false,
        highContrast: true,
        textScale: 1.5,
        foreground: '#000000',
        background: '#ffffff',
        accent: '#0055aa'
      }
    });
    installBridge(state);
    const wrapper = await mountApp();
    const root = document.documentElement;
    expect(root.dataset.highContrast).toBe('true');
    expect(root.style.getPropertyValue('--cp-high-contrast')).toBe('1');
    expect(root.style.getPropertyValue('--cp-body-size')).toBe('24px');
    const pendingColor = root.style.getPropertyValue('--cp-task-unchecked');
    const doneColor = root.style.getPropertyValue('--cp-task-checked');
    expect(pendingColor).toBeTruthy();
    expect(doneColor).toBe(pendingColor);
    expect(wrapper.find('[data-base-path="Current"]').attributes('aria-current')).toBe('page');
    for (const button of wrapper.findAll('header button')) {
      expect(button.attributes('aria-label')).toBeTruthy();
    }
    expect(wrapper.find('article[aria-label="Page content"]').text()).toContain('Current');
  });

  it('shows a non-disruptive toast when opening a notebook fails and keeps the current page', async () => {
    const state = freshState({ openDialogError: 'Folder is unreadable' });
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    const app = useAppStore();
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const openItem = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Open Notebook…');
    await openItem!.trigger('click');
    await flushPromises();
    const folder = Array.from(document.body.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Folder…')
    ) as HTMLButtonElement;
    folder.click();
    await flushPromises();
    expect(app.toasts.at(-1)).toMatchObject({ message: 'Folder is unreadable', kind: 'error' });
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(wrapper.find('article[aria-label="Page content"]').text()).toContain('Current');
  });

  it('uses page vocabulary for header actions', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = await mountApp();
    const newPage = wrapper.find('button[aria-label="New Page"]');
    expect(newPage.exists()).toBe(true);
    expect(newPage.attributes('title')).toBe('New Page');
    expect(newPage.text().trim()).toBe('New Page');
    expect(newPage.attributes('title')).not.toMatch(/…/u);
    const pageMenu = wrapper.find('button[aria-label="Page Menu"]');
    expect(pageMenu.exists()).toBe(true);
    expect(pageMenu.attributes('title')).toBe('Page Menu');
    const headerText = wrapper.find('header').text();
    expect(headerText).not.toMatch(/New Note|Note Menu/u);
    expect(headerText).not.toContain('…');
  });

  it('uses page vocabulary in failure feedback for page operations', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    const app = useAppStore();
    state.failures['pages:delete'] = null;
    await wrapper.find('[data-base-path="Other"]').trigger('contextmenu');
    await flushPromises();
    const deleteButton = Array.from(
      document.body.querySelectorAll('[role="menu"][aria-label="Page actions"] [role="menuitem"]')
    ).find((item) => item.textContent?.trim() === 'Delete') as HTMLButtonElement;
    deleteButton.click();
    await flushPromises();
    expect(app.toasts.at(-1)?.message).toBe('Could not delete page');
    expect(app.toasts.at(-1)?.message).not.toMatch(/note/iu);
    expect(wrapper.find('[data-base-path="Other"]').exists()).toBe(true);
    expect(notebook.activeContentPath).toBe('Current.md');

    state.failures['pages:create-untitled'] = null;
    await wrapper.find('button[aria-label="New Page"]').trigger('click');
    await flushPromises();
    expect(app.toasts.at(-1)?.message).toBe('Could not create page');
    expect(app.toasts.at(-1)?.message).not.toMatch(/note/iu);
    expect(notebook.activeContentPath).toBe('Current.md');

    state.failures['pages:read'] = null;
    expect(await notebook.openContentPath('Other.md')).toBe(false);
    expect(app.toasts.at(-1)?.message).toBe('Could not open page');
    expect(notebook.activeContentPath).toBe('Current.md');
    delete state.failures['pages:read'];

    state.failures['pages:save'] = new Error('disk full');
    await notebook.toggleEditMode();
    await flushPromises();
    notebook.bodyDraft = '# Current\n\nUnsaved\n';
    await notebook.savePage();
    await flushPromises();
    expect(wrapper.find('.cp-banner-title').text()).toBe('Could not save page');
    expect(wrapper.find('.cp-banner-title').text()).not.toMatch(/note/iu);
  });

  it('exposes one recent notebook picker action without an inline list or submenu', async () => {
    const state = freshState({
      recents: [
        { root: '/recent/Beta', name: 'Beta Notebook' },
        { root: '/recent/Alpha', name: 'Alpha Notebook' }
      ]
    });
    installBridge(state);
    const wrapper = await mountApp();
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const items = wrapper.findAll('[role="menuitem"]');
    const recentItems = items.filter((item) => item.text().trim().startsWith('Recent Notebooks'));
    expect(recentItems).toHaveLength(1);
    expect(recentItems[0]!.text().trim()).toMatch(/^Recent Notebooks/u);
    expect(items.length).toBeLessThanOrEqual(15);
    for (const item of items) {
      expect(item.text()).not.toContain('Beta Notebook');
      expect(item.text()).not.toContain('/recent/Alpha');
    }
    expect(wrapper.find('[role="menu"] [role="menu"]').exists()).toBe(false);
    expect(recentItems[0]!.attributes('aria-haspopup')).toBeUndefined();
  });

  it('opens About dialog with application name, version, icon, focus and Esc close', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = await mountApp();
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const about = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'About Cartapacio');
    expect(about).toBeTruthy();
    await about!.trigger('click');
    await flushPromises();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="About Cartapacio"]'
    ) as HTMLElement | null;
    expect(dialog).toBeTruthy();
    expect(dialog?.textContent).toContain('Cartapacio');
    expect(dialog?.textContent).toContain('Version 1.0.0');
    const icon = dialog?.querySelector('img.cp-about-icon') as HTMLImageElement | null;
    expect(icon).toBeTruthy();
    expect(icon?.getAttribute('src')).toBeTruthy();
    const close = dialog?.querySelector('button') as HTMLButtonElement | null;
    expect(document.activeElement).toBe(close);
    dialog?.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();
    expect(
      document.body.querySelector('[role="dialog"][aria-label="About Cartapacio"]')
    ).toBeNull();
  });

  it('exposes unique access keys in menus and dialogs and activates or focuses with Alt+mnemonic', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = await mountApp();
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const menu = document.body.querySelector(
      '[role="menu"][aria-label="Main Menu"]'
    ) as HTMLElement;
    expect(menu).toBeTruthy();
    const items = Array.from(
      menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])')
    );
    const menuKeys = items.map((item) => item.dataset.accessKey);
    expect(menuKeys.every((key) => typeof key === 'string' && key.length === 1)).toBe(true);
    expect(new Set(menuKeys).size).toBe(menuKeys.length);
    expect(menu.querySelectorAll('u.cp-mnemonic').length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.textContent?.trim()).not.toContain('_');
      expect(item.textContent?.trim().length).toBeGreaterThan(0);
    }
    const preferencesItem = items.find((item) => item.textContent?.trim() === 'Preferences')!;
    const preferencesKey = preferencesItem.dataset.accessKey!;
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: preferencesKey, altKey: true, bubbles: true })
    );
    await flushPromises();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Preferences"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    const controls = Array.from(dialog.querySelectorAll<HTMLElement>('[data-access-key]'));
    const controlKeys = controls.map((control) => control.dataset.accessKey!);
    expect(new Set(controlKeys).size).toBe(controlKeys.length);
    expect(dialog.querySelectorAll('u.cp-mnemonic').length).toBeGreaterThan(0);
    const select = dialog.querySelector('#preferences-color-theme') as HTMLSelectElement;
    const selectKey = select.dataset.accessKey!;
    select.blur();
    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: selectKey, altKey: true, bubbles: true })
    );
    expect(document.activeElement).toBe(select);
    const close = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'Close'
    )!;
    const closeKey = close.dataset.accessKey!;
    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: closeKey, altKey: true, bubbles: true })
    );
    expect(document.activeElement).toBe(close);
    expect(close.textContent?.trim()).toBe('Close');
    await wrapper.find('[data-base-path="Current"]').trigger('contextmenu');
    await flushPromises();
    const contextMenu = document.body.querySelector(
      '[role="menu"][aria-label="Page actions"]'
    ) as HTMLElement;
    expect(contextMenu).toBeTruthy();
    const contextItems = Array.from(
      contextMenu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])')
    );
    const contextKeys = contextItems.map((item) => item.dataset.accessKey!);
    expect(new Set(contextKeys).size).toBe(contextKeys.length);
    const renameItem = contextItems.find((item) => item.textContent?.trim() === 'Rename…')!;
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: renameItem.dataset.accessKey!,
        altKey: true,
        bubbles: true
      })
    );
    await flushPromises();
    const renameDialog = document.body.querySelector(
      '[role="dialog"][aria-label="Rename Page"]'
    ) as HTMLElement;
    expect(renameDialog).toBeTruthy();
    expect(renameDialog.querySelectorAll('u.cp-mnemonic').length).toBeGreaterThan(0);
    const renameControls = Array.from(
      renameDialog.querySelectorAll<HTMLElement>('[data-access-key]')
    );
    const renameKeys = renameControls.map((control) => control.dataset.accessKey!);
    expect(new Set(renameKeys).size).toBe(renameKeys.length);
    const cancel = Array.from(renameDialog.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'Cancel'
    )!;
    const cancelKey = cancel.dataset.accessKey!;
    cancel.blur();
    renameDialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: cancelKey, altKey: true, bubbles: true })
    );
    expect(document.activeElement).toBe(cancel);
  });

  it('opens the selected recent notebook row and closes the picker', async () => {
    const state = freshState({
      recents: [
        { root: '/recent/Beta', name: 'Beta Notebook' },
        { root: '/recent/Alpha', name: 'Alpha Notebook' }
      ],
      openPathResult: (root) => ({
        snapshot: makeSnapshot({
          rootName: root.endsWith('Beta') ? 'Beta Notebook' : 'Alpha Notebook',
          pages: [page('Selected')]
        }),
        opened: {
          basePath: 'Selected' as never,
          contentPath: 'Selected.md' as never,
          draft: false
        },
        notices: []
      })
    });
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const recentItem = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim().startsWith('Recent Notebooks'));
    await recentItem!.trigger('click');
    await flushPromises();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Recent Notebooks"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    const rows = Array.from(dialog.querySelectorAll<HTMLButtonElement>('.cp-recent-row'));
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Beta Notebook'),
      expect.stringContaining('Alpha Notebook')
    ]);
    rows[0]!.click();
    await flushPromises();
    expect(state.calls.some((call) => call.channel === 'notebook:open-path')).toBe(true);
    const openCall = state.calls.find((call) => call.channel === 'notebook:open-path');
    expect(openCall?.payload).toEqual({ path: '/recent/Beta' });
    expect(
      document.body.querySelector('[role="dialog"][aria-label="Recent Notebooks"]')
    ).toBeNull();
    expect(notebook.snapshot?.rootName).toBe('Beta Notebook');
    expect(notebook.activeContentPath).toBe('Selected.md');
  });

  it('handles a missing recent notebook safely without clearing the current notebook', async () => {
    const state = freshState({
      recents: [{ root: '/missing/Notebook', name: 'Notebook' }],
      openPathError: 'Notebook folder does not exist'
    });
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    const app = useAppStore();
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    await wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim().startsWith('Recent Notebooks'))!
      .trigger('click');
    await flushPromises();
    const row = document.body.querySelector('.cp-recent-row') as HTMLButtonElement;
    expect(row).toBeTruthy();
    row.click();
    await flushPromises();
    expect(app.toasts.at(-1)).toMatchObject({
      message: 'Notebook folder does not exist',
      kind: 'error'
    });
    expect(
      document.body.querySelector('[role="dialog"][aria-label="Recent Notebooks"]')
    ).toBeNull();
    expect(notebook.snapshot?.rootName).toBe('Notebook');
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(wrapper.find('article[aria-label="Page content"]').text()).toContain('Current');
  });
});
