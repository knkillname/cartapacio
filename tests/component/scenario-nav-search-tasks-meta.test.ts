// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useSearchStore } from '../../src/renderer/src/stores/search';
import { useTasksStore } from '../../src/renderer/src/stores/tasks';
import type { IpcEvent } from '../../src/core/model/ipc.js';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  OpenPageTarget,
  PageDto,
  PagePropertiesDto,
  PageReadResult,
  PendingTaskDto,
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
    ignoredFolders?: string[];
    activePlugins?: string[];
    generation?: number;
  } = {}
): NotebookSnapshotDto {
  const pages = options.pages ?? [page('Current'), page('Other')];
  return {
    workspaceId: 'ws-search-tasks-meta' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation: options.generation ?? 1,
    pageCount: countPages(pages),
    config: {
      initialPage: null,
      ignoredFolders: options.ignoredFolders ?? [],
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
      activeFeatures: ['toc', 'tables'],
      activePlugins: options.activePlugins ?? ['tasks-explorer', 'journal'],
      capabilityOverrideIds: [],
      pluginOverrideIds: []
    },
    pages
  };
}

function filterIgnoredPages(pages: PageDto[], ignored: string[]): PageDto[] {
  const result: PageDto[] = [];
  for (const node of pages) {
    const base = String(node.basePath);
    if (ignored.some((folder) => base === folder || base.startsWith(`${folder}/`))) continue;
    result.push({ ...node, subpages: filterIgnoredPages(node.subpages, ignored) });
  }
  return result;
}

interface BridgeState {
  snapshot: NotebookSnapshotDto | null;
  opened: OpenPageTarget | null;
  calls: { channel: string; payload: unknown; workspaceId: unknown }[];
  pageContents: Record<string, { title: string; body: string }>;
  handlers: Record<string, (payload: unknown) => unknown>;
  failures: Record<string, unknown>;
  tasks: PendingTaskDto[];
  searchStarts: { query: string; generation: number; workspaceId: unknown }[];
  appearance: SystemAppearance;
  listener: ((event: IpcEvent) => void) | null;
}

function freshState(
  snapshot: NotebookSnapshotDto | null,
  opened: OpenPageTarget | null
): BridgeState {
  return {
    snapshot,
    opened,
    calls: [],
    pageContents: {},
    handlers: {},
    failures: {},
    tasks: [],
    searchStarts: [],
    appearance: { dark: false, highContrast: false, textScale: 1 },
    listener: null
  };
}

