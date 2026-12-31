// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageDto,
  PageReadResult,
  RecoverySnapshotDto,
  SavePageResult
} from '../../src/core/model/app.js';

function page(
  basePath: string,
  options: { pending?: boolean; subpages?: PageDto[] } = {}
): PageDto {
  const name = basePath.split('/').at(-1)!;
  return {
    basePath: basePath as never,
    contentPath: `${basePath}.md` as never,
    name,
    title: name,
    pending: options.pending ?? false,
    hasContentFile: !(options.pending ?? false),
    subpages: options.subpages ?? []
  };
}

function makeSnapshot(pages: PageDto[] = [page('Alpha')], generation = 1): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-drafts' as never,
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
      activeFeatures: ['tables'],
      activePlugins: ['tasks-explorer', 'journal'],
      capabilityOverrideIds: [],
      pluginOverrideIds: []
    },
    pages
  };
}

interface State {
  snapshot: NotebookSnapshotDto;
  files: Record<string, { title: string; body: string; hash: string }>;
  opened: NotebookOpenResult['opened'];
  saveMode: 'ok' | 'error';
  saveCalls: {
    contentPath: string;
    title: string;
    body: string;
    baseline: unknown;
    force?: boolean;
  }[];
  recoveryList: RecoverySnapshotDto[];
  captures: RecoverySnapshotDto[];
  discarded: { notebookRoot: string; relativePath: string }[];
  calls: { channel: string; payload: unknown }[];
}

function installBridge(state: State) {
  const request = vi.fn(async (channel: string, payload?: unknown) => {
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
    if (channel === 'recovery:list') return { snapshots: state.recoveryList };
    if (channel === 'recovery:capture') {
      state.captures.push(payload as RecoverySnapshotDto);
      return { ok: true };
    }
    if (channel === 'recovery:discard') {
      const data = payload as { notebookRoot: string; relativePath: string };
      state.discarded.push(data);
      state.recoveryList = state.recoveryList.filter(
        (snapshot) => snapshot.relativePath !== data.relativePath
      );
      return { ok: true };
    }
    if (channel === 'links:classify') return {};
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string; draftTitle?: string };
      const stored = state.files[data.contentPath];
      const basePath = data.contentPath.replace(/\.md$/u, '');
      if (stored) {
        return {
          kind: 'content',
          contentPath: data.contentPath as never,
          basePath: basePath as never,
          title: stored.title,
          displayTitle: stored.title || basePath,
          body: stored.body,
          created: '2026-01-01T00:00:00Z',
          updated: '2026-01-01T00:00:00Z',
          baseline: { hash: stored.hash, size: stored.body.length, mtimeMs: 1, exists: true }
        } satisfies PageReadResult;
      }
      return {
        kind: 'draft',
        contentPath: data.contentPath as never,
        basePath: basePath as never,
        title: data.draftTitle?.trim() || '',
        displayTitle: data.draftTitle?.trim() || basePath.split('/').at(-1) || basePath,
        body: '',
        pending: basePath === 'Projects',
        draftKind: basePath === 'Projects' ? 'pending' : 'missing-link',
        baseline: null
      } satisfies PageReadResult;
    }
    if (channel === 'pages:save') {
      const data = payload as {
        contentPath: string;
        title: string;
        body: string;
        baseline: unknown;
        force?: boolean;
      };
      state.saveCalls.push({
        contentPath: data.contentPath,
        title: data.title,
        body: data.body,
        baseline: data.baseline,
        ...(data.force !== undefined ? { force: data.force } : {})
      });
      if (state.saveMode === 'error') throw new Error('disk full');
      const hash = `hash-${state.saveCalls.length}`;
      state.files[data.contentPath] = { title: data.title, body: data.body, hash };
      const basePath = data.contentPath.replace(/\.md$/u, '');
      return {
        status: 'saved',
        contentPath: data.contentPath as never,
        basePath: basePath as never,
        title: data.title,
        displayTitle: data.title || basePath,
        body: data.body,
        baseline: { hash, size: data.body.length, mtimeMs: 2, exists: true },
        created: true,
        createdTimestamp: '2026-01-01T00:00:00Z',
        updatedTimestamp: '2026-01-02T00:00:00Z'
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
    resolveClose: vi.fn(),
    onBeforeClose: vi.fn(() => () => undefined),
    onOpenPath: vi.fn(() => () => undefined),
    onOpenPathError: vi.fn(() => () => undefined)
  };
  return request;
}

function freshState(
  options: { pendingOpened?: boolean; recovery?: RecoverySnapshotDto[] } = {}
): State {
  const pages = options.pendingOpened
    ? [page('Projects', { pending: true, subpages: [page('Projects/Plan')] }), page('Alpha')]
    : [page('Alpha')];
  return {
    snapshot: makeSnapshot(pages),
    files: options.pendingOpened
      ? {
          'Projects/Plan.md': { title: 'Plan', body: '# Plan\n', hash: 'hp' },
          'Alpha.md': { title: 'Alpha', body: '# Alpha\n', hash: 'ha' }
        }
      : {
          'Alpha.md': { title: 'Alpha', body: '# Alpha\n', hash: 'ha' }
        },
    opened: options.pendingOpened
      ? { basePath: 'Projects' as never, contentPath: 'Projects.md' as never, draft: true }
      : { basePath: 'Alpha' as never, contentPath: 'Alpha.md' as never, draft: false },
    saveMode: 'ok',
    saveCalls: [],
    recoveryList: options.recovery ?? [],
    captures: [],
    discarded: [],
    calls: []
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

describe('note editor drafts and saves', () => {
  it('fails the first save of an implicit pending draft without leaving a file and keeps the draft', async () => {
    const state = freshState({ pendingOpened: true });
    state.saveMode = 'error';
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    expect(notebook.openInEdit).toBe(true);
    notebook.bodyDraft = 'Draft body that must survive';
    await wrapper.find('button[aria-label="Done Editing"]').trigger('click');
    await settle();

    expect(state.saveCalls).toHaveLength(1);
    expect(state.saveCalls[0]).toMatchObject({
      contentPath: 'Projects.md',
      body: 'Draft body that must survive'
    });
    expect(state.files['Projects.md']).toBeUndefined();
    expect(notebook.openInEdit).toBe(true);
    expect(notebook.bodyDraft).toBe('Draft body that must survive');
    const banner = wrapper.find('.cp-banner[role="alert"]');
    expect(banner.exists()).toBe(true);
    expect(banner.text()).toContain('Could not save page');
    expect(banner.text()).toContain('disk full');
    expect(banner.find('button').text()).toBe('Retry');
    expect(wrapper.find('.cp-edit-view').exists()).toBe(true);
    wrapper.unmount();
  });

  it('does not create a file when a pending draft is reverted to its original empty body', async () => {
    const state = freshState({ pendingOpened: true });
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    expect(notebook.bodyDraft).toBe('');
    notebook.bodyDraft = 'temporary text';
    await settle();
    expect(notebook.dirty).toBe(true);
    notebook.bodyDraft = '';
    await settle();
    expect(notebook.dirty).toBe(false);
    await wrapper.find('button[aria-label="Done Editing"]').trigger('click');
    await settle();

    expect(state.saveCalls).toHaveLength(0);
    expect(state.files['Projects.md']).toBeUndefined();
    expect(
      state.calls.some((call) => call.channel === 'pages:save' || call.channel === 'pages:rename')
    ).toBe(false);
    wrapper.unmount();
  });

  it('captures unsaved edits as a recovery snapshot without writing notebook files', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const notebook = useNotebookStore();
    await notebook.toggleEditMode();
    await settle();
    notebook.titleDraft = 'Alpha Edited';
    notebook.bodyDraft = '# Alpha\n\nUnsaved local edit';
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 420));
    await settle();

    expect(state.saveCalls).toHaveLength(0);
    expect(state.files['Alpha.md']?.body).toBe('# Alpha\n');
    expect(state.captures.length).toBeGreaterThanOrEqual(1);
    const capture = state.captures.at(-1)!;
    expect(capture).toMatchObject({
      notebookRoot: '/notebook',
      relativePath: 'Alpha.md',
      draft: false,
      title: 'Alpha Edited',
      body: '# Alpha\n\nUnsaved local edit'
    });
    expect(capture.capturedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/u);
    const captureCount = state.captures.length;
    await notebook.captureRecoverySnapshot();
    await settle();
    expect(state.captures).toHaveLength(captureCount);
    notebook.bodyDraft = '# Alpha\n\nSecond unsaved edit';
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 420));
    await settle();
    expect(state.captures).toHaveLength(captureCount + 1);
    expect(state.captures.at(-1)?.body).toBe('# Alpha\n\nSecond unsaved edit');
    wrapper.unmount();
  });
});

