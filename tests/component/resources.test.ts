// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useResourcesStore } from '../../src/renderer/src/stores/resources';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult,
  ResourceEntryDto
} from '../../src/core/model/app.js';

function resource(relativePath: string, kind: 'image' | 'file' = 'file'): ResourceEntryDto {
  const name = relativePath.split('/').at(-1)!;
  return {
    relativePath: relativePath as never,
    filePath: `Current/${relativePath}` as never,
    name,
    kind,
    size: 12
  };
}

function makeSnapshot(generation = 1, materialized = false): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-res' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation,
    pageCount: 2,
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
      activePlugins: ['tasks-explorer', 'journal'],
      capabilityOverrideIds: [],
      pluginOverrideIds: []
    },
    pages: [
      {
        basePath: 'Current' as never,
        contentPath: 'Current.md' as never,
        name: 'Current',
        title: 'Current',
        pending: !materialized,
        hasContentFile: materialized,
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

interface State {
  snapshot: NotebookSnapshotDto;
  resources: ResourceEntryDto[];
  trash: Map<string, ResourceEntryDto[]>;
  addCancelled: boolean;
  materialized: boolean;
  filesAdded: unknown[];
  renamed: unknown[];
  deleted: unknown[];
  opened: unknown[];
  openedFolders: unknown[];
  restored: string[];
  openError: string | null;
  folderError: string | null;
  generation: number;
}

function installBridge(state: State) {
  const openResult = (): NotebookOpenResult => ({
    snapshot: state.snapshot,
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  });
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'notebook:get-snapshot') return openResult();
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      if (data.contentPath === 'Other.md') {
        return {
          kind: 'content',
          contentPath: 'Other.md' as never,
          basePath: 'Other' as never,
          title: 'Other',
          displayTitle: 'Other',
          body: '# Other\n',
          created: '2026-01-01T00:00:00Z',
          updated: '2026-01-01T00:00:00Z',
          baseline: { hash: 'o', size: 8, mtimeMs: 1, exists: true }
        } satisfies PageReadResult;
      }
      if (!state.materialized && state.snapshot.pages[0]?.pending) {
        return {
          kind: 'draft',
          contentPath: 'Current.md' as never,
          basePath: 'Current' as never,
          title: '',
          displayTitle: 'Current',
          body: '',
          pending: true,
          draftKind: 'pending',
          baseline: null
        } satisfies PageReadResult;
      }
      return {
        kind: 'content',
        contentPath: 'Current.md' as never,
        basePath: 'Current' as never,
        title: 'Current',
        displayTitle: 'Current',
        body: '# Current\n\n![Diagram](Current/diagram.png)\n',
        created: '2026-01-01T00:00:00Z',
        updated: '2026-01-01T00:00:00Z',
        baseline: { hash: 'c', size: 12, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'resources:list') {
      return state.resources.map((entry) => ({ ...entry }));
    }
    if (channel === 'resources:add') {
      state.filesAdded.push(payload);
      if (state.addCancelled) {
        return { resources: state.resources, snapshot: state.snapshot, cancelled: true };
      }
      state.resources = [...state.resources, resource('photo.png', 'image')];
      state.materialized = true;
      state.snapshot = makeSnapshot(++state.generation, true);
      return { resources: state.resources, snapshot: state.snapshot };
    }
    if (channel === 'resources:rename') {
      const data = payload as { relativePath: string; newName: string };
      state.renamed.push(data);
      if (data.newName === 'exists.txt') {
        const error = new Error('A resource with that name already exists') as Error & {
          code?: string;
        };
        error.code = 'already-exists';
        throw error;
      }
      state.resources = state.resources.map((entry) =>
        entry.relativePath === data.relativePath
          ? {
              ...entry,
              name: data.newName,
              relativePath: data.newName as never,
              filePath: `Current/${data.newName}` as never
            }
          : entry
      );
      state.snapshot = makeSnapshot(++state.generation, state.materialized);
      return { resources: state.resources, snapshot: state.snapshot, rewriteErrors: [] };
    }
    if (channel === 'resources:delete') {
      const data = payload as { relativePath: string };
      state.deleted.push(data);
      const removed = state.resources.filter((entry) => entry.relativePath === data.relativePath);
      state.resources = state.resources.filter((entry) => entry.relativePath !== data.relativePath);
      const id = `trash-${state.trash.size + 1}`;
      state.trash.set(id, removed);
      state.snapshot = makeSnapshot(++state.generation, state.materialized);
      return {
        id,
        relativePath: data.relativePath,
        resources: state.resources,
        snapshot: state.snapshot
      };
    }
    if (channel === 'trash:restore') {
      const data = payload as { id: string };
      state.restored.push(data.id);
      const removed = state.trash.get(data.id);
      if (!removed) throw new Error('Trash entry not found');
      state.trash.delete(data.id);
      state.resources = [...state.resources, ...removed];
      state.snapshot = makeSnapshot(++state.generation, state.materialized);
      return state.snapshot;
    }
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'opener:open-asset') {
      state.opened.push(payload);
      if (state.openError) throw new Error(state.openError);
      return { opened: true };
    }
    if (channel === 'opener:open-resources-directory') {
      state.openedFolders.push(payload);
      if (state.folderError) throw new Error(state.folderError);
      return { opened: true };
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
  return {
    snapshot: makeSnapshot(),
    resources: [resource('diagram.png', 'image'), resource('docs/notes.txt')],
    trash: new Map(),
    addCancelled: false,
    materialized: false,
    filesAdded: [],
    renamed: [],
    deleted: [],
    opened: [],
    openedFolders: [],
    restored: [],
    openError: null,
    folderError: null,
    generation: 1
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('resource explorer store', () => {
  it('lists via IPC, opens handlers, renames with inline errors, cancels add, and materializes pending pages', async () => {
    const state = freshState();
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    const resources = useResourcesStore();
    await resources.open();
    expect(notebook.contentView).toBe('resources');
    expect(resources.resources.map((entry) => entry.name)).toEqual(['diagram.png', 'notes.txt']);
    resources.setPresentation('list');
    expect(resources.presentation).toBe('list');

    state.openError = 'Blocked executable';
    await resources.openResource(resources.resources[0]!);
    expect(app.toasts.at(-1)?.message).toBe('Blocked executable');
    expect(app.toasts.at(-1)?.kind).toBe('error');
    state.openError = null;
    await resources.openResource(resources.resources[0]!);
    expect(state.opened).toHaveLength(2);
    await resources.openResourcesFolder();
    expect(state.openedFolders).toEqual([{ basePath: 'Current' }]);
    state.folderError = 'Resources directory not found';
    await resources.openResourcesFolder();
    expect(app.toasts.at(-1)?.message).toBe('Resources directory not found');
    expect(app.toasts.at(-1)?.kind).toBe('error');
    state.folderError = null;

    expect(await resources.rename('diagram.png', 'exists.txt')).toBe(
      'A resource with that name already exists'
    );
    expect(resources.resources[0]?.name).toBe('diagram.png');
    expect(await resources.rename('diagram.png', 'figure.png')).toBeNull();
    expect(resources.resources[0]?.name).toBe('figure.png');

    state.addCancelled = true;
    await resources.add();
    expect(state.filesAdded).toHaveLength(1);
    expect(resources.resources.some((entry) => entry.name === 'photo.png')).toBe(false);
    state.addCancelled = false;
    await resources.add();
    expect(resources.resources.some((entry) => entry.name === 'photo.png')).toBe(true);
    expect(notebook.activePage?.kind).toBe('content');
    expect(notebook.activePage?.displayTitle).toBe('Current');
  });
});

describe('resource explorer UI integration', () => {
  it('shows header toggle, grid/list, opens assets, inline rename error, delete undo toast, and empty state', async () => {
    const state = freshState();
    state.materialized = true;
    state.snapshot = makeSnapshot(1, true);
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const resourcesButton = wrapper.find('button[aria-label="Resources"]');
    expect(resourcesButton.exists()).toBe(true);
    expect(resourcesButton.attributes('title')).toBe('Resources');
    expect(resourcesButton.attributes('aria-pressed')).toBe('false');
    await resourcesButton.trigger('click');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Resources"]').attributes('aria-pressed')).toBe('true');
    expect(wrapper.find('section[aria-label="Resources"].cp-resources-view').exists()).toBe(true);
    expect(wrapper.find('.cp-resources-grid').exists()).toBe(true);
    expect(wrapper.text()).toContain('diagram.png');
    expect(wrapper.text()).toContain('docs/notes.txt');
    expect(wrapper.find('img.cp-resource-thumb').attributes('src')).toBe(
      'cartapacio-asset://ws-res/Current/diagram.png'
    );
    await wrapper.find('button[aria-label="List View"]').trigger('click');
    expect(wrapper.find('.cp-resources-list').exists()).toBe(true);

    // Single click selects without opening; double-click/keyboard open via system handler.
    const diagram = wrapper.find('button[aria-label="Open diagram.png"]');
    await diagram.trigger('click');
    await flushPromises();
    expect(state.opened).toEqual([]);
    expect(diagram.attributes('aria-current')).toBe('true');
    expect(wrapper.find('.cp-resource-item--selected').exists()).toBe(true);
    await diagram.trigger('dblclick');
    await flushPromises();
    expect(state.opened).toEqual([{ path: 'Current/diagram.png' }]);
    const notes = wrapper.find('button[aria-label="Open notes.txt"]');
    await notes.trigger('keydown', { key: 'Enter' });
    await notes.trigger('keydown', { key: ' ' });
    await flushPromises();
    expect(state.opened).toHaveLength(3);
    expect(state.opened[1]).toEqual({ path: 'Current/docs/notes.txt' });
    expect(state.opened[2]).toEqual({ path: 'Current/docs/notes.txt' });
    state.opened.length = 0;

    // Open the current page's resources directory through the toolbar action.
    const openFolder = wrapper.find('button[aria-label="Open Resources Directory"]');
    expect(openFolder.exists()).toBe(true);
    expect(openFolder.attributes('title')).toBe('Open Resources Directory');
    await openFolder.trigger('click');
    await flushPromises();
    expect(state.openedFolders).toEqual([{ basePath: 'Current' }]);

    // Rename dialog: inline collision error, then success.
    await wrapper.find('button[aria-label="Rename diagram.png"]').trigger('click');
    await flushPromises();
    const renameInput = document.body.querySelector('#rename-resource-name') as HTMLInputElement;
    expect(renameInput.value).toBe('diagram.png');
    renameInput.value = 'exists.txt';
    renameInput.dispatchEvent(new Event('input'));
    (
      document.body.querySelector('.cp-modal-footer .cp-button--suggested') as HTMLButtonElement
    ).click();
    await flushPromises();
    expect(document.body.querySelector('#rename-resource-error')?.textContent).toContain(
      'already exists'
    );
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy();
    renameInput.value = 'figure.png';
    renameInput.dispatchEvent(new Event('input'));
    (
      document.body.querySelector('.cp-modal-footer .cp-button--suggested') as HTMLButtonElement
    ).click();
    await flushPromises();
    expect(document.body.querySelector('#rename-resource-name')).toBeNull();
    expect(wrapper.text()).toContain('figure.png');

    // Delete shows persistent toast with Undo restoring through trash.
    await wrapper.find('button[aria-label="Delete notes.txt"]').trigger('click');
    await flushPromises();
    expect(state.deleted).toEqual([{ basePath: 'Current', relativePath: 'docs/notes.txt' }]);
    expect(wrapper.text()).not.toContain('docs/notes.txt');
    const toast = wrapper.find('.cp-toast');
    expect(toast.text()).toContain('Resource deleted');
    expect(toast.text()).toContain('Undo');
    await toast.find('.cp-button--flat').trigger('click');
    await flushPromises();
    expect(state.restored).toHaveLength(1);
    expect(wrapper.text()).toContain('docs/notes.txt');

    // Add button triggers IPC and refresh.
    await wrapper.find('button[aria-label="Add Resources"]').trigger('click');
    await flushPromises();
    expect(state.filesAdded.at(-1)).toMatchObject({ basePath: 'Current', title: 'Current' });
    expect(wrapper.text()).toContain('photo.png');

    // Navigation leaves Resources; Edit hides Resources; Tasks hides Resources.
    const notebook = useNotebookStore();
    await notebook.openContentPath('Other.md');
    await flushPromises();
    expect(notebook.contentView).toBe('content');
    expect(wrapper.find('button[aria-label="Resources"]').attributes('aria-pressed')).toBe('false');
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Resources"]').exists()).toBe(false);
    await wrapper.find('button[aria-label="Done Editing"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Resources"]').exists()).toBe(true);
    await wrapper.find('button[aria-label="Tasks"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Resources"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('disables the resources directory action with an accessible explanation in ZIP notebooks', async () => {
    const state = freshState();
    state.materialized = true;
    state.snapshot = makeSnapshot(1, true);
    state.snapshot.rootDisplayPath = '/notebook/Notes.zip';
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    const openFolder = wrapper.find('button[aria-label="Open Resources Directory"]');
    expect(openFolder.exists()).toBe(true);
    expect(openFolder.attributes('disabled')).toBeDefined();
    expect(openFolder.attributes('title')).toBe(
      'Resources directory is unavailable in ZIP notebooks'
    );
    expect(openFolder.attributes('aria-description')).toBe(
      'Resources directory is unavailable in ZIP notebooks'
    );
    await openFolder.trigger('click');
    await useResourcesStore().openResourcesFolder();
    await flushPromises();
    expect(state.openedFolders).toEqual([]);
    wrapper.unmount();
  });

  it('shows empty resources placeholder with Add action', async () => {
    const state = freshState();
    state.materialized = true;
    state.snapshot = makeSnapshot(1, true);
    state.resources = [];
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('.cp-status-page h2').text()).toBe('No Resources');
    expect(wrapper.find('button[aria-label="Add Resources"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Open Resources Directory"]').exists()).toBe(true);
    wrapper.unmount();
  });
});
