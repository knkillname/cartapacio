// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type {
  DeletedPageDto,
  NotebookOpenResult,
  NotebookSnapshotDto,
  OpenPageTarget,
  PageDto,
  PageMutationResult,
  PagePropertiesDto,
  PageReadResult,
  SavePageResult
} from '../../src/core/model/app.js';

function page(
  basePath: string,
  title = basePath.split('/').at(-1)!,
  options: { pending?: boolean; subpages?: PageDto[] } = {}
): PageDto {
  const pending = options.pending ?? false;
  return {
    basePath: basePath as never,
    contentPath: `${basePath}.md` as never,
    name: basePath.split('/').at(-1)!,
    title,
    pending,
    hasContentFile: !pending,
    subpages: options.subpages ?? []
  };
}

function countPages(pages: PageDto[]): number {
  return pages.reduce((total, item) => total + 1 + countPages(item.subpages), 0);
}

function makeSnapshot(pages: PageDto[], generation = 1): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-management' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation,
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
      activeFeatures: ['toc', 'tables'],
      activePlugins: ['tasks-explorer', 'journal'],
      capabilityOverrideIds: [],
      pluginOverrideIds: []
    },
    pages
  };
}

interface PageContent {
  title: string;
  displayTitle?: string;
  body: string;
}

interface BridgeState {
  snapshot: NotebookSnapshotDto;
  opened: OpenPageTarget | null;
  calls: { channel: string; payload: unknown }[];
  pageContents: Record<string, PageContent>;
  handlers: Record<string, (payload: unknown) => unknown>;
  failures: Record<string, unknown>;
}

function freshState(snapshot: NotebookSnapshotDto, opened: OpenPageTarget | null): BridgeState {
  return {
    snapshot,
    opened,
    calls: [],
    pageContents: {},
    handlers: {},
    failures: {}
  };
}

function installBridge(state: BridgeState) {
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    state.calls.push({ channel, payload });
    if (Object.prototype.hasOwnProperty.call(state.failures, channel)) {
      throw state.failures[channel];
    }
    const handler = state.handlers[channel];
    if (handler) return handler(payload);
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') return { open: true };
    if (channel === 'app:set-toc-open') return { open: true };
    if (channel === 'notebook:get-snapshot') {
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
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'resources:list') return [];
    if (channel === 'journal:calendar') return { days: [] };
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string; draftTitle?: string };
      const basePath = data.contentPath.replace(/\.md$/u, '');
      const content = state.pageContents[data.contentPath];
      const fallbackTitle = basePath.split('/').at(-1) ?? basePath;
      const title = content ? content.title : fallbackTitle;
      const displayTitle = content?.displayTitle ?? (title || fallbackTitle);
      const body = content?.body ?? `# ${displayTitle}\n`;
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: basePath as never,
        title,
        displayTitle,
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
        displayTitle: data.title || 'Unnamed Page 1',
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
      return {
        basePath: basePath as never,
        contentPath: `${basePath}.md` as never,
        displayTitle: basePath.split('/').at(-1) ?? basePath,
        tags: [],
        tagsEditable: true,
        created: null,
        updated: null,
        pending: true,
        pageInformation: {
          backlinks: [],
          seeAlso: [],
          related: [],
          facts: {
            title: basePath.split('/').at(-1) ?? basePath,
            path: `${basePath}.md`,
            tags: [],
            tagsSupported: true,
            created: null,
            updated: null,
            headingCount: 0,
            wordCount: 0
          }
        }
      } satisfies PagePropertiesDto;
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

const wrappers: ReturnType<typeof mount>[] = [];

async function mountApp() {
  const wrapper = mount(App, { attachTo: document.body });
  wrappers.push(wrapper);
  await flushPromises();
  await flushPromises();
  return wrapper;
}

function findPageNode(nodes: PageDto[], basePath: string): PageDto | null {
  for (const node of nodes) {
    if (node.basePath === basePath) return node;
    const found = findPageNode(node.subpages, basePath);
    if (found) return found;
  }
  return null;
}