describe('recovered drafts materialize only on save', () => {
  it('restores a pending recovery draft in memory and creates its file only on explicit save', async () => {
    const recovery: RecoverySnapshotDto = {
      notebookRoot: '/notebook',
      relativePath: 'New Idea.md',
      draft: true,
      title: 'New Idea',
      body: 'Recovered draft body',
      capturedAt: '2026-01-03T00:00:00Z'
    };
    const state = freshState({ recovery: [recovery] });
    installBridge(state);
    const store = useNotebookStore();
    await store.initialize();
    expect(store.recoverySnapshots).toEqual([recovery]);
    await store.restoreRecovery(recovery);
    expect(store.openInEdit).toBe(true);
    expect(store.activeContentPath).toBe('New Idea.md');
    expect(store.titleDraft).toBe('New Idea');
    expect(store.bodyDraft).toBe('Recovered draft body');
    expect(store.dirty).toBe(true);
    expect(state.files['New Idea.md']).toBeUndefined();
    expect(state.saveCalls).toHaveLength(0);

    await store.toggleEditMode();
    expect(state.saveCalls).toHaveLength(1);
    expect(state.saveCalls[0]).toMatchObject({
      contentPath: 'New Idea.md',
      title: 'New Idea',
      body: 'Recovered draft body'
    });
    expect(state.files['New Idea.md']).toMatchObject({
      title: 'New Idea',
      body: 'Recovered draft body'
    });
    expect(store.openInEdit).toBe(false);
  });
});
