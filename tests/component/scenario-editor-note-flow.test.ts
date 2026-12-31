// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageDto,
  PageMutationResult,
  PageReadResult,
  SavePageResult
} from '../../src/core/model/app.js';

function page(
  basePath: string,
  options: { pending?: boolean; subpages?: PageDto[]; title?: string } = {}
): PageDto {
  const name = basePath.split('/').at(-1)!;
  return {
    basePath: basePath as never,
    contentPath: `${basePath}.md` as never,
    name,
    title: options.title ?? name,
    pending: options.pending ?? false,
    hasContentFile: !(options.pending ?? false),
    subpages: options.subpages ?? []
  };
}

interface StoredFile {
  title: string;
  body: string;
  hash: string;
}

interface HarnessState {
  snapshot: NotebookSnapshotDto;
  files: Record<string, StoredFile>;
  opened: NotebookOpenResult['opened'];
  saveMode: 'ok' | 'error' | 'conflict-missing';
  saves: { contentPath: string; title: string; body: string; force?: boolean }[];
  renames: { basePath: string; newTitle: string }[];
  creates: { parentBase: string | null }[];
  captures: unknown[];
  calls: { channel: string; payload: unknown }[];
  closeHandler: (() => void) | null;
  resolveClose: ReturnType<typeof vi.fn>;
  createdSnapshot?: NotebookSnapshotDto;
}

function makeSnapshot(
  pages: PageDto[] = [page('Alpha'), page('Beta')],
  generation = 1
): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-note-flow' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation,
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
      activeFeatures: ['tables', 'toc'],
      activePlugins: ['tasks-explorer', 'journal'],
      capabilityOverrideIds: [],
      pluginOverrideIds: []
    },
    pages
  };
}

function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, '-')
      .replace(/^-|-$/gu, '') || 'note'
  );
}