function installBridge(state: BridgeState) {
  let nextRequest = 0;
  const request = vi.fn(async (channel: string, payload?: unknown, workspaceId?: unknown) => {
    state.calls.push({ channel, payload, workspaceId });
    if (Object.prototype.hasOwnProperty.call(state.failures, channel)) {
      throw state.failures[channel];
    }
    const handler = state.handlers[channel];
    if (handler) return handler(payload);
    if (channel === 'app:get-appearance') return state.appearance;
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') return { open: true };
    if (channel === 'app:set-toc-open') return { open: true };
    if (channel === 'notebook:get-snapshot') {
      if (!state.snapshot) return null;
      return {
        snapshot: state.snapshot,
        opened: state.opened,
        notices: []
      } satisfies NotebookOpenResult;
    }
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'notebook:refresh') return state.snapshot;
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'recovery:capture' || channel === 'recovery:discard') return { ok: true };
    if (channel === 'links:classify') return {};
    if (channel === 'resources:list') return [];
    if (channel === 'journal:calendar') return { days: [] };
    if (channel === 'search:start') {
      const data = payload as { query: string; generation: number };
      nextRequest += 1;
      state.searchStarts.push({
        query: data.query,
        generation: data.generation,
        workspaceId
      });
      return { started: true, requestId: `req-search-${nextRequest}` };
    }
    if (channel === 'tasks:collect') {
      const ignored = state.snapshot?.config.ignoredFolders ?? [];
      const tasks = state.tasks.filter((task) => {
        const path = String(task.noteRelativePath);
        return !ignored.some((folder) => path === `${folder}.md` || path.startsWith(`${folder}/`));
      });
      return { tasks: tasks.map((task) => ({ ...task })), skippedNotes: [] };
    }
    if (channel === 'tasks:complete') {
      const data = payload as { notePath: string; markerStart: number; markerEnd: number };
      state.tasks = state.tasks.filter(
        (task) =>
          !(
            String(task.noteRelativePath) === data.notePath &&
            task.markerStart === data.markerStart &&
            task.markerEnd === data.markerEnd
          )
      );
      return { ok: true };
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      const basePath = data.contentPath.replace(/\.md$/u, '');
      const content = state.pageContents[data.contentPath];
      const title = content?.title ?? basePath.split('/').at(-1) ?? basePath;
      const body = content?.body ?? `# ${title}\n`;
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: basePath as never,
        title,
        displayTitle: title,
        body,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'h', size: body.length, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'pages:save') {
      const data = payload as { contentPath: string; title: string; body: string };
      state.pageContents[data.contentPath] = { title: data.title, body: data.body };
      return {
        status: 'saved',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.title,
        displayTitle: data.title,
        body: data.body,
        baseline: { hash: 'h2', size: data.body.length, mtimeMs: 2, exists: true },
        created: false,
        createdTimestamp: '2026-12-01T10:00:00+00:00',
        updatedTimestamp: '2026-12-26T00:00:00+00:00'
      } satisfies SavePageResult;
    }
    if (channel === 'pages:properties') {
      const data = payload as { basePath: string };
      const basePath = data.basePath;
      const title = basePath.split('/').at(-1) ?? basePath;
      return {
        basePath: basePath as never,
        contentPath: `${basePath}.md` as never,
        displayTitle: title,
        tags: [],
        tagsEditable: true,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        pending: false,
        pageInformation: {
          backlinks: [],
          seeAlso: [],
          related: [],
          facts: {
            title,
            path: `${basePath}.md`,
            tags: [],
            tagsSupported: true,
            created: '2026-12-01T10:00:00+00:00',
            updated: '2026-12-20T12:30:00+00:00',
            headingCount: 1,
            wordCount: 2
          }
        }
      } satisfies PagePropertiesDto;
    }
    if (channel === 'config:update') {
      const edit = (payload as { edit: Record<string, unknown> }).edit;
      if (state.snapshot) {
        const ignored = [...state.snapshot.config.ignoredFolders];
        if (edit.kind === 'add-ignored-folder') {
          const path = String(edit.path);
          if (!ignored.includes(path)) ignored.push(path);
        } else if (edit.kind === 'remove-ignored-folder') {
          const path = String(edit.path);
          const index = ignored.indexOf(path);
          if (index >= 0) ignored.splice(index, 1);
        }
        ignored.sort();
        state.snapshot = {
          ...state.snapshot,
          generation: state.snapshot.generation + 1,
          pageCount: countPages(filterIgnoredPages(state.snapshot.pages, ignored)),
          config: { ...state.snapshot.config, ignoredFolders: ignored },
          pages: filterIgnoredPages(state.snapshot.pages, ignored)
        };
        return { ...state.snapshot, changed: true };
      }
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
  return request;
}

const wrappers: ReturnType<typeof mount>[] = [];

async function mountApp() {
  const wrapper = mount(App, { attachTo: document.body });
  wrappers.push(wrapper);
  await flushPromises();
  await flushPromises();
  return wrapper;
}

const wait = (ms = 120): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-polarity');
  document.documentElement.removeAttribute('data-high-contrast');
});

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount();
});

