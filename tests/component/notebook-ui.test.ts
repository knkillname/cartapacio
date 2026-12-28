// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SidebarTree from '../../src/renderer/src/components/SidebarTree.vue';
import SidebarNode from '../../src/renderer/src/components/SidebarNode.vue';
import NoNotebookPlaceholder from '../../src/renderer/src/components/NoNotebookPlaceholder.vue';
import EmptyNotebookPlaceholder from '../../src/renderer/src/components/EmptyNotebookPlaceholder.vue';
import RecentNotebooksDialog from '../../src/renderer/src/components/RecentNotebooksDialog.vue';
import MainMenu from '../../src/renderer/src/components/MainMenu.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type { NotebookOpenResult, NotebookSnapshotDto } from '../../src/core/model/app.js';

const snapshot: NotebookSnapshotDto = {
  workspaceId: 'ws' as never,
  rootDisplayPath: '/home/user/Notebook',
  rootName: 'Notebook',
  generation: 1,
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
    activeFeatures: ['toc', 'tables', 'mermaid'],
    activePlugins: ['tasks-explorer', 'journal'],
    capabilityOverrideIds: [],
    pluginOverrideIds: []
  },
  pages: [
    {
      basePath: 'Projects' as never,
      contentPath: 'Projects.md' as never,
      name: 'Projects',
      title: 'Projects',
      pending: false,
      hasContentFile: true,
      subpages: [
        {
          basePath: 'Projects/Plan' as never,
          contentPath: 'Projects/Plan.md' as never,
          name: 'Plan',
          title: 'Plan',
          pending: true,
          hasContentFile: false,
          subpages: []
        }
      ]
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

const openResult: NotebookOpenResult = {
  snapshot,
  opened: { basePath: 'Projects' as never, contentPath: 'Projects.md' as never, draft: false },
  notices: []
};

function installBridge(
  overrides: Record<string, (payload?: unknown, workspaceId?: unknown) => unknown> = {}
) {
  const request = vi.fn(async (channel: string, payload?: unknown, workspaceId?: unknown) => {
    if (overrides[channel]) return overrides[channel](payload, workspaceId);
    if (channel === 'notebook:get-snapshot') return openResult;
    if (channel === 'notebook:list-recent')
      return { entries: [{ root: '/home/user/Notebook', name: 'Notebook' }] };
    if (channel === 'pages:read') {
      return {
        kind: 'content',
        contentPath: 'Projects.md',
        basePath: 'Projects',
        title: 'Projects',
        displayTitle: 'Projects',
        body: '# Projects\n',
        created: '2026-01-01T00:00:00Z',
        updated: '2026-01-01T00:00:00Z',
        baseline: { hash: 'abc', size: 12, mtimeMs: 1, exists: true }
      };
    }
    if (channel === 'pages:create-untitled') {
      return { contentPath: 'unnamed-page-1.md', snapshot };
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

beforeEach(() => {
  setActivePinia(createPinia());
  installBridge();
});

describe('notebook store', () => {
  it('initializes snapshot, opens restored page, expands ancestors, and loads recents', async () => {
    const store = useNotebookStore();
    await store.initialize();
    expect(store.hasNotebook).toBe(true);
    expect(store.hasPages).toBe(true);
    expect(store.snapshot?.rootName).toBe('Notebook');
    expect(store.activeBasePath).toBe('Projects');
    expect(store.activePage?.kind).toBe('content');
    expect(store.activeTitle).toBe('Projects');
    expect(store.recent).toEqual([{ root: '/home/user/Notebook', name: 'Notebook' }]);
    expect(store.activeWorkspaceId).toBe('ws');
  });

  it('navigates pages, toggles branches, handles empty notebook, and opens/recent actions', async () => {
    const request = installBridge({
      'notebook:open-dialog': () => openResult,
      'notebook:open-new-dialog': () => null,
      'notebook:open-path': () => openResult,
      'notebook:refresh': () => snapshot
    });
    const store = useNotebookStore();
    await store.initialize();
    await store.openBasePath(snapshot.pages[0]!.subpages[0]!);
    expect(store.activeBasePath).toBe('Projects/Plan');
    expect(store.expanded.has('Projects')).toBe(true);
    store.toggleBranch('Projects');
    expect(store.isExpanded('Projects')).toBe(false);
    store.toggleBranch('Projects');
    expect(store.isExpanded('Projects')).toBe(true);
    await store.openNotebookDialog('open');
    await store.openPath('/home/user/Notebook');
    expect(request).toHaveBeenCalledWith(
      'notebook:open-path',
      { path: '/home/user/Notebook' },
      undefined
    );
    await store.refresh();
    expect(store.snapshot?.pageCount).toBe(3);

    installBridge({
      'notebook:get-snapshot': () => ({
        snapshot: { ...snapshot, pages: [], pageCount: 0 },
        opened: null,
        notices: []
      })
    });
    const emptyStore = useNotebookStore();
    await emptyStore.initialize();
    expect(emptyStore.hasNotebook).toBe(true);
    expect(emptyStore.hasPages).toBe(false);
    await emptyStore.createUntitled(null);
    expect(emptyStore.snapshot?.pageCount).toBe(3);
  });
});

describe('sidebar and placeholder components', () => {
  it('renders nested pending pages, toggles disclosure without selecting, and emits context', async () => {
    const expanded = new Set<string>(['Projects']);
    const wrapper = mount(SidebarTree, {
      props: { pages: snapshot.pages, activeBasePath: 'Projects', expanded }
    });
    expect(wrapper.findAll('[role="treeitem"]')).toHaveLength(3);
    expect(wrapper.find('[data-base-path="Projects/Plan"]').text()).toContain('Plan');
    expect(wrapper.find('[data-base-path="Projects"]').attributes('aria-current')).toBe('page');
    const disclosure = wrapper.find('.cp-disclosure');
    expect(disclosure.attributes('aria-expanded')).toBe('true');
    expect(disclosure.attributes('aria-label')).toContain('expanded');
    await disclosure.trigger('click');
    expect(wrapper.emitted('toggle')?.[0]).toEqual(['Projects']);
    expect(wrapper.emitted('select')).toBeUndefined();
    await wrapper.find('[data-base-path="Other"]').trigger('click');
    expect(wrapper.emitted('select')?.[0]?.[0]).toMatchObject({ basePath: 'Other' });
    await wrapper.find('[data-base-path="Other"]').trigger('contextmenu');
    expect(wrapper.emitted('context')?.[0]?.[0]).toMatchObject({ basePath: 'Other' });
    await wrapper
      .find('[data-base-path="Other"]')
      .trigger('keydown', { key: 'F10', shiftKey: true });
    expect(wrapper.emitted('context')).toHaveLength(2);
  });

  it('renders leaf rows without disclosure and collapses children', () => {
    const leaf = mount(SidebarNode, {
      props: {
        node: snapshot.pages[1]!,
        activeBasePath: null,
        expanded: new Set<string>(),
        depth: 0
      }
    });
    expect(leaf.find('.cp-disclosure').exists()).toBe(false);
    const collapsed = mount(SidebarTree, {
      props: { pages: snapshot.pages, activeBasePath: null, expanded: new Set<string>() }
    });
    expect(collapsed.find('[data-base-path="Projects/Plan"]').exists()).toBe(false);
  });

  it('shows no-notebook illustration actions and empty-notebook New Page action', async () => {
    const noNotebook = mount(NoNotebookPlaceholder);
    expect(noNotebook.find('img').attributes('src')).toContain('data:image/svg+xml');
    const buttons = noNotebook.findAll('button');
    expect(buttons.map((b) => b.text())).toEqual(['Open Notebook…', 'New Notebook…']);
    await buttons[0]!.trigger('click');
    await buttons[1]!.trigger('click');
    expect(noNotebook.emitted('open')).toHaveLength(1);
    expect(noNotebook.emitted('create')).toHaveLength(1);
    const empty = mount(EmptyNotebookPlaceholder);
    expect(empty.text()).toContain('No pages yet');
    await empty.find('button').trigger('click');
    expect(empty.emitted('create')).toHaveLength(1);
  });

  it('lists recent notebooks newest-first in a modal and handles selection/close', async () => {
    const wrapper = mount(RecentNotebooksDialog, {
      props: {
        open: true,
        entries: [
          { root: '/b', name: 'B' },
          { root: '/a', name: 'A' }
        ]
      },
      attachTo: document.body
    });
    await flushPromises();
    const rows = document.body.querySelectorAll('.cp-recent-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('B');
    expect(rows[0]?.textContent).toContain('/b');
    (rows[1] as HTMLButtonElement).click();
    expect(wrapper.emitted('select')?.[0]).toEqual(['/a']);
    wrapper.unmount();
  });

  it('main menu disables Notebook Settings without notebook and gates journal items on plugin', async () => {
    const wrapper = mount(MainMenu, { props: { hasNotebook: false, journalActive: false } });
    await wrapper.find('button[aria-haspopup="menu"]').trigger('click');
    let labels = wrapper.findAll('[role="menuitem"]').map((item) => item.text());
    expect(labels).toContain('Open Notebook…');
    expect(labels).not.toContain('Today’s Journal');
    const settings = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text() === 'Notebook Settings');
    expect(settings?.attributes('disabled')).toBeDefined();
    const enabled = mount(MainMenu, { props: { hasNotebook: true, journalActive: true } });
    await enabled.find('button[aria-haspopup="menu"]').trigger('click');
    labels = enabled.findAll('[role="menuitem"]').map((item) => item.text());
    expect(labels).toContain('Today’s Journal');
    expect(labels).toContain('Journal for Date…');
    await enabled.findAll('[role="menuitem"]')[0]!.trigger('click');
    expect(enabled.emitted('action')?.[0]).toEqual(['open-notebook']);
  });
});