function remapNode(node: PageDto, oldBase: string, newBase: string): PageDto {
  const mappedBase =
    node.basePath === oldBase
      ? newBase
      : node.basePath.startsWith(`${oldBase}/`)
        ? `${newBase}${node.basePath.slice(oldBase.length)}`
        : node.basePath;
  return {
    ...node,
    basePath: mappedBase as never,
    contentPath: `${mappedBase}.md` as never,
    name: mappedBase.split('/').at(-1)!,
    subpages: node.subpages.map((child) => remapNode(child, oldBase, newBase))
  };
}

function mapPages(nodes: PageDto[], transform: (node: PageDto) => PageDto | null): PageDto[] {
  const result: PageDto[] = [];
  for (const node of nodes) {
    const mapped = transform({ ...node, subpages: mapPages(node.subpages, transform) });
    if (mapped) result.push(mapped);
  }
  return result;
}

async function openContextAction(
  wrapper: ReturnType<typeof mount>,
  basePath: string,
  label: string
): Promise<void> {
  await wrapper.find(`[data-base-path="${basePath}"]`).trigger('contextmenu');
  await flushPromises();
  const button = Array.from(
    document.body.querySelectorAll('[role="menu"][aria-label="Page actions"] [role="menuitem"]')
  ).find((item) => item.textContent?.trim() === label) as HTMLButtonElement | undefined;
  expect(button, label).toBeTruthy();
  button!.click();
  await flushPromises();
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount();
});

