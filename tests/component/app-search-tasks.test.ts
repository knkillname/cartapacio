// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useSearchStore } from '../../src/renderer/src/stores/search';
import type { IpcEvent } from '../../src/core/model/ipc.js';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PendingTaskDto,
  PageReadResult
} from '../../src/core/model/app.js';

function makeSnapshot(
  generation = 1,
  activePlugins = ['tasks-explorer', 'journal']
): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-app' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation,
    pageCount: 1,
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
      activeFeatures: ['tables'],
      activePlugins,
      capabilityOverrideIds: [],
      pluginOverrideIds: []
    },
    pages: [
      {
        basePath: 'Current' as never,
        contentPath: 'Current.md' as never,
        name: 'Current',
        title: 'Current',
        pending: false,
        hasContentFile: true,
        subpages: []
      }
    ]
  };
}

interface State {
  snapshot: NotebookSnapshotDto;
  tasks: PendingTaskDto[];
  starts: { query: string; generation: number }[];
  listener: ((event: IpcEvent) => void) | null;
  saveError: string | null;
  nextRequest: number;
}

function installBridge(state: State) {
  const openResult: NotebookOpenResult = {
    snapshot: state.snapshot,
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  };
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'notebook:get-snapshot') return openResult;
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'pages:read') {
      return {
        kind: 'content',
        contentPath: 'Current.md' as never,
        basePath: 'Current' as never,
        title: 'Current',
        displayTitle: 'Current',
        body: '# Current\n\nHello world\n',
        created: '2026-01-01T00:00:00Z',
        updated: '2026-01-01T00:00:00Z',
        baseline: { hash: 'h', size: 5, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'search:start') {
      const data = payload as { query: string; generation: number };
      state.starts.push(data);
      state.nextRequest += 1;
      return { started: true, requestId: `req-${state.nextRequest}` };
    }
    if (channel === 'tasks:collect') return { tasks: state.tasks, skippedNotes: [] };
    if (channel === 'tasks:complete') {
      state.tasks = [];
      return { ok: true };
    }
    if (channel === 'pages:save') {
      if (state.saveError) throw new Error(state.saveError);
      const data = payload as { contentPath: string; title: string; body: string };
      return {
        status: 'saved',
        contentPath: 'Current.md',
        basePath: 'Current',
        title: data.title,
        displayTitle: data.title,
        body: data.body,
        baseline: { hash: 'h2', size: data.body.length, mtimeMs: 2, exists: true },
        created: false,
        createdTimestamp: '2026-01-01T00:00:00Z',
        updatedTimestamp: '2026-01-02T00:00:00Z'
      };
    }
    return {};
  });
  window.cartapacio = {
    platform: 'linux',
    appReady: vi.fn(),
    request: request as never,
    cancel: vi.fn(async () => true),
    onEvent: vi.fn((listener: (event: IpcEvent) => void) => {
      state.listener = listener;
      return () => undefined;
    }),
    resolveClose: vi.fn(),
    onBeforeClose: vi.fn(() => () => undefined),
    onOpenPath: vi.fn(() => () => undefined),
    onOpenPathError: vi.fn(() => () => undefined)
  };
}

const wait = (ms = 110): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

let state: State;

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
  state = {
    snapshot: makeSnapshot(),
    tasks: [
      {
        noteRelativePath: 'Current.md' as never,
        noteTitle: 'Current',
        text: 'App task',
        markerStart: 3,
        markerEnd: 6
      }
    ],
    starts: [],
    listener: null,
    saveError: null,
    nextRequest: 0
  };
  installBridge(state);
});

