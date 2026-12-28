// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SearchBar from '../../src/renderer/src/components/SearchBar.vue';
import SearchView from '../../src/renderer/src/components/SearchView.vue';
import TasksView from '../../src/renderer/src/components/TasksView.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useSearchStore } from '../../src/renderer/src/stores/search';
import { useTasksStore } from '../../src/renderer/src/stores/tasks';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult,
  PendingTaskDto,
  SavePageResult,
  SearchResultDto
} from '../../src/core/model/app.js';

function makeSnapshot(
  generation = 1,
  activePlugins = ['tasks-explorer', 'journal']
): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-search' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation,
    pageCount: 3,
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
      },
      {
        basePath: 'Pending' as never,
        contentPath: 'Pending.md' as never,
        name: 'Pending',
        title: 'Pending Ideas',
        pending: true,
        hasContentFile: false,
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
      }
    ]
  };
}

interface MockState {
  snapshot: NotebookSnapshotDto;
  saveError: string | null;
  completeError: string | null;
  tasks: PendingTaskDto[];
  starts: { query: string; generation: number }[];
  cancelled: string[];
  taskPayloads: Record<string, unknown>[];
  renamed: unknown[];
  nextRequest: number;
}

function installBridge(state: MockState) {
  const openResult: NotebookOpenResult = {
    snapshot: state.snapshot,
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  };
  const request = vi.fn(async (channel: string, payload?: unknown, workspaceId?: unknown) => {
    if (channel === 'notebook:get-snapshot') return openResult;
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'search:start') {
      const data = payload as { query: string; generation: number };
      state.starts.push(data);
      state.nextRequest += 1;
      return { started: true, requestId: `req-search-${state.nextRequest}` };
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string; draftTitle?: string };
      if (data.contentPath === 'Pending.md') {
        return {
          kind: 'draft',
          contentPath: 'Pending.md' as never,
          basePath: 'Pending' as never,
          title: data.draftTitle ?? '',
          displayTitle: data.draftTitle ?? 'Pending',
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
        body: `# ${data.contentPath}\n`,
        created: '2026-01-01T00:00:00Z',
        updated: '2026-01-01T00:00:00Z',
        baseline: { hash: 'h', size: 5, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'pages:save') {
      if (state.saveError) throw new Error(state.saveError);
      const data = payload as { contentPath: string; title: string; body: string };
      return {
        status: 'saved',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.title,
        displayTitle: data.title,
        body: data.body,
        baseline: { hash: 'h2', size: data.body.length, mtimeMs: 2, exists: true },
        created: false,
        createdTimestamp: '2026-01-01T00:00:00Z',
        updatedTimestamp: '2026-01-02T00:00:00Z'
      } satisfies SavePageResult;
    }
    if (channel === 'tasks:collect') {
      return { tasks: state.tasks.map((task) => ({ ...task })), skippedNotes: [] };
    }
    if (channel === 'tasks:complete') {
      state.taskPayloads.push(payload as Record<string, unknown>);
      if (state.completeError) throw new Error(state.completeError);
      const data = payload as { notePath: string; markerStart: number; markerEnd: number };
      state.tasks = state.tasks.filter(
        (task) =>
          !(
            task.noteRelativePath === data.notePath &&
            task.markerStart === data.markerStart &&
            task.markerEnd === data.markerEnd
          )
      );
      return { ok: true };
    }
    if (channel === 'pages:create-untitled') {
      state.renamed.push(payload);
      return { contentPath: 'Untitled.md', snapshot: state.snapshot };
    }
    void workspaceId;
    return {};
  });
  const cancel = vi.fn(async (requestId: string) => {
    state.cancelled.push(requestId);
    return true;
  });
  window.cartapacio = {
    platform: 'linux',
    appReady: vi.fn(),
    request: request as never,
    cancel: cancel as never,
    onEvent: vi.fn(() => () => undefined),
    resolveClose: vi.fn(),
    onBeforeClose: vi.fn(() => () => undefined),
    onOpenPath: vi.fn(() => () => undefined),
    onOpenPathError: vi.fn(() => () => undefined)
  };
  return { request, cancel };
}

function freshState(): MockState {
  return {
    snapshot: makeSnapshot(),
    saveError: null,
    completeError: null,
    tasks: [
      {
        noteRelativePath: 'Current.md' as never,
        noteTitle: 'Current',
        text: 'Buy milk',
        markerStart: 10,
        markerEnd: 13
      }
    ],
    starts: [],
    cancelled: [],
    taskPayloads: [],
    renamed: [],
    nextRequest: 0
  };
}

const wait = (ms = 110): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function result(overrides: Partial<SearchResultDto>): SearchResultDto {
  return {
    basePath: 'Current' as never,
    contentPath: 'Current.md' as never,
    relativePath: 'Current.md' as never,
    title: 'Current',
    snippet: '',
    rank: 'title-substring',
    pending: false,
    ...overrides
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
});

describe('search store streaming, cancellation, and activation', () => {
  it('streams sorted batches, discards stale generations, cancels superseded work, and activates results', async () => {
    const state = freshState();
    const { cancel } = installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const search = useSearchStore();
    expect(await search.open()).toBe(true);
    expect(notebook.contentView).toBe('search');
    expect(search.done).toBe(true);

    search.query = 'alpha';
    await wait();
    expect(state.starts).toHaveLength(1);
    expect(state.starts[0]?.query).toBe('alpha');
    const alphaGeneration = state.starts[0]!.generation;
    const bodyResult = result({
      basePath: 'Other' as never,
      contentPath: 'Other.md' as never,
      relativePath: 'Other.md' as never,
      title: 'Other',
      snippet: '… alpha body snippet …',
      rank: 'body'
    });
    const titleResult = result({ title: 'Alpha Title', rank: 'title-exact' });
    search.handleEvent({
      type: 'search:batch',
      workspaceId: 'ws-search' as never,
      data: { generation: alphaGeneration, results: [bodyResult], isFinal: false }
    });
    expect(search.results).toHaveLength(1);
    expect(search.busy).toBe(true);
    search.handleEvent({
      type: 'search:batch',
      workspaceId: 'ws-search' as never,
      data: { generation: alphaGeneration, results: [titleResult], isFinal: true }
    });
    expect(search.results.map((item) => item.title)).toEqual(['Alpha Title', 'Other']);
    expect(search.busy).toBe(false);
    expect(search.done).toBe(true);

    search.query = 'beta';
    await wait();
    expect(state.starts).toHaveLength(2);
    expect(cancel).toHaveBeenCalledWith('req-search-1');
    const betaGeneration = state.starts[1]!.generation;
    expect(betaGeneration).toBeGreaterThan(alphaGeneration);
    search.handleEvent({
      type: 'search:batch',
      workspaceId: 'ws-search' as never,
      data: {
        generation: alphaGeneration,
        results: [result({ title: 'Stale Result' })],
        isFinal: true
      }
    });
    expect(search.results.map((item) => item.title)).not.toContain('Stale Result');
    const betaResult = result({
      basePath: 'Other' as never,
      contentPath: 'Other.md' as never,
      relativePath: 'Other.md' as never,
      title: 'Beta Page'
    });
    search.handleEvent({
      type: 'search:batch',
      workspaceId: 'ws-search' as never,
      data: { generation: betaGeneration, results: [betaResult], isFinal: true }
    });
    expect(search.results.map((item) => item.title)).toEqual(['Beta Page']);

    // Pending page opens as Edit draft without creating a file.
    const pendingResult = result({
      basePath: 'Pending' as never,
      contentPath: 'Pending.md' as never,
      relativePath: 'Pending.md' as never,
      title: 'Pending Ideas',
      pending: true
    });
    await search.activate(pendingResult);
    expect(notebook.contentView).toBe('content');
    expect(notebook.openInEdit).toBe(true);
    expect(notebook.activeContentPath).toBe('Pending.md');
    expect(notebook.activePage?.displayTitle).toBe('Pending Ideas');
    expect(state.renamed).toHaveLength(0);

    // Existing page opens in Read with history and sidebar selection.
    await search.open();
    await search.activate(result({ title: 'Current' }));
    expect(notebook.openInEdit).toBe(false);
    expect(notebook.activeBasePath).toBe('Current');
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(notebook.canGoBack).toBe(true);
  });

  it('cancels on close, restores previous view, refreshes on notebook changes, and aborts when Edit save fails', async () => {
    const state = freshState();
    const { cancel } = installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const search = useSearchStore();
    const tasks = useTasksStore();
    await tasks.open();
    expect(notebook.contentView).toBe('tasks');
    await search.open();
    expect(notebook.contentView).toBe('search');
    expect(search.query).toBe('');
    search.query = 'alpha';
    await wait();
    expect(state.starts).toHaveLength(1);
    search.close();
    expect(notebook.contentView).toBe('tasks');
    expect(cancel).toHaveBeenCalledWith('req-search-1');
    search.handleEvent({
      type: 'search:batch',
      workspaceId: 'ws-search' as never,
      data: {
        generation: state.starts[0]!.generation,
        results: [result({ title: 'Late Result' })],
        isFinal: true
      }
    });
    expect(search.results).toHaveLength(0);

    // Snapshot generation change refreshes active query.
    await search.open();
    search.query = 'alpha';
    await wait();
    expect(state.starts).toHaveLength(2);
    notebook.applyExternalSnapshot(makeSnapshot(2));
    await wait();
    expect(state.starts).toHaveLength(3);
    search.query = '';
    search.close();

    // Failed save keeps Edit open and does not enter search.
    await notebook.openContentPath('Current.md');
    await notebook.toggleEditMode();
    notebook.bodyDraft = 'unsaved edits';
    state.saveError = 'disk full';
    expect(await search.open()).toBe(false);
    expect(notebook.contentView).toBe('content');
    expect(notebook.openInEdit).toBe(true);
    expect(notebook.saveError).toBe('disk full');
  });
});

describe('tasks store collection, completion, navigation, and refresh', () => {
  it('collects pending tasks, handles failures safely, completes, navigates, and leaves when plugin disabled', async () => {
    const state = freshState();
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    const tasks = useTasksStore();
    expect(tasks.available).toBe(true);
    await tasks.open();
    expect(notebook.contentView).toBe('tasks');
    expect(tasks.tasks.map((task) => task.text)).toEqual(['Buy milk']);

    state.completeError = 'disk full';
    await tasks.complete(tasks.tasks[0]!);
    expect(tasks.tasks).toHaveLength(1);
    expect(app.toasts.at(-1)?.message).toBe('disk full');
    expect(app.toasts.at(-1)?.kind).toBe('error');

    state.completeError = null;
    await tasks.complete(tasks.tasks[0]!);
    expect(tasks.tasks).toHaveLength(0);
    expect(state.taskPayloads.at(-1)).toEqual({
      notePath: 'Current.md',
      markerStart: 10,
      markerEnd: 13
    });

    // Snapshot generation change refreshes tasks while Tasks view is active.
    state.tasks = [
      {
        noteRelativePath: 'Other.md' as never,
        noteTitle: 'Other',
        text: 'Second task',
        markerStart: 4,
        markerEnd: 7
      }
    ];
    notebook.applyExternalSnapshot(makeSnapshot(2));
    await flushPromises();
    await nextTick();
    expect(tasks.tasks.map((task) => task.text)).toEqual(['Second task']);

    await tasks.openTask(tasks.tasks[0]!);
    expect(notebook.contentView).toBe('content');
    expect(notebook.activeContentPath).toBe('Other.md');
    expect(notebook.activeBasePath).toBe('Other');
    expect(notebook.openInEdit).toBe(false);

    await tasks.open();
    expect(notebook.contentView).toBe('tasks');
    const disabledSnapshot = makeSnapshot(3, ['journal']);
    notebook.applyExternalSnapshot(disabledSnapshot);
    await flushPromises();
    await nextTick();
    expect(tasks.available).toBe(false);
    expect(notebook.contentView).toBe('content');
  });
});

describe('search and tasks components', () => {
  it('shows guide, searching, and No Results placeholders and renders accessible keyboard results', async () => {
    const state = freshState();
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const search = useSearchStore();
    await search.open();
    const wrapper = mount(SearchView, { attachTo: document.body });
    await flushPromises();
    expect(wrapper.find('h2').text()).toBe('Search Pages');

    search.query = 'nope';
    await wait();
    await flushPromises();
    expect(wrapper.find('h2').text()).toBe('Searching…');
    const generation = state.starts.at(-1)!.generation;
    search.handleEvent({
      type: 'search:batch',
      workspaceId: 'ws-search' as never,
      data: { generation, results: [], isFinal: true }
    });
    await flushPromises();
    expect(wrapper.find('h2').text()).toBe('No Results');
    expect(wrapper.text()).toContain('Try a different search term');

    search.handleEvent({
      type: 'search:batch',
      workspaceId: 'ws-search' as never,
      data: {
        generation,
        results: [
          result({ title: 'First', snippet: 'first snippet' }),
          result({
            basePath: 'Other' as never,
            contentPath: 'Other.md' as never,
            relativePath: 'Other.md' as never,
            title: 'Second',
            snippet: ''
          })
        ],
        isFinal: true
      }
    });
    await flushPromises();
    const options = wrapper.findAll('[role="option"]');
    expect(options).toHaveLength(2);
    expect(options[0]?.attributes('aria-label')).toBe('First, Current.md, first snippet');
    expect(options[0]?.text()).toContain('Current.md');
    expect(options[0]?.text()).toContain('first snippet');
    expect(options[0]?.attributes('aria-selected')).toBe('true');
    options[0]!.element.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
    );
    await nextTick();
    await nextTick();
    expect(document.activeElement).toBe(options[1]!.element);
    expect(options[1]?.attributes('aria-selected')).toBe('true');
    options[1]!.element.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    await flushPromises();
    expect(notebook.contentView).toBe('content');
    expect(notebook.activeContentPath).toBe('Other.md');
    expect(notebook.openInEdit).toBe(false);
    wrapper.unmount();
  });

  it('search bar focuses, updates query, clears, and closes on Escape', async () => {
    const state = freshState();
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const search = useSearchStore();
    await search.open();
    const wrapper = mount(SearchBar, { attachTo: document.body });
    await flushPromises();
    const input = wrapper.find('input[aria-label="Search pages"]');
    expect(document.activeElement).toBe(input.element);
    await input.setValue('alpha');
    expect(search.query).toBe('alpha');
    await flushPromises();
    expect(wrapper.find('[aria-label="Clear search"]').exists()).toBe(true);
    await wrapper.find('[aria-label="Clear search"]').trigger('click');
    expect(search.query).toBe('');
    expect(document.activeElement).toBe(input.element);
    await input.trigger('keydown', { key: 'Escape' });
    await flushPromises();
    expect(notebook.contentView).toBe('content');
    wrapper.unmount();
  });

  it('renders tasks list with accessible checkboxes, empty placeholder, completion, and row activation', async () => {
    const state = freshState();
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const tasks = useTasksStore();
    await tasks.open();
    const wrapper = mount(TasksView, { attachTo: document.body });
    await flushPromises();
    const checkbox = wrapper.find('input[type="checkbox"]');
    expect(checkbox.attributes('aria-label')).toBe('Complete task: Buy milk');
    const rowButton = wrapper.find('.cp-task-open');
    expect(rowButton.text()).toContain('Buy milk');
    expect(rowButton.text()).toContain('Current');
    await rowButton.trigger('click');
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(notebook.openInEdit).toBe(false);
    wrapper.unmount();

    await tasks.open();
    const second = mount(TasksView, { attachTo: document.body });
    await flushPromises();
    const box = second.find('input[type="checkbox"]');
    (box.element as HTMLInputElement).checked = true;
    await box.trigger('change');
    await flushPromises();
    expect(tasks.tasks).toHaveLength(0);
    await flushPromises();
    expect(second.find('h2').text()).toBe('No Pending Tasks');
    second.unmount();
  });
});