function installBridge(state: HarnessState) {
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    if (payload !== undefined) structuredClone(payload);
    state.calls.push({ channel, payload });
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') return { open: false };
    if (channel === 'notebook:get-snapshot') {
      return {
        snapshot: state.snapshot,
        opened: state.opened,
        notices: []
      } satisfies NotebookOpenResult;
    }
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'recovery:capture') {
      state.captures.push(payload);
      return { ok: true };
    }
    if (channel === 'recovery:discard') return { ok: true };
    if (channel === 'links:classify') return {};
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string; draftTitle?: string };
      const stored = state.files[data.contentPath];
      if (stored) {
        return {
          kind: 'content',
          contentPath: data.contentPath as never,
          basePath: data.contentPath.replace(/\.md$/u, '') as never,
          title: stored.title,
          displayTitle:
            stored.title.trim() !== ''
              ? stored.title
              : data.contentPath.replace(/\.md$/u, '').startsWith('unnamed-page-')
                ? `Unnamed Page ${data.contentPath.match(/unnamed-page-(\d+)/u)?.[1] ?? '1'}`
                : data.contentPath.replace(/\.md$/u, ''),
          body: stored.body,
          created: '2026-01-01T00:00:00Z',
          updated: '2026-01-01T00:00:00Z',
          baseline: { hash: stored.hash, size: stored.body.length, mtimeMs: 1, exists: true }
        } satisfies PageReadResult;
      }
      const basePath = data.contentPath.replace(/\.md$/u, '');
      const node = findPageNode(state.snapshot.pages, basePath);
      const pending = node?.pending === true;
      const displayTitle =
        data.draftTitle?.trim() || node?.title || basePath.split('/').at(-1) || basePath;
      return {
        kind: 'draft',
        contentPath: data.contentPath as never,
        basePath: basePath as never,
        title: data.draftTitle?.trim() || '',
        displayTitle,
        body: '',
        pending,
        draftKind: pending ? 'pending' : 'missing-link',
        baseline: null
      } satisfies PageReadResult;
    }
    if (channel === 'pages:save') {
      const data = payload as {
        contentPath: string;
        title: string;
        body: string;
        force?: boolean;
      };
      state.saves.push({
        contentPath: data.contentPath,
        title: data.title,
        body: data.body,
        ...(data.force !== undefined ? { force: data.force } : {})
      });
      if (state.saveMode === 'error') throw new Error('disk full');
      if (state.saveMode === 'conflict-missing') {
        return { status: 'conflict', conflict: 'missing' } satisfies SavePageResult;
      }
      const hash = `hash-${state.saves.length}`;
      state.files[data.contentPath] = { title: data.title, body: data.body, hash };
      const basePath = data.contentPath.replace(/\.md$/u, '');
      return {
        status: 'saved',
        contentPath: data.contentPath as never,
        basePath: basePath as never,
        title: data.title,
        displayTitle:
          data.title.trim() !== ''
            ? data.title
            : basePath.startsWith('unnamed-page-')
              ? `Unnamed Page ${basePath.slice('unnamed-page-'.length)}`
              : basePath,
        body: data.body,
        baseline: { hash, size: data.body.length, mtimeMs: 2, exists: true },
        created: false,
        createdTimestamp: '2026-01-01T00:00:00Z',
        updatedTimestamp: '2026-01-02T00:00:00Z'
      } satisfies SavePageResult;
    }
    if (channel === 'pages:rename') {
      const data = payload as { basePath: string; newTitle: string };
      state.renames.push(data);
      const oldContent = `${data.basePath}.md`;
      const oldStored = state.files[oldContent] ?? { title: data.newTitle, body: '', hash: 'h' };
      const newBase =
        data.newTitle.trim() === ''
          ? `unnamed-page-${state.renames.length}`
          : slugify(data.newTitle);
      const newContent = `${newBase}.md`;
      delete state.files[oldContent];
      state.files[newContent] = { ...oldStored, title: data.newTitle };
      const nextPages = state.snapshot.pages.map((node) =>
        node.basePath === data.basePath
          ? {
              ...node,
              basePath: newBase as never,
              contentPath: newContent as never,
              name: newBase,
              title:
                data.newTitle.trim() === ''
                  ? `Unnamed Page ${newBase.slice('unnamed-page-'.length)}`
                  : data.newTitle
            }
          : node
      );
      state.snapshot = makeSnapshot(nextPages, state.snapshot.generation + 1);
      return {
        snapshot: state.snapshot,
        change: { oldBase: data.basePath as never, newBase: newBase as never }
      } satisfies PageMutationResult;
    }
    if (channel === 'pages:create-untitled') {
      const data = payload as { parentBase: string | null };
      state.creates.push(data);
      const contentPath = 'unnamed-page-1.md';
      state.files[contentPath] = { title: '', body: '# Unnamed Page 1\n', hash: 'h-new' };
      state.snapshot = makeSnapshot(
        [...state.snapshot.pages, page('unnamed-page-1', { title: 'Unnamed Page 1' })],
        state.snapshot.generation + 1
      );
      return { contentPath, snapshot: state.snapshot };
    }
    return {};
  });
  window.cartapacio = {
    platform: 'linux',
    appReady: vi.fn(),
    request: request as never,
    cancel: vi.fn(async () => true),
    onEvent: vi.fn(() => () => undefined),
    resolveClose: state.resolveClose as never,
    onBeforeClose: vi.fn((handler: () => void) => {
      state.closeHandler = handler;
      return () => undefined;
    }),
    onOpenPath: vi.fn(() => () => undefined),
    onOpenPathError: vi.fn(() => () => undefined)
  };
  return request;
}

function findPageNode(pages: PageDto[], basePath: string): PageDto | null {
  for (const node of pages) {
    if (node.basePath === basePath) return node;
    const found = findPageNode(node.subpages, basePath);
    if (found) return found;
  }
  return null;
}

