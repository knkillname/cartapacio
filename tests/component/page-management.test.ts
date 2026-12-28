// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ContextMenu from '../../src/renderer/src/components/ContextMenu.vue';
import RenamePageDialog from '../../src/renderer/src/components/RenamePageDialog.vue';
import MovePageDialog from '../../src/renderer/src/components/MovePageDialog.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageDto,
  PageMutationResult,
  PageReadResult
} from '../../src/core/model/app.js';

function page(basePath: string, children: PageDto[] = []): PageDto {
  return {
    basePath: basePath as never,
    contentPath: `${basePath}.md` as never,
    name: basePath.split('/').at(-1)!,
    title: basePath.split('/').at(-1)!,
    pending: false,
    hasContentFile: true,
    subpages: children
  };
}

function makeSnapshot(): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-pages' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation: 1,
    pageCount: 4,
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
    pages: [page('Current'), page('Parent', [page('Parent/Child')]), page('Archive')]
  };
}

interface MockState {
  snapshot: NotebookSnapshotDto;
  deleteError: string | null;
  deleted: {
    basePath: string;
    contentBytes: string | null;
    directories: string[];
    files: [];
  } | null;
  trashId: string | null;
  restored: boolean;
}

function installBridge(state: MockState) {
  const openResult: NotebookOpenResult = {
    snapshot: state.snapshot,
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  };
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    if (channel === 'notebook:get-snapshot') return openResult;
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'pages:read') {
      const contentPath = (payload as { contentPath: string }).contentPath;
      return {
        kind: 'content',
        contentPath: contentPath as never,
        basePath: contentPath.replace(/\.md$/u, '') as never,
        title: contentPath.replace(/\.md$/u, ''),
        displayTitle: contentPath.replace(/\.md$/u, ''),
        body: `# ${contentPath}\n`,
        created: '2026-01-01T00:00:00Z',
        updated: '2026-01-01T00:00:00Z',
        baseline: { hash: 'h', size: 4, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'pages:move') {
      const data = payload as { basePath: string; newParentBase: string | null };
      const newBase = data.newParentBase ? `${data.newParentBase}/${data.basePath}` : data.basePath;
      const moved = page(newBase);
      const next = makeSnapshot();
      const walk = (nodes: PageDto[]): PageDto[] => {
        const out: PageDto[] = [];
        for (const node of nodes) {
          if (node.basePath === data.basePath) continue;
          out.push({ ...node, subpages: walk(node.subpages) });
        }
        return out;
      };
      const pages = walk(next.pages);
      if (data.newParentBase) {
        const addTo = (nodes: PageDto[]): boolean => {
          for (const node of nodes) {
            if (node.basePath === data.newParentBase) {
              node.subpages = [...node.subpages, moved];
              return true;
            }
            if (addTo(node.subpages)) return true;
          }
          return false;
        };
        addTo(pages);
      } else {
        pages.push(moved);
      }
      state.snapshot = { ...next, pages };
      return {
        snapshot: state.snapshot,
        change: { oldBase: data.basePath as never, newBase: newBase as never }
      } satisfies PageMutationResult;
    }
    if (channel === 'pages:rename') {
      const data = payload as { basePath: string; newTitle: string };
      const newBase = data.newTitle.toLowerCase().replace(/[^a-z0-9]+/gu, '-');
      state.snapshot = { ...state.snapshot, generation: state.snapshot.generation + 1 };
      return {
        snapshot: state.snapshot,
        change: { oldBase: data.basePath as never, newBase: newBase as never }
      } satisfies PageMutationResult;
    }
    if (channel === 'pages:delete') {
      if (state.deleteError) throw new Error(state.deleteError);
      const data = payload as { basePath: string };
      state.deleted = {
        basePath: data.basePath,
        contentBytes: null,
        directories: [],
        files: []
      };
      state.trashId = 'trash-1';
      state.snapshot = { ...makeSnapshot(), pages: [page('Current')] };
      return {
        snapshot: state.snapshot,
        change: null,
        deleted: state.deleted,
        trashId: 'trash-1'
      };
    }
    if (channel === 'pages:restore-deleted') {
      state.restored = true;
      state.snapshot = makeSnapshot();
      return state.snapshot;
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

function freshState(): MockState {
  return {
    snapshot: makeSnapshot(),
    deleteError: null,
    deleted: null,
    trashId: null,
    restored: false
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
});

describe('page management dialogs and context menu', () => {
  it('renders rename dialog with initial focus and inline error, emitting submit/cancel', async () => {
    const wrapper = mount(RenamePageDialog, {
      props: { open: true, initialTitle: 'Current', error: 'A page with that name already exists' },
      attachTo: document.body
    });
    await flushPromises();
    const input = document.body.querySelector('#rename-page-title') as HTMLInputElement;
    expect(input.value).toBe('Current');
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.body.querySelector('[role="alert"]')?.textContent).toContain('already exists');
    const buttons = Array.from(document.body.querySelectorAll('.cp-modal-footer button')).map((b) =>
      b.textContent?.trim()
    );
    expect(buttons).toEqual(['Cancel', 'Rename']);
    input.value = 'Renamed';
    input.dispatchEvent(new Event('input'));
    (buttons.length
      ? document.body.querySelectorAll('.cp-modal-footer button')[1]!
      : null
    )?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(wrapper.emitted('submit')?.[0]).toEqual(['Renamed']);
    (document.body.querySelectorAll('.cp-modal-footer button')[0] as HTMLButtonElement).click();
    expect(wrapper.emitted('cancel')).toHaveLength(1);
    wrapper.unmount();
  });

  it('move dialog excludes target descendants and emits selected parent', async () => {
    const pages = [page('Parent', [page('Parent/Child')]), page('Archive')];
    const wrapper = mount(MovePageDialog, {
      props: { open: true, pages, targetBasePath: 'Parent', error: 'Collision' },
      attachTo: document.body
    });
    await flushPromises();
    const labels = Array.from(document.body.querySelectorAll('.cp-destination-row')).map((row) =>
      row.textContent?.trim()
    );
    expect(labels.some((label) => label?.includes('Notebook Root'))).toBe(true);
    expect(labels.some((label) => label?.includes('Archive'))).toBe(true);
    expect(labels.some((label) => label?.includes('Parent'))).toBe(false);
    expect(labels.some((label) => label?.includes('Parent/Child'))).toBe(false);
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe('Collision');
    const radios = Array.from(
      document.body.querySelectorAll<HTMLInputElement>('input[type="radio"]')
    );
    const archive = radios.find((radio) => radio.value === 'Archive')!;
    archive.checked = true;
    archive.dispatchEvent(new Event('change', { bubbles: true }));
    (document.body.querySelector('.cp-button--suggested') as HTMLButtonElement).click();
    expect(wrapper.emitted('submit')?.[0]).toEqual(['Archive']);
    wrapper.unmount();
  });

  it('context menu supports arrow navigation, selection, and Escape close', async () => {
    const items = [
      { id: 'rename', label: 'Rename…' },
      { id: 'delete', label: 'Delete', destructive: true }
    ];
    const wrapper = mount(ContextMenu, {
      props: { open: true, x: 40, y: 60, items },
      attachTo: document.body
    });
    await flushPromises();
    const menu = document.body.querySelector('[role="menu"]') as HTMLElement;
    expect(menu).toBeTruthy();
    const buttons = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    expect(document.activeElement).toBe(buttons[0]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await flushPromises();
    expect(document.activeElement).toBe(buttons[1]);
    buttons[1]!.click();
    expect(wrapper.emitted('select')?.[0]).toEqual(['delete']);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(wrapper.emitted('close')).toHaveLength(1);
    wrapper.unmount();
  });
});

describe('notebook store page mutations', () => {
  it('remaps active descendant and history on move, follows the open page, and flushes first', async () => {
    const state = freshState();
    installBridge(state);
    const store = useNotebookStore();
    await store.initialize();
    await store.openContentPath('Parent.md');
    await store.openContentPath('Parent/Child.md');
    expect(store.activeBasePath).toBe('Parent/Child');

    const error = await store.movePage('Parent', 'Archive');
    expect(error).toBeNull();
    expect(store.activeBasePath).toBe('Archive/Parent/Child');
    expect(store.activeContentPath).toBe('Archive/Parent/Child.md');
    expect(store.activePage?.displayTitle).toBe('Archive/Parent/Child');
    await store.goBack();
    expect(store.activeBasePath).toBe('Archive/Parent');

    // Pending edits flush blocks context mutation when save fails.
    const state2 = freshState();
    const request = installBridge(state2);
    setActivePinia(createPinia());
    const store2 = useNotebookStore();
    await store2.initialize();
    await store2.toggleEditMode();
    store2.bodyDraft = 'unsaved';
    (request as unknown as { mockImplementation: (fn: unknown) => void }).mockImplementation(
      async (channel: string) => {
        if (channel === 'pages:save') throw new Error('disk full');
        if (channel === 'pages:rename') return { snapshot: state2.snapshot, change: null };
        if (channel === 'pages:read') {
          return {
            kind: 'content',
            contentPath: 'Current.md',
            basePath: 'Current',
            title: 'Current',
            displayTitle: 'Current',
            body: '# Current\n',
            created: '2026-01-01T00:00:00Z',
            updated: '2026-01-01T00:00:00Z',
            baseline: { hash: 'h', size: 4, mtimeMs: 1, exists: true }
          } as never;
        }
        if (channel === 'links:classify') return {};
        return {};
      }
    );
    expect(await store2.flushPending()).toBe(false);
  });

  it('renames with inline error pass-through, deletes open page, and restores deleted snapshot', async () => {
    const state = freshState();
    installBridge(state);
    const store = useNotebookStore();
    await store.initialize();
    await store.openContentPath('Parent/Child.md');
    const renamed = await store.renamePage('Parent/Child', 'Renamed Child');
    expect(renamed).toBeNull();
    expect(store.activeBasePath).toBe('renamed-child');

    const deleted = await store.deletePage('Archive');
    expect(deleted?.trashId).toBe('trash-1');
    expect(store.activeBasePath).toBe('renamed-child');

    await store.openContentPath('Current.md');
    const removed = await store.deletePage('Current');
    expect(removed).not.toBeNull();
    expect(store.activePage).toBeNull();
    expect(store.activeBasePath).toBeNull();
    await store.restoreDeleted(removed!.deleted, removed!.trashId);
    expect(state.restored).toBe(true);
    expect(store.snapshot?.pages.some((p) => p.basePath === 'Current')).toBe(true);

    state.deleteError = 'Trash unavailable';
    const failed = await store.deletePage('Archive');
    expect(failed).toBeNull();
  });
});