describe('search, task tracking, and properties availability scenarios', () => {
  it('renders baseline task syntax in Read view and raw task markers in Edit view when the tasks plugin is disabled', async () => {
    const state = freshState(
      makeSnapshot({
        pages: [page('Current')],
        activePlugins: ['journal']
      }),
      { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false }
    );
    state.pageContents['Current.md'] = {
      title: 'Current',
      body: '# Current\n\n- [ ] Pending task\n- [x] Done task\n'
    };
    installBridge(state);
    const wrapper = await mountApp();
    expect(wrapper.find('button[aria-label="Tasks"]').exists()).toBe(false);
    const markers = wrapper.findAll('.cp-task-marker');
    expect(markers.map((marker) => marker.text())).toEqual(['☒', '☑']);
    expect(markers[0]!.attributes('aria-label')).toBe('Pending task');
    expect(markers[1]!.attributes('aria-label')).toBe('Completed task');
    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await flushPromises();
    const source = wrapper.find('.cm-content').text();
    expect(source).toContain('- [ ] Pending task');
    expect(source).toContain('- [x] Done task');
    const sourceMarkers = wrapper.findAll('.cp-source-task-marker');
    expect(sourceMarkers.map((marker) => marker.text())).toEqual(['[ ]', '[x]']);
  });

  it('refreshes the task list when ignored folders are added and removed in Notebook Settings', async () => {
    const state = freshState(makeSnapshot({ pages: [page('Current'), page('Archive')] }), {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    state.tasks = [
      {
        noteRelativePath: 'Current.md' as never,
        noteTitle: 'Current',
        text: 'Visible task',
        markerStart: 5,
        markerEnd: 8
      },
      {
        noteRelativePath: 'Archive/Page.md' as never,
        noteTitle: 'Archived',
        text: 'Ignored task',
        markerStart: 5,
        markerEnd: 8
      }
    ];
    installBridge(state);
    const wrapper = await mountApp();
    const tasks = useTasksStore();
    await wrapper.find('button[aria-label="Tasks"]').trigger('click');
    await flushPromises();
    const taskTexts = (): string[] =>
      wrapper.findAll('.cp-task-row').map((row) => row.text().replace(/\s+/gu, ' ').trim());
    expect(tasks.tasks.map((task) => task.text)).toEqual(['Visible task', 'Ignored task']);
    expect(taskTexts().join(' | ')).toContain('Visible task');
    expect(taskTexts().join(' | ')).toContain('Ignored task');

    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    await wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Notebook Settings')!
      .trigger('click');
    await flushPromises();
    const ignoredInput = document.body.querySelector(
      '#settings-ignored-folder'
    ) as HTMLInputElement;
    ignoredInput.value = 'Archive';
    ignoredInput.dispatchEvent(new Event('input', { bubbles: true }));
    const addButton = Array.from(document.body.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Add Ignored Folder'
    ) as HTMLButtonElement;
    addButton.click();
    await flushPromises();
    await flushPromises();
    expect(useNotebookStore().snapshot?.config.ignoredFolders).toEqual(['Archive']);
    expect(tasks.tasks.map((task) => task.text)).toEqual(['Visible task']);
    expect(taskTexts().join(' | ')).toContain('Visible task');
    expect(taskTexts().join(' | ')).not.toContain('Ignored task');

    const removeButton = document.body.querySelector(
      'button[aria-label="Remove Archive from Ignored Folders"]'
    ) as HTMLButtonElement;
    removeButton.click();
    await flushPromises();
    await flushPromises();
    expect(useNotebookStore().snapshot?.config.ignoredFolders).toEqual([]);
    expect(tasks.tasks.map((task) => task.text)).toEqual(['Visible task', 'Ignored task']);
    expect(taskTexts().join(' | ')).toContain('Ignored task');
  });

  it('flattens task marker colors in high contrast while keeping cross and check shapes distinct', async () => {
    const state = freshState(makeSnapshot({ pages: [page('Current')] }), {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    state.appearance = {
      dark: false,
      highContrast: true,
      textScale: 1,
      foreground: '#000000',
      background: '#ffffff',
      accent: '#0055aa'
    };
    state.pageContents['Current.md'] = {
      title: 'Current',
      body: '# Current\n\n- [ ] Pending task\n- [x] Done task\n'
    };
    installBridge(state);
    const wrapper = await mountApp();
    const root = document.documentElement;
    expect(root.dataset.highContrast).toBe('true');
    const pendingColor = root.style.getPropertyValue('--cp-task-unchecked');
    const doneColor = root.style.getPropertyValue('--cp-task-checked');
    expect(pendingColor).toBeTruthy();
    expect(doneColor).toBe(pendingColor);
    const pending = wrapper.find('.cp-task-marker--pending');
    const done = wrapper.find('.cp-task-marker--done');
    expect(pending.text()).toBe('☒');
    expect(done.text()).toBe('☑');
    expect(pending.text()).not.toBe(done.text());
    expect(pending.attributes('aria-label')).toBe('Pending task');
    expect(done.attributes('aria-label')).toBe('Completed task');
    expect(pending.attributes('role')).toBe('img');
    expect(done.attributes('role')).toBe('img');
  });

  it('keeps search unavailable when no notebook is open', async () => {
    const state = freshState(null, null);
    installBridge(state);
    const wrapper = await mountApp();
    expect(wrapper.find('button[aria-label="Search Pages"]').exists()).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true }));
    await flushPromises();
    expect(wrapper.find('input[aria-label="Search pages"]').exists()).toBe(false);
    expect(wrapper.find('section[aria-label="Search Pages"]').exists()).toBe(false);
    expect(useSearchStore().results).toEqual([]);
    expect(state.searchStarts).toHaveLength(0);
    expect(useNotebookStore().contentView).toBe('content');
    expect(wrapper.find('.cp-placeholder').text()).toContain('Open a notebook');
  });

  it('searches every page from Read, Resources, Tasks, Edit, and a collapsed sidebar branch', async () => {
    const state = freshState(
      makeSnapshot({
        pages: [page('Current'), page('Projects', 'Projects', [page('Projects/Plan', 'Plan')])]
      }),
      { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false }
    );
    state.pageContents['Current.md'] = { title: 'Current', body: '# Current\n\nStart here\n' };
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    expect(notebook.isExpanded('Projects')).toBe(false);
    expect(wrapper.find('[data-base-path="Projects/Plan"]').exists()).toBe(false);

    const runSearchFromCurrentView = async (label: string): Promise<void> => {
      const startsBefore = state.searchStarts.length;
      expect(wrapper.find('input[aria-label="Search pages"]').exists(), label).toBe(false);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true }));
      await flushPromises();
      const input = wrapper.find('input[aria-label="Search pages"]');
      expect(input.exists(), label).toBe(true);
      await input.setValue('needle');
      await wait();
      expect(state.searchStarts.length, label).toBe(startsBefore + 1);
      const start = state.searchStarts.at(-1)!;
      expect(start.query, label).toBe('needle');
      expect(start.workspaceId, label).toBe('ws-search-tasks-meta');
      state.listener?.({
        type: 'search:batch',
        workspaceId: 'ws-search-tasks-meta' as never,
        data: {
          generation: start.generation,
          isFinal: true,
          results: [
            {
              basePath: 'Current',
              contentPath: 'Current.md',
              relativePath: 'Current.md',
              title: 'Current',
              snippet: 'needle in current',
              rank: 'body',
              pending: false
            },
            {
              basePath: 'Projects/Plan',
              contentPath: 'Projects/Plan.md',
              relativePath: 'Projects/Plan.md',
              title: 'Plan',
              snippet: 'needle in plan',
              rank: 'body',
              pending: false
            }
          ]
        }
      });
      await flushPromises();
      const options = wrapper.findAll('[role="option"]');
      expect(options.length, label).toBe(2);
      expect(options.map((option) => option.text()).join(' | '), label).toContain('Current');
      expect(options.map((option) => option.text()).join(' | '), label).toContain('Plan');
      await input.setValue('');
      await flushPromises();
      await input.trigger('keydown', { key: 'Escape' });
      await flushPromises();
      expect(wrapper.find('input[aria-label="Search pages"]').exists(), label).toBe(false);
    };

    await runSearchFromCurrentView('Read');
    expect(notebook.contentView).toBe('content');

    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    expect(notebook.contentView).toBe('resources');
    await runSearchFromCurrentView('Resources');
    expect(notebook.contentView).toBe('resources');
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();

    await wrapper.find('button[aria-label="Tasks"]').trigger('click');
    await flushPromises();
    expect(notebook.contentView).toBe('tasks');
    await runSearchFromCurrentView('Tasks');
    expect(notebook.contentView).toBe('tasks');
    await wrapper.find('button[aria-label="Tasks"]').trigger('click');
    await flushPromises();

    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await flushPromises();
    expect(notebook.openInEdit).toBe(true);
    await runSearchFromCurrentView('Edit');
    expect(notebook.contentView).toBe('content');
    expect(notebook.openInEdit).toBe(true);
    expect(wrapper.find('section[aria-label="Edit page"]').exists()).toBe(true);
  });

  it('hides the header Page Menu when no page is open while sidebar context menus still offer Properties', async () => {
    const state = freshState(makeSnapshot({ pages: [page('Current'), page('Other')] }), null);
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    expect(notebook.activePage).toBeNull();
    expect(wrapper.find('button[aria-label="Page Menu"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('Select a Page');
    const otherRow = wrapper.find('[data-base-path="Other"]');
    expect(otherRow.exists()).toBe(true);
    await otherRow.trigger('contextmenu');
    await flushPromises();
    const propertiesButton = Array.from(
      document.body.querySelectorAll('[role="menu"][aria-label="Page actions"] [role="menuitem"]')
    ).find((item) => item.textContent?.trim() === 'Properties') as HTMLButtonElement;
    expect(propertiesButton).toBeTruthy();
    propertiesButton.click();
    await flushPromises();
    expect(state.calls.find((call) => call.channel === 'pages:properties')?.payload).toEqual({
      basePath: 'Other'
    });
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Properties"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.querySelector('#properties-tags-input')).toBeTruthy();
    expect(notebook.activePage).toBeNull();
    expect(notebook.activeBasePath).toBeNull();
    expect(wrapper.find('button[aria-label="Page Menu"]').exists()).toBe(false);
  });
});