function freshState(
  options: {
    pages?: PageDto[];
    files?: Record<string, StoredFile>;
    opened?: NotebookOpenResult['opened'];
  } = {}
): HarnessState {
  const pages = options.pages ?? [page('Alpha'), page('Beta')];
  const files = options.files ?? {
    'Alpha.md': { title: 'Alpha', body: '# Alpha\n', hash: 'h1' },
    'Beta.md': { title: 'Beta', body: '# Beta\n', hash: 'h2' }
  };
  return {
    snapshot: makeSnapshot(pages),
    files,
    opened: options.opened ?? {
      basePath: 'Alpha' as never,
      contentPath: 'Alpha.md' as never,
      draft: false
    },
    saveMode: 'ok',
    saves: [],
    renames: [],
    creates: [],
    captures: [],
    calls: [],
    closeHandler: null,
    resolveClose: vi.fn()
  };
}

async function settle(): Promise<void> {
  await flushPromises();
  await flushPromises();
  await nextTick();
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('note editor sidebar and mode flow', () => {
  it('switches to another note from the sidebar after saving pending changes like Done', async () => {
    const state = freshState();
    const request = installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    await notebook.toggleEditMode();
    await settle();
    notebook.bodyDraft = '# Alpha\n\nEdited body';
    expect(notebook.dirty).toBe(true);

    await wrapper.find('[data-base-path="Beta"]').trigger('click');
    await settle();

    expect(state.saves.slice(-1)[0]).toMatchObject({
      contentPath: 'Alpha.md',
      title: 'Alpha',
      body: '# Alpha\n\nEdited body'
    });
    expect(request).toHaveBeenCalledWith(
      'pages:save',
      expect.objectContaining({ contentPath: 'Alpha.md', body: '# Alpha\n\nEdited body' }),
      'ws-note-flow'
    );
    expect(notebook.activeContentPath).toBe('Beta.md');
    expect(notebook.openInEdit).toBe(false);
    expect(wrapper.find('article.cp-read-view').text()).toContain('Beta');
    expect(wrapper.find('.cp-edit-view').exists()).toBe(false);

    const betaRow = wrapper.find('[data-base-path="Beta"]');
    const alphaRow = wrapper.find('[data-base-path="Alpha"]');
    expect(betaRow.attributes('aria-current')).toBe('page');
    expect(betaRow.element.closest('li[role="treeitem"]')?.getAttribute('aria-selected')).toBe(
      'true'
    );
    expect(alphaRow.attributes('aria-current')).toBeUndefined();
    expect(alphaRow.element.closest('li[role="treeitem"]')?.getAttribute('aria-selected')).toBe(
      'false'
    );
    const css = readFileSync(join(process.cwd(), 'src/renderer/src/styles.css'), 'utf8');
    expect(css).toMatch(
      /\.cp-page-row\[aria-current='page'\],\s*\.cp-page-row\[aria-selected='true'\]\s*\{[^}]*font-weight:\s*700;[^}]*box-shadow:\s*inset 3px 0 0 var\(--cp-accent\);/u
    );
    wrapper.unmount();
  });

  it('flushes pending edits before closing the window like Done', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    await notebook.toggleEditMode();
    await settle();
    notebook.bodyDraft = '# Alpha\n\nSaved on close';
    expect(state.closeHandler).toBeTypeOf('function');
    state.closeHandler!();
    await settle();
    expect(state.saves).toHaveLength(1);
    expect(state.saves[0]).toMatchObject({
      contentPath: 'Alpha.md',
      body: '# Alpha\n\nSaved on close'
    });
    expect(state.resolveClose).toHaveBeenCalledWith(true);
    expect(notebook.dirty).toBe(false);
    wrapper.unmount();
  });

  it('does not autosave edits while the user remains in Edit view', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    await notebook.toggleEditMode();
    await settle();
    notebook.titleDraft = 'Alpha Edited';
    notebook.bodyDraft = '# Alpha\n\nStill editing';
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 420));
    await settle();
    expect(state.saves).toHaveLength(0);
    expect(notebook.openInEdit).toBe(true);
    expect(notebook.bodyDraft).toBe('# Alpha\n\nStill editing');
    expect(notebook.dirty).toBe(true);
    expect(state.files['Alpha.md']?.body).toBe('# Alpha\n');
    wrapper.unmount();
  });

  it('saves pending changes with Ctrl+S without leaving Edit view', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    await notebook.toggleEditMode();
    await settle();
    notebook.bodyDraft = '# Alpha\n\nCtrl S body';
    await settle();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
    await settle();
    expect(state.saves).toHaveLength(1);
    expect(state.saves[0]).toMatchObject({
      contentPath: 'Alpha.md',
      body: '# Alpha\n\nCtrl S body'
    });
    expect(notebook.openInEdit).toBe(true);
    expect(wrapper.find('.cp-edit-view').exists()).toBe(true);
    expect(notebook.savedBody).toBe('# Alpha\n\nCtrl S body');
    expect(notebook.dirty).toBe(false);
    wrapper.unmount();
  });

  it('shows no Save control and no successful-save toast in the editor', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    await notebook.toggleEditMode();
    await settle();
    const headerButtons = wrapper.findAll('header button').map((button) => button.text().trim());
    expect(headerButtons).toContain('Done');
    expect(headerButtons).not.toContain('Save');
    expect(wrapper.find('header button[aria-label="Save"]').exists()).toBe(false);
    notebook.bodyDraft = '# Alpha\n\nSaved';
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
    await settle();
    expect(state.saves).toHaveLength(1);
    expect(wrapper.findAll('.cp-toast')).toHaveLength(0);
    expect(useNotebookStore().bodyDraft).toBe('# Alpha\n\nSaved');
    wrapper.unmount();
  });

  it('exposes accessible names and tooltips matching Read and Edit modes', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    expect(wrapper.find('article[aria-label="Page content"]').exists()).toBe(true);
    const editButton = wrapper.find('button[aria-label="Edit Page"]');
    expect(editButton.exists()).toBe(true);
    expect(editButton.attributes('title')).toBe('Edit Markdown');
    expect(editButton.text()).toContain('Edit');
    expect(wrapper.find('button[aria-label="Done Editing"]').exists()).toBe(false);
    expect(wrapper.find('input.cp-editor-title').exists()).toBe(false);

    await editButton.trigger('click');
    await settle();
    expect(wrapper.find('.cp-edit-view').exists()).toBe(true);
    const titleInput = wrapper.find('input.cp-editor-title');
    expect(titleInput.attributes('aria-label')).toBe('Page title');
    const doneButton = wrapper.find('button[aria-label="Done Editing"]');
    expect(doneButton.exists()).toBe(true);
    expect(doneButton.attributes('title')).toBe('Finish Editing');
    expect(doneButton.text()).toContain('Done');
    expect(wrapper.find('button[aria-label="Edit Page"]').exists()).toBe(false);
    expect(wrapper.find('section[aria-label="Edit page"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it('omits the title field and static title heading in Read view', async () => {
    const state = freshState({
      files: {
        'Alpha.md': { title: 'Alpha Metadata', body: '# Alpha\n', hash: 'h1' },
        'Beta.md': { title: 'Beta', body: 'Plain body without headings\n', hash: 'h2' }
      },
      opened: {
        basePath: 'Beta' as never,
        contentPath: 'Beta.md' as never,
        draft: false
      }
    });
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    expect(wrapper.find('input.cp-editor-title').exists()).toBe(false);
    const article = wrapper.find('article[aria-label="Page content"]');
    expect(article.find('h1').exists()).toBe(false);
    expect(article.text().trim()).toBe('Plain body without headings');
    expect(article.text()).not.toContain('Beta');
    wrapper.unmount();
  });

  it('opens a new page in Edit view with its inline title field focused', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const newPageButton = wrapper.find('button[aria-label="New Page"]');
    await newPageButton.trigger('click');
    await settle();
    await settle();
    const notebook = useNotebookStore();
    expect(state.creates).toEqual([{ parentBase: null }]);
    expect(notebook.activeContentPath).toBe('unnamed-page-1.md');
    expect(notebook.openInEdit).toBe(true);
    const titleInput = wrapper.find<HTMLInputElement>('input.cp-editor-title');
    expect(titleInput.exists()).toBe(true);
    expect(titleInput.element.value).toBe('');
    expect(titleInput.attributes('placeholder')).toBe('Unnamed Page 1');
    expect(document.activeElement).toBe(titleInput.element);
    wrapper.unmount();
  });

  it('commits an inline title edit on focus loss and refreshes the sidebar', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    await notebook.toggleEditMode();
    await settle();
    const input = wrapper.find<HTMLInputElement>('input.cp-editor-title');
    await input.setValue('Renamed Alpha');
    await input.trigger('blur');
    await settle();
    expect(state.renames).toEqual([{ basePath: 'Alpha', newTitle: 'Renamed Alpha' }]);
    expect(notebook.activeBasePath).toBe('renamed-alpha');
    expect(notebook.activeContentPath).toBe('renamed-alpha.md');
    expect(notebook.savedTitle).toBe('Renamed Alpha');
    expect(wrapper.find<HTMLInputElement>('input.cp-editor-title').element.value).toBe(
      'Renamed Alpha'
    );
    const row = wrapper.find('[data-base-path="renamed-alpha"]');
    expect(row.exists()).toBe(true);
    expect(row.text()).toContain('Renamed Alpha');
    wrapper.unmount();
  });

  it('renames a cleared inline title to an unnamed page and shows the placeholder', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    await notebook.toggleEditMode();
    await settle();
    const input = wrapper.find<HTMLInputElement>('input.cp-editor-title');
    await input.setValue('');
    await input.trigger('keydown', { key: 'Enter' });
    await settle();
    expect(state.renames).toEqual([{ basePath: 'Alpha', newTitle: '' }]);
    expect(notebook.activeContentPath).toBe('unnamed-page-1.md');
    const updatedInput = wrapper.find<HTMLInputElement>('input.cp-editor-title');
    expect(updatedInput.element.value).toBe('');
    expect(updatedInput.attributes('placeholder')).toBe('Unnamed Page 1');
    const row = wrapper.find('[data-base-path="unnamed-page-1"]');
    expect(row.exists()).toBe(true);
    expect(row.text()).toContain('Unnamed Page 1');
    wrapper.unmount();
  });

  it('uses the directory name as the display title for a pending page draft', async () => {
    const pages = [
      page('Projects', {
        pending: true,
        title: 'Projects',
        subpages: [page('Projects/Plan')]
      }),
      page('Other')
    ];
    const state = freshState({
      pages,
      files: {
        'Projects/Plan.md': { title: 'Plan', body: '# Plan\n', hash: 'hp' },
        'Other.md': { title: 'Other', body: '# Other\n', hash: 'ho' }
      },
      opened: {
        basePath: 'Projects' as never,
        contentPath: 'Projects.md' as never,
        draft: true
      }
    });
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    expect(notebook.openInEdit).toBe(true);
    expect(notebook.activePage?.displayTitle).toBe('Projects');
    expect(wrapper.find('[data-base-path="Projects"]').text()).toContain('Projects');
    const input = wrapper.find<HTMLInputElement>('input.cp-editor-title');
    expect(input.element.value).toBe('Projects');
    expect(input.attributes('placeholder')).toBe('Projects');
    expect(state.files['Projects.md']).toBeUndefined();
    wrapper.unmount();
  });

  it('leaves an unedited pending draft without creating a file when selecting another page', async () => {
    const pages = [
      page('Projects', {
        pending: true,
        title: 'Projects',
        subpages: [page('Projects/Plan')]
      }),
      page('Other')
    ];
    const state = freshState({
      pages,
      files: {
        'Projects/Plan.md': { title: 'Plan', body: '# Plan\n', hash: 'hp' },
        'Other.md': { title: 'Other', body: '# Other\n', hash: 'ho' }
      },
      opened: {
        basePath: 'Projects' as never,
        contentPath: 'Projects.md' as never,
        draft: true
      }
    });
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    expect(notebook.openInEdit).toBe(true);
    await wrapper.find('[data-base-path="Other"]').trigger('click');
    await settle();
    expect(state.saves).toHaveLength(0);
    expect(state.renames).toHaveLength(0);
    expect(state.files['Projects.md']).toBeUndefined();
    expect(notebook.activeContentPath).toBe('Other.md');
    expect(notebook.openInEdit).toBe(false);
    expect(wrapper.find('article.cp-read-view').text()).toContain('Other');
    wrapper.unmount();
  });

  it('keeps Read and Edit content and controls usable with large text and high contrast', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const app = useAppStore();
    app.handleAppearanceChanged({ dark: false, highContrast: true, textScale: 2 });
    await settle();
    expect(document.documentElement.dataset.highContrast).toBe('true');
    expect(document.documentElement.style.getPropertyValue('--cp-high-contrast')).toBe('1');
    expect(document.documentElement.style.getPropertyValue('--cp-body-size')).toBe('32px');
    expect(document.documentElement.style.getPropertyValue('--cp-heading')).toBe(
      document.documentElement.style.getPropertyValue('--cp-ink')
    );
    expect(wrapper.find('article[aria-label="Page content"]').text()).toContain('Alpha');
    const css = readFileSync(join(process.cwd(), 'src/renderer/src/styles.css'), 'utf8');
    expect(css).toMatch(
      /@media \(forced-colors: active\), :root\[data-high-contrast='true'\]\s*\{[\s\S]*--cp-chrome-border:\s*CanvasText;[\s\S]*\.cp-button,[\s\S]*border:\s*1px solid CanvasText;/u
    );
    expect(css).toMatch(
      /\.cp-page-row\[aria-current='page'\]\s*\{\s*outline:\s*2px solid Highlight;\s*font-weight:\s*700;/u
    );
    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await settle();
    expect(wrapper.find('input[aria-label="Page title"]').exists()).toBe(true);
    expect(wrapper.find('.cm-content').text()).toContain('# Alpha');
    expect(wrapper.find('button[aria-label="Done Editing"]').exists()).toBe(true);
    expect(document.documentElement.dataset.highContrast).toBe('true');
    wrapper.unmount();
  });

  it('blocks recreation after an external deletion and presents explicit conflict choices', async () => {
    const state = freshState();
    state.saveMode = 'conflict-missing';
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    await notebook.toggleEditMode();
    await settle();
    notebook.bodyDraft = '# Alpha\n\nLocal changes';
    await wrapper.find('button[aria-label="Done Editing"]').trigger('click');
    await settle();
    expect(state.saves).toHaveLength(1);
    expect(state.saves[0]?.force).not.toBe(true);
    expect(notebook.conflict).toBe('missing');
    expect(notebook.openInEdit).toBe(true);
    expect(notebook.bodyDraft).toBe('# Alpha\n\nLocal changes');
    expect(state.files['Alpha.md']?.body).toBe('# Alpha\n');
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Page changed on disk"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    const labels = Array.from(dialog.querySelectorAll('.cp-modal-footer button')).map((button) =>
      button.textContent?.trim()
    );
    expect(labels).toEqual(['Cancel', 'Reload from Disk', 'Recreate']);
    const cancel = dialog.querySelector('.cp-modal-footer button') as HTMLButtonElement;
    cancel.click();
    await settle();
    expect(notebook.conflictModalOpen).toBe(false);
    expect(notebook.conflict).toBe('missing');
    expect(notebook.openInEdit).toBe(true);
    expect(notebook.bodyDraft).toBe('# Alpha\n\nLocal changes');
    expect(wrapper.find('.cp-banner').text()).toContain('Page changed on disk');
    wrapper.unmount();
  });
});