describe('note management scenarios', () => {
  it('supports New Subpage, Rename, Move, Properties, and Delete from an implicit directory page context menu', async () => {
    const child = page('Pending/Child', 'Child');
    const pending = page('Pending', 'Pending', { pending: true, subpages: [child] });
    const state = freshState(makeSnapshot([page('Current'), pending, page('Other')]), {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    state.handlers['pages:rename'] = (payload) => {
      const data = payload as { basePath: string; newTitle: string };
      const newBase = data.newTitle.toLowerCase().replace(/[^a-z0-9]+/gu, '-');
      state.snapshot = makeSnapshot(
        mapPages(state.snapshot.pages, (node) =>
          node.basePath === 'Pending' ? remapNode(node, 'Pending', newBase) : node
        ),
        state.snapshot.generation + 1
      );
      return {
        snapshot: state.snapshot,
        change: { oldBase: data.basePath as never, newBase: newBase as never }
      } satisfies PageMutationResult;
    };
    state.handlers['pages:move'] = (payload) => {
      const data = payload as { basePath: string; newParentBase: string | null };
      const source = findPageNode(state.snapshot.pages, data.basePath)!;
      const newBase = data.newParentBase ? `${data.newParentBase}/projects` : 'projects';
      const moved = remapNode(source, data.basePath, newBase);
      state.snapshot = makeSnapshot(
        mapPages(state.snapshot.pages, (node) => {
          if (node.basePath === data.basePath) return null;
          if (node.basePath === data.newParentBase) {
            return { ...node, subpages: [...node.subpages, moved] };
          }
          return node;
        }),
        state.snapshot.generation + 1
      );
      return {
        snapshot: state.snapshot,
        change: { oldBase: data.basePath as never, newBase: newBase as never }
      } satisfies PageMutationResult;
    };
    state.handlers['pages:delete'] = (payload) => {
      const data = payload as { basePath: string };
      const target = findPageNode(state.snapshot.pages, data.basePath)!;
      const deleted: DeletedPageDto = {
        basePath: target.basePath,
        contentBytes: null,
        directories: [target.basePath],
        files: []
      };
      state.snapshot = makeSnapshot(
        mapPages(state.snapshot.pages, (node) => {
          if (node.basePath === data.basePath) return null;
          if (node.subpages.some((childNode) => childNode.basePath === data.basePath)) {
            return {
              ...node,
              subpages: node.subpages.filter((childNode) => childNode.basePath !== data.basePath)
            };
          }
          return node;
        }),
        state.snapshot.generation + 1
      );
      return { snapshot: state.snapshot, deleted, trashId: 'trash-pending' };
    };
    installBridge(state);
    const wrapper = await mountApp();

    await wrapper.find('[data-base-path="Pending"]').trigger('contextmenu');
    await flushPromises();
    const labels = Array.from(
      document.body.querySelectorAll('[role="menu"][aria-label="Page actions"] [role="menuitem"]')
    ).map((item) => item.textContent?.trim());
    expect(labels).toEqual(['New Subpage', 'Rename…', 'Move…', 'Properties', 'Delete']);
    expect(labels).not.toContain('New Subpage…');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPromises();

    await openContextAction(wrapper, 'Pending', 'Rename…');
    const input = document.body.querySelector('#rename-page-title') as HTMLInputElement;
    expect(input.value).toBe('Pending');
    input.value = 'Projects';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    (
      document.body.querySelector('.cp-modal-footer .cp-button--suggested') as HTMLButtonElement
    ).click();
    await flushPromises();
    expect(state.calls.find((call) => call.channel === 'pages:rename')?.payload).toEqual({
      basePath: 'Pending',
      newTitle: 'Projects'
    });
    expect(wrapper.find('[data-base-path="projects"]').exists()).toBe(true);

    await openContextAction(wrapper, 'projects', 'Move…');
    const radios = Array.from(
      document.body.querySelectorAll<HTMLInputElement>('.cp-destination-row input[type="radio"]')
    );
    const otherRadio = radios.find((radio) => radio.value === 'Other')!;
    expect(otherRadio).toBeTruthy();
    expect(radios.some((radio) => radio.value === 'projects')).toBe(false);
    expect(radios.some((radio) => radio.value === 'projects/Child')).toBe(false);
    otherRadio.checked = true;
    otherRadio.dispatchEvent(new Event('change', { bubbles: true }));
    (
      document.body.querySelector('.cp-modal-footer .cp-button--suggested') as HTMLButtonElement
    ).click();
    await flushPromises();
    expect(state.calls.find((call) => call.channel === 'pages:move')?.payload).toEqual({
      basePath: 'projects',
      newParentBase: 'Other'
    });
    useNotebookStore().toggleBranch('Other');
    useNotebookStore().toggleBranch('Other/projects');
    await flushPromises();
    expect(wrapper.find('[data-base-path="Other/projects"]').exists()).toBe(true);
    expect(wrapper.find('[data-base-path="Other/projects/Child"]').exists()).toBe(true);

    await openContextAction(wrapper, 'Other/projects', 'Properties');
    expect(state.calls.find((call) => call.channel === 'pages:properties')?.payload).toEqual({
      basePath: 'Other/projects'
    });
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Properties"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();

    await openContextAction(wrapper, 'Other/projects', 'Delete');
    expect(state.calls.find((call) => call.channel === 'pages:delete')?.payload).toEqual({
      basePath: 'Other/projects'
    });
    expect(wrapper.find('[data-base-path="Other/projects"]').exists()).toBe(false);
    expect(wrapper.find('[data-base-path="Other/projects/Child"]').exists()).toBe(false);
    const toast = document.body.querySelector('.cp-toast') as HTMLElement;
    expect(toast.textContent).toContain('Page deleted');
    expect(toast.textContent).toContain('Undo');
    void input;
  });

  it('creates and opens a subpage inside the targeted page folder from the context menu', async () => {
    const state = freshState(makeSnapshot([page('Current'), page('Parent')]), {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    state.handlers['pages:create-untitled'] = () => {
      const parent = findPageNode(state.snapshot.pages, 'Parent')!;
      const newPage = page('Parent/unnamed-page-1', 'Unnamed Page 1', { pending: true });
      parent.subpages = [newPage];
      state.snapshot = makeSnapshot(state.snapshot.pages, state.snapshot.generation + 1);
      state.pageContents['Parent/unnamed-page-1.md'] = {
        title: '',
        displayTitle: 'Unnamed Page 1',
        body: '# Unnamed Page 1\n'
      };
      state.pageContents['Parent/unnamed-page-1.md'] = {
        title: '',
        displayTitle: 'Unnamed Page 1',
        body: '# Unnamed Page 1\n'
      };
      return { contentPath: 'Parent/unnamed-page-1.md', snapshot: state.snapshot };
    };
    state.handlers['pages:read'] = (payload) => {
      const data = payload as { contentPath: string };
      state.pageContents[data.contentPath] = {
        title: '',
        displayTitle: 'Unnamed Page 1',
        body: '# Unnamed Page 1\n'
      };
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: 'Parent/unnamed-page-1' as never,
        title: '',
        displayTitle: 'Unnamed Page 1',
        body: '# Unnamed Page 1\n',
        created: '2026-12-26T00:00:00+00:00',
        updated: '2026-12-26T00:00:00+00:00',
        baseline: { hash: 'h', size: 15, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    };
    installBridge(state);
    const wrapper = await mountApp();
    await openContextAction(wrapper, 'Parent', 'New Subpage');
    const createCall = state.calls.find((call) => call.channel === 'pages:create-untitled');
    expect(createCall?.payload).toEqual({ parentBase: 'Parent' });
    const notebook = useNotebookStore();
    expect(notebook.activeBasePath).toBe('Parent/unnamed-page-1');
    expect(notebook.activeContentPath).toBe('Parent/unnamed-page-1.md');
    expect(notebook.openInEdit).toBe(true);
    const row = wrapper.find('[data-base-path="Parent/unnamed-page-1"]');
    expect(row.exists()).toBe(true);
    expect(row.attributes('aria-current')).toBe('page');
  });

  it('saves pending edits like Done before a page context action dialog opens', async () => {
    const state = freshState(makeSnapshot([page('Current'), page('Other')]), {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    state.pageContents['Current.md'] = { title: 'Current', body: '# Current\n' };
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    await notebook.toggleEditMode();
    notebook.bodyDraft = '# Current\n\nUnsaved context edit\n';
    await nextTick();
    expect(notebook.dirty).toBe(true);
    await openContextAction(wrapper, 'Other', 'Properties');
    const channels = state.calls.map((call) => call.channel);
    const saveIndex = channels.indexOf('pages:save');
    const propertiesIndex = channels.indexOf('pages:properties');
    expect(saveIndex).toBeGreaterThanOrEqual(0);
    expect(propertiesIndex).toBeGreaterThan(saveIndex);
    expect(state.calls[saveIndex]?.payload).toMatchObject({
      contentPath: 'Current.md',
      body: '# Current\n\nUnsaved context edit\n'
    });
    expect(notebook.dirty).toBe(false);
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(notebook.openInEdit).toBe(true);
    const dialogs = Array.from(document.body.querySelectorAll('[role="dialog"]'));
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]?.getAttribute('aria-label')).toBe('Properties');
    expect(document.body.textContent).not.toContain('Discard');
    expect(document.body.textContent).not.toContain('Unsaved Changes');
  });

  it('keeps the open descendant followed after its parent page is renamed', async () => {
    const state = freshState(
      makeSnapshot([
        page('Parent', 'Parent', { subpages: [page('Parent/Child', 'Child')] }),
        page('Current')
      ]),
      {
        basePath: 'Parent/Child' as never,
        contentPath: 'Parent/Child.md' as never,
        draft: false
      }
    );
    state.pageContents['Parent/Child.md'] = { title: 'Child', body: '# Child\n\nOriginal body\n' };
    state.pageContents['renamed/Child.md'] = { title: 'Child', body: '# Child\n\nOriginal body\n' };
    state.handlers['pages:rename'] = (payload) => {
      const data = payload as { basePath: string; newTitle: string };
      const source = findPageNode(state.snapshot.pages, data.basePath)!;
      const renamed = remapNode(source, data.basePath, 'renamed');
      state.snapshot = makeSnapshot(
        mapPages(state.snapshot.pages, (node) =>
          node.basePath === data.basePath ? renamed : node
        ),
        state.snapshot.generation + 1
      );
      return {
        snapshot: state.snapshot,
        change: { oldBase: data.basePath as never, newBase: 'renamed' as never }
      } satisfies PageMutationResult;
    };
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    expect(notebook.activeContentPath).toBe('Parent/Child.md');
    expect(await notebook.renamePage('Parent', 'Renamed')).toBeNull();
    await flushPromises();
    expect(notebook.activeBasePath).toBe('renamed/Child');
    expect(notebook.activeContentPath).toBe('renamed/Child.md');
    expect(notebook.activePage?.body).toBe('# Child\n\nOriginal body\n');
    expect(
      state.calls.some(
        (call) =>
          call.channel === 'pages:read' &&
          (call.payload as { contentPath?: string })?.contentPath === 'renamed/Child.md'
      )
    ).toBe(true);
    const row = wrapper.find('[data-base-path="renamed/Child"]');
    expect(row.exists()).toBe(true);
    expect(row.attributes('aria-current')).toBe('page');
  });

  it('deletes a page with undo, closes an open descendant, and restores the subtree on Undo', async () => {
    const originalSnapshot = makeSnapshot([
      page('Current'),
      page('Parent', 'Parent', { subpages: [page('Parent/Child', 'Child')] })
    ]);
    const state = freshState(originalSnapshot, {
      basePath: 'Parent/Child' as never,
      contentPath: 'Parent/Child.md' as never,
      draft: false
    });
    state.pageContents['Parent/Child.md'] = { title: 'Child', body: '# Child\n\nOpen body\n' };
    const deleted: DeletedPageDto = {
      basePath: 'Parent' as never,
      contentBytes: null,
      directories: ['Parent' as never],
      files: []
    };
    state.handlers['pages:delete'] = () => {
      state.snapshot = makeSnapshot([page('Current')], state.snapshot.generation + 1);
      return { snapshot: state.snapshot, deleted, trashId: 'trash-parent' };
    };
    state.handlers['pages:restore-deleted'] = () => {
      state.snapshot = originalSnapshot;
      return state.snapshot;
    };
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    const app = useAppStore();
    expect(notebook.activeBasePath).toBe('Parent/Child');
    await openContextAction(wrapper, 'Parent', 'Delete');
    expect(state.calls.find((call) => call.channel === 'pages:delete')?.payload).toEqual({
      basePath: 'Parent'
    });
    expect(notebook.activeBasePath).toBeNull();
    expect(notebook.activeContentPath).toBeNull();
    expect(notebook.activePage).toBeNull();
    expect(wrapper.find('[data-base-path="Parent"]').exists()).toBe(false);
    expect(wrapper.find('[data-base-path="Parent/Child"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('Select a Page');
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    const toast = document.body.querySelector('.cp-toast') as HTMLElement;
    expect(toast.textContent).toContain('Page deleted');
    const undo = Array.from(toast.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Undo'
    ) as HTMLButtonElement;
    expect(undo).toBeTruthy();
    undo.click();
    await flushPromises();
    expect(state.calls.find((call) => call.channel === 'pages:restore-deleted')?.payload).toEqual({
      snapshot: deleted,
      trashId: 'trash-parent'
    });
    expect(wrapper.find('[data-base-path="Parent"]').exists()).toBe(true);
    expect(wrapper.find('[data-base-path="Parent/Child"]').exists()).toBe(true);
    expect(app.toasts).toHaveLength(0);
  });

  it('keeps a deleted page deleted when the toast is dismissed without Undo', async () => {
    const originalSnapshot = makeSnapshot([page('Current'), page('Other')]);
    const state = freshState(originalSnapshot, {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    const deleted: DeletedPageDto = {
      basePath: 'Other' as never,
      contentBytes: null,
      directories: [],
      files: []
    };
    state.handlers['pages:delete'] = () => {
      state.snapshot = makeSnapshot([page('Current')], state.snapshot.generation + 1);
      return { snapshot: state.snapshot, deleted, trashId: 'trash-other' };
    };
    state.handlers['pages:restore-deleted'] = () => originalSnapshot;
    installBridge(state);
    const wrapper = await mountApp();
    await openContextAction(wrapper, 'Other', 'Delete');
    expect(document.body.querySelector('.cp-toast')?.textContent).toContain('Undo');
    const dismiss = document.body.querySelector(
      '.cp-toast button[aria-label="Dismiss notification"]'
    ) as HTMLButtonElement;
    expect(dismiss).toBeTruthy();
    dismiss.click();
    await flushPromises();
    expect(document.body.querySelector('.cp-toast')).toBeNull();
    expect(wrapper.find('[data-base-path="Other"]').exists()).toBe(false);
    expect(state.calls.some((call) => call.channel === 'pages:restore-deleted')).toBe(false);
    const notebook = useNotebookStore();
    expect(notebook.activeContentPath).toBe('Current.md');
  });

  it('reports page-oriented toast feedback when restoring a deleted page fails', async () => {
    const originalSnapshot = makeSnapshot([page('Current'), page('Other')]);
    const state = freshState(originalSnapshot, {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    state.pageContents['Current.md'] = {
      title: 'Current',
      body: '# Current\n\nKeep this editor content\n'
    };
    const deleted: DeletedPageDto = {
      basePath: 'Other' as never,
      contentBytes: null,
      directories: [],
      files: []
    };
    state.handlers['pages:delete'] = () => {
      state.snapshot = makeSnapshot([page('Current')], state.snapshot.generation + 1);
      return { snapshot: state.snapshot, deleted, trashId: 'trash-other' };
    };
    state.handlers['pages:restore-deleted'] = () => {
      throw new Error('Could not restore page');
    };
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    const app = useAppStore();
    await notebook.toggleEditMode();
    await flushPromises();
    await nextTick();
    expect(wrapper.find('.cm-content').text()).toContain('Keep this editor content');
    await openContextAction(wrapper, 'Other', 'Delete');
    const undo = Array.from(document.body.querySelectorAll('.cp-toast button')).find(
      (button) => button.textContent?.trim() === 'Undo'
    ) as HTMLButtonElement;
    undo.click();
    await flushPromises();
    expect(app.toasts.at(-1)).toMatchObject({
      message: 'Could not restore page',
      kind: 'error'
    });
    expect(app.toasts.at(-1)?.message).not.toMatch(/note/iu);
    expect(wrapper.find('[data-base-path="Other"]').exists()).toBe(false);
    expect(wrapper.find('.cm-content').text()).toContain('Keep this editor content');
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(notebook.openInEdit).toBe(true);
  });

  it('creates the next unnamed page with Ctrl+N and labels New Page without an ellipsis', async () => {
    const state = freshState(makeSnapshot([page('Current')]), {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    state.handlers['pages:create-untitled'] = () => {
      state.snapshot = makeSnapshot(
        [...state.snapshot.pages, page('unnamed-page-1', 'Unnamed Page 1', { pending: true })],
        state.snapshot.generation + 1
      );
      state.pageContents['unnamed-page-1.md'] = {
        title: '',
        displayTitle: 'Unnamed Page 1',
        body: '# Unnamed Page 1\n'
      };
      return { contentPath: 'unnamed-page-1.md', snapshot: state.snapshot };
    };
    state.handlers['pages:read'] = (payload) => {
      const data = payload as { contentPath: string };
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: 'unnamed-page-1' as never,
        title: '',
        displayTitle: 'Unnamed Page 1',
        body: '# Unnamed Page 1\n',
        created: '2026-12-26T00:00:00+00:00',
        updated: '2026-12-26T00:00:00+00:00',
        baseline: { hash: 'h', size: 15, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    };
    installBridge(state);
    const wrapper = await mountApp();
    const newPage = wrapper.find('button[aria-label="New Page"]');
    expect(newPage.attributes('title')).toBe('New Page');
    expect(newPage.attributes('title')).not.toMatch(/…/u);
    expect(newPage.text().trim()).toBe('New Page');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', ctrlKey: true }));
    await flushPromises();
    await flushPromises();
    expect(state.calls.find((call) => call.channel === 'pages:create-untitled')?.payload).toEqual({
      parentBase: null
    });
    const notebook = useNotebookStore();
    expect(notebook.activeContentPath).toBe('unnamed-page-1.md');
    expect(notebook.activeBasePath).toBe('unnamed-page-1');
    expect(notebook.openInEdit).toBe(true);
    const titleInput = wrapper.find('.cp-editor-title');
    expect(titleInput.attributes('placeholder')).toBe('Unnamed Page 1');
  });

  it('creates and focuses a root page from the New Page header action', async () => {
    const state = freshState(makeSnapshot([page('Current')]), null);
    state.handlers['pages:create-untitled'] = () => {
      state.snapshot = makeSnapshot(
        [...state.snapshot.pages, page('unnamed-page-1', 'Unnamed Page 1', { pending: true })],
        state.snapshot.generation + 1
      );
      return { contentPath: 'unnamed-page-1.md', snapshot: state.snapshot };
    };
    state.handlers['pages:read'] = (payload) => {
      const data = payload as { contentPath: string };
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: 'unnamed-page-1' as never,
        title: '',
        displayTitle: 'Unnamed Page 1',
        body: '# Unnamed Page 1\n',
        created: '2026-12-26T00:00:00+00:00',
        updated: '2026-12-26T00:00:00+00:00',
        baseline: { hash: 'h', size: 15, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    };
    installBridge(state);
    const wrapper = await mountApp();
    await wrapper.find('button[aria-label="New Page"]').trigger('click');
    await flushPromises();
    await flushPromises();
    await nextTick();
    expect(state.calls.find((call) => call.channel === 'pages:create-untitled')?.payload).toEqual({
      parentBase: null
    });
    const notebook = useNotebookStore();
    expect(notebook.activeBasePath).toBe('unnamed-page-1');
    expect(notebook.activeContentPath).toBe('unnamed-page-1.md');
    expect(notebook.openInEdit).toBe(true);
    const titleInput = wrapper.find('.cp-editor-title');
    expect(titleInput.exists()).toBe(true);
    expect(titleInput.attributes('placeholder')).toBe('Unnamed Page 1');
    expect(document.activeElement).toBe(titleInput.element);
    await titleInput.setValue('My Page');
    expect(notebook.titleDraft).toBe('My Page');
  });

  it('creates a sibling page in the current section when New Page is used with a nested page open', async () => {
    const plan = page('Projects/Plan', 'Plan');
    const projects = page('Projects', 'Projects', { subpages: [plan] });
    const state = freshState(makeSnapshot([page('Current'), projects]), {
      basePath: 'Projects/Plan' as never,
      contentPath: 'Projects/Plan.md' as never,
      draft: false
    });
    state.handlers['pages:create-untitled'] = (payload) => {
      expect(payload).toEqual({ parentBase: 'Projects' });
      const sibling = page('Projects/unnamed-page-1', 'Unnamed Page 1', { pending: true });
      projects.subpages = [plan, sibling];
      state.snapshot = makeSnapshot(
        [page('Current'), page('Projects', 'Projects', { subpages: [plan, sibling] })],
        state.snapshot.generation + 1
      );
      return { contentPath: 'Projects/unnamed-page-1.md', snapshot: state.snapshot };
    };
    installBridge(state);
    const wrapper = await mountApp();
    await wrapper.find('button[aria-label="New Page"]').trigger('click');
    await flushPromises();
    await flushPromises();
    await nextTick();
    expect(state.calls.find((call) => call.channel === 'pages:create-untitled')?.payload).toEqual({
      parentBase: 'Projects'
    });
    const notebook = useNotebookStore();
    expect(notebook.activeBasePath).toBe('Projects/unnamed-page-1');
    expect(notebook.activeContentPath).toBe('Projects/unnamed-page-1.md');
    expect(notebook.openInEdit).toBe(true);
    expect(wrapper.find('[data-base-path="Projects/unnamed-page-1"]').exists()).toBe(true);
  });

  it('shows the Page Menu with Move, Properties, and Delete for content and opened implicit pages', async () => {
    const pending = page('Pending', 'Pending Ideas', { pending: true });
    const state = freshState(makeSnapshot([page('Current'), pending]), {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    installBridge(state);
    const wrapper = await mountApp();
    const menuButton = wrapper.find('button[aria-label="Page Menu"]');
    expect(menuButton.exists()).toBe(true);
    expect(menuButton.attributes('title')).toBe('Page Menu');
    await menuButton.trigger('click');
    let labels = wrapper.findAll('[role="menuitem"]').map((item) => item.text().trim());
    expect(labels).toEqual(['Move…', 'Properties', 'Delete']);
    await menuButton.trigger('click');

    const notebook = useNotebookStore();
    await notebook.openBasePath(pending);
    await flushPromises();
    expect(notebook.activeBasePath).toBe('Pending');
    await notebook.toggleEditMode();
    await flushPromises();
    const pendingMenu = wrapper.find('button[aria-label="Page Menu"]');
    expect(pendingMenu.exists()).toBe(true);
    await pendingMenu.trigger('click');
    labels = wrapper.findAll('[role="menuitem"]').map((item) => item.text().trim());
    expect(labels).toEqual(['Move…', 'Properties', 'Delete']);
  });
});