describe('app shell search and tasks wiring', () => {
  it('opens search via Ctrl+F and header toggle, routes streaming events, and restores the view on Escape', async () => {
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const searchButton = wrapper.find('button[aria-label="Search Pages"]');
    expect(searchButton.exists()).toBe(true);
    expect(searchButton.attributes('title')).toBe('Search Pages');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true }));
    await flushPromises();
    expect(wrapper.find('input[aria-label="Search pages"]').exists()).toBe(true);
    expect(wrapper.find('h2').text()).toBe('Search Pages');
    expect(wrapper.find('button[aria-label="Search Pages"]').attributes('aria-pressed')).toBe(
      'true'
    );

    const input = wrapper.find('input[aria-label="Search pages"]');
    await input.setValue('alpha');
    await wait();
    state.listener?.({
      type: 'search:batch',
      workspaceId: 'ws-app' as never,
      data: {
        generation: state.starts.at(-1)!.generation,
        results: [
          {
            basePath: 'Current',
            contentPath: 'Current.md',
            relativePath: 'Current.md',
            title: 'Current',
            snippet: 'Hello alpha',
            rank: 'body',
            pending: false
          }
        ],
        isFinal: true
      }
    });
    await flushPromises();
    const option = wrapper.find('[role="option"]');
    expect(option.exists()).toBe(true);
    expect(option.text()).toContain('Hello alpha');
    await option.trigger('click');
    await flushPromises();
    expect(wrapper.find('article[aria-label="Page content"]').exists()).toBe(true);
    expect(wrapper.find('article[aria-label="Page content"]').text()).toContain('Current');

    // Header toggle opens and Escape closes search restoring current page view.
    await wrapper.find('button[aria-label="Search Pages"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('input[aria-label="Search pages"]').exists()).toBe(true);
    await wrapper.find('input[aria-label="Search pages"]').trigger('keydown', { key: 'Escape' });
    await flushPromises();
    expect(wrapper.find('input[aria-label="Search pages"]').exists()).toBe(false);
    expect(wrapper.find('article[aria-label="Page content"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it('toggles Tasks header, completes a task, hides the toggle, and leaves view when plugin is disabled', async () => {
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const tasksButton = wrapper.find('button[aria-label="Tasks"]');
    expect(tasksButton.exists()).toBe(true);
    expect(tasksButton.attributes('title')).toBe('Tasks');
    await tasksButton.trigger('click');
    await flushPromises();
    expect(tasksButton.attributes('aria-pressed')).toBe('true');
    expect(wrapper.text()).toContain('App task');
    expect(wrapper.find('input[aria-label="Complete task: App task"]').exists()).toBe(true);
    const taskBox = wrapper.find('input[aria-label="Complete task: App task"]');
    (taskBox.element as HTMLInputElement).checked = true;
    await taskBox.trigger('change');
    await flushPromises();
    expect(wrapper.find('h2').text()).toBe('No Pending Tasks');

    // Reopen tasks then disable plugin through snapshot (settings/watcher path).
    await wrapper.find('button[aria-label="Tasks"]').trigger('click');
    await flushPromises();
    const notebook = useNotebookStore();
    notebook.applyExternalSnapshot(makeSnapshot(2, ['journal']));
    await flushPromises();
    await flushPromises();
    expect(useSearchStore().results).toEqual([]);
    expect(notebook.contentView).toBe('content');
    expect(wrapper.find('button[aria-label="Tasks"]').exists()).toBe(false);
    expect(wrapper.find('article[aria-label="Page content"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it('hides search and tasks in Edit while Ctrl+F flushes safely, keeps Edit on failed save, and restores Edit on close', async () => {
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const notebook = useNotebookStore();
    await notebook.toggleEditMode();
    await flushPromises();
    expect(notebook.openInEdit).toBe(true);
    expect(wrapper.find('button[aria-label="Search Pages"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Tasks"]').exists()).toBe(false);

    notebook.bodyDraft = '# Current\n\nUnsaved edit\n';
    state.saveError = 'disk full';
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true }));
    await flushPromises();
    expect(notebook.contentView).toBe('content');
    expect(notebook.openInEdit).toBe(true);
    expect(notebook.saveError).toBe('disk full');
    expect(wrapper.find('input[aria-label="Search pages"]').exists()).toBe(false);
    expect(wrapper.find('section[aria-label="Edit page"]').exists()).toBe(true);

    state.saveError = null;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true }));
    await flushPromises();
    expect(notebook.contentView).toBe('search');
    expect(notebook.saveError).toBeNull();
    expect(notebook.bodyDraft).toBe('# Current\n\nUnsaved edit\n');
    expect(wrapper.find('input[aria-label="Search pages"]').exists()).toBe(true);

    await wrapper.find('input[aria-label="Search pages"]').trigger('keydown', { key: 'Escape' });
    await flushPromises();
    expect(notebook.contentView).toBe('content');
    expect(notebook.openInEdit).toBe(true);
    expect(wrapper.find('section[aria-label="Edit page"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Search Pages"]').exists()).toBe(false);
    wrapper.unmount();
  });
});
