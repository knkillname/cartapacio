// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ConflictDialog from '../../src/renderer/src/components/ConflictDialog.vue';
import RecoveryDialog from '../../src/renderer/src/components/RecoveryDialog.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageMutationResult,
  PageReadResult,
  SavePageResult
} from '../../src/core/model/app.js';

function makeSnapshot(generation = 1): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-edit' as never,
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
        basePath: 'Alpha' as never,
        contentPath: 'Alpha.md' as never,
        name: 'Alpha',
        title: 'Alpha',
        pending: false,
        hasContentFile: true,
        subpages: []
      },
      {
        basePath: 'Beta' as never,
        contentPath: 'Beta.md' as never,
        name: 'Beta',
        title: 'Beta',
        pending: false,
        hasContentFile: true,
        subpages: []
      }
    ]
  };
}

const openResult: NotebookOpenResult = {
  snapshot: makeSnapshot(),
  opened: { basePath: 'Alpha' as never, contentPath: 'Alpha.md' as never, draft: false },
  notices: []
};

interface MockState {
  saveMode: 'ok' | 'conflict' | 'error';
  conflict: 'modified-note' | 'missing' | 'non-note';
  renameError: string | null;
  snapshots: {
    notebookRoot: string;
    relativePath: string;
    draft: boolean;
    title: string;
    body: string;
    capturedAt: string;
  }[];
  captured: unknown[];
  discarded: unknown[];
  saveCalls: { title: string; body: string; force?: boolean }[];
  pages: Record<string, { title: string; body: string; hash: string }>;
  renamedTo?: { oldBase: string; newBase: string };
}

function installBridge(state: MockState) {
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    // Electron contextBridge/ipcRenderer rejects reactive Vue proxies before IPC dispatch.
    if (payload !== undefined) structuredClone(payload);
    if (channel === 'notebook:get-snapshot') return openResult;
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: state.snapshots };
    if (channel === 'recovery:capture') {
      state.captured.push(payload);
      return { ok: true };
    }
    if (channel === 'recovery:discard') {
      state.discarded.push(payload);
      const data = payload as { relativePath: string };
      state.snapshots = state.snapshots.filter((s) => s.relativePath !== data.relativePath);
      return { ok: true };
    }
    if (channel === 'pages:read') {
      const contentPath = (payload as { contentPath: string }).contentPath;
      const page = state.pages[contentPath];
      if (!page) {
        return {
          kind: 'draft',
          contentPath: contentPath as never,
          basePath: contentPath.replace(/\.md$/u, '') as never,
          title: '',
          displayTitle: contentPath.replace(/\.md$/u, ''),
          body: '',
          pending: true,
          draftKind: 'pending',
          baseline: null
        } satisfies PageReadResult;
      }
      return {
        kind: 'content',
        contentPath: contentPath as never,
        basePath: contentPath.replace(/\.md$/u, '') as never,
        title: page.title,
        displayTitle: page.title,
        body: page.body,
        created: '2026-01-01T00:00:00Z',
        updated: '2026-01-01T00:00:00Z',
        baseline: { hash: page.hash, size: page.body.length, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'pages:save') {
      const data = payload as { contentPath: string; title: string; body: string; force?: boolean };
      state.saveCalls.push({
        title: data.title,
        body: data.body,
        ...(data.force !== undefined ? { force: data.force } : {})
      });
      if (state.saveMode === 'error') throw new Error('disk full');
      if (state.saveMode === 'conflict' && data.force !== true) {
        return { status: 'conflict', conflict: state.conflict } satisfies SavePageResult;
      }
      state.saveMode = 'ok';
      const page = { title: data.title, body: data.body, hash: `hash-${state.saveCalls.length}` };
      state.pages[data.contentPath] = page;
      return {
        status: 'saved',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.title,
        displayTitle: data.title || 'Unnamed Page 1',
        body: data.body,
        baseline: { hash: page.hash, size: data.body.length, mtimeMs: 2, exists: true },
        created: false,
        createdTimestamp: '2026-01-01T00:00:00Z',
        updatedTimestamp: '2026-01-02T00:00:00Z'
      } satisfies SavePageResult;
    }
    if (channel === 'pages:rename') {
      const data = payload as { basePath: string; newTitle: string };
      if (state.renameError) throw new Error(state.renameError);
      const newBase =
        data.newTitle
          .toLowerCase()
          .replace(/[^a-z0-9]+/gu, '-')
          .replace(/^-|-$/gu, '') || 'alpha';
      const oldContent = `${data.basePath}.md`;
      const newContent = `${newBase}.md`;
      const oldPage = state.pages[oldContent] ?? { title: data.newTitle, body: '', hash: 'h' };
      delete state.pages[oldContent];
      state.pages[newContent] = { ...oldPage, title: data.newTitle };
      state.renamedTo = { oldBase: data.basePath, newBase };
      const snapshot = makeSnapshot(2);
      snapshot.pages[0] = {
        ...snapshot.pages[0]!,
        basePath: newBase as never,
        contentPath: newContent as never,
        title: data.newTitle || 'Alpha'
      };
      return {
        snapshot,
        change: { oldBase: data.basePath as never, newBase: newBase as never }
      } satisfies PageMutationResult;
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
    saveMode: 'ok',
    conflict: 'modified-note',
    renameError: null,
    snapshots: [],
    captured: [],
    discarded: [],
    saveCalls: [],
    pages: {
      'Alpha.md': { title: 'Alpha', body: '# Alpha\n', hash: 'h1' },
      'Beta.md': { title: 'Beta', body: '# Beta\n', hash: 'h2' }
    }
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
});

describe('explicit save, conflicts, and recovery store', () => {
  it('tracks content-based dirty state, saves explicitly, clears errors, and toggles Edit/Done', async () => {
    const state = freshState();
    installBridge(state);
    const store = useNotebookStore();
    await store.initialize();
    expect(store.openInEdit).toBe(false);
    expect(store.dirty).toBe(false);
    store.titleDraft = 'Alpha Edited';
    store.bodyDraft = '# Alpha\n\nBody';
    expect(store.dirty).toBe(true);
    store.bodyDraft = '# Alpha\n';
    store.titleDraft = 'Alpha';
    expect(store.dirty).toBe(false);
    await store.savePage();
    expect(state.saveCalls).toHaveLength(0);

    store.bodyDraft = '# Alpha\n\nChanged';
    expect(await store.toggleEditMode()).toBeUndefined();
    expect(store.openInEdit).toBe(true);
    await store.toggleEditMode();
    expect(state.saveCalls).toHaveLength(1);
    expect(state.saveCalls[0]).toMatchObject({ title: 'Alpha', body: '# Alpha\n\nChanged' });
    expect(store.dirty).toBe(false);
    expect(store.openInEdit).toBe(false);
    expect(store.activePage?.body).toBe('# Alpha\n\nChanged');
  });

  it('blocks navigation and shows Retry banner on save failure; retry succeeds', async () => {
    const state = freshState();
    state.saveMode = 'error';
    installBridge(state);
    const store = useNotebookStore();
    await store.initialize();
    await store.toggleEditMode();
    store.bodyDraft = 'unsaved body';
    const opened = await store.openContentPath('Beta.md');
    expect(opened).toBe(false);
    expect(store.activeContentPath).toBe('Alpha.md');
    expect(store.saveError).toBe('disk full');
    expect(store.openInEdit).toBe(true);
    state.saveMode = 'ok';
    await store.savePage();
    expect(store.saveError).toBeNull();
    expect(store.dirty).toBe(false);
  });

  it('presents conflict choices, supports cancel banner, reload, and overwrite', async () => {
    const state = freshState();
    state.saveMode = 'conflict';
    installBridge(state);
    const store = useNotebookStore();
    await store.initialize();
    await store.toggleEditMode();
    store.bodyDraft = 'local edit';
    expect(await store.savePage()).toBe(false);
    expect(store.conflict).toBe('modified-note');
    expect(store.conflictModalOpen).toBe(true);
    store.cancelConflict();
    expect(store.conflictModalOpen).toBe(false);
    expect(store.conflict).toBe('modified-note');
    expect(store.bodyDraft).toBe('local edit');
    store.openConflictDialog();
    expect(store.conflictModalOpen).toBe(true);
    await store.reloadFromDisk();
    expect(store.bodyDraft).toBe('# Alpha\n');
    expect(store.conflict).toBeNull();
    store.bodyDraft = 'overwrite body';
    state.saveMode = 'conflict';
    await store.savePage();
    expect(store.conflict).toBe('modified-note');
    await store.resolveConflictOverwrite();
    expect(store.conflict).toBeNull();
    expect(state.pages['Alpha.md']?.body).toBe('overwrite body');
    expect(state.saveCalls.at(-1)?.force).toBe(true);
  });

  it('commits inline title rename, handles collision inline error, and reverts Escape', async () => {
    const state = freshState();
    installBridge(state);
    const store = useNotebookStore();
    await store.initialize();
    await store.toggleEditMode();
    store.titleDraft = 'Renamed Page';
    const ok = await store.commitTitle();
    expect(ok).toBe(true);
    expect(state.renamedTo).toEqual({ oldBase: 'Alpha', newBase: 'renamed-page' });
    expect(store.activeBasePath).toBe('renamed-page');
    expect(store.activeContentPath).toBe('renamed-page.md');
    expect(store.savedTitle).toBe('Renamed Page');
    expect(store.openInEdit).toBe(true);

    state.renameError = 'A page with that name already exists';
    store.titleDraft = 'Beta';
    const failed = await store.commitTitle();
    expect(failed).toBe(false);
    expect(store.titleError).toContain('already exists');
    expect(store.activeContentPath).toBe('renamed-page.md');
    store.revertTitle();
    expect(store.titleDraft).toBe('Renamed Page');
    expect(store.titleError).toBeNull();
  });

  it('updates draft title without creating files and captures/restores/discards recovery snapshots', async () => {
    const state = freshState();
    state.snapshots = [
      {
        notebookRoot: '/notebook',
        relativePath: 'Alpha.md',
        draft: false,
        title: 'Recovered',
        body: 'recovered body',
        capturedAt: '2026-01-03T00:00:00Z'
      }
    ];
    installBridge(state);
    const store = useNotebookStore();
    await store.initialize();
    expect(store.recoverySnapshots).toHaveLength(1);
    await store.restoreRecovery(state.snapshots[0]!);
    expect(store.titleDraft).toBe('Recovered');
    expect(store.bodyDraft).toBe('recovered body');
    expect(store.dirty).toBe(true);
    await store.discardRecovery(state.snapshots[0]!);
    expect(state.discarded).toHaveLength(1);
    expect(store.recoverySnapshots).toHaveLength(0);

    // Pending draft: title commit renames to the escaped slug without materializing a file.
    await store.openContentPath('Unnamed Page 1.md', undefined, true);
    expect(store.openInEdit).toBe(true);
    store.titleDraft = 'Draft Title';
    expect(await store.commitTitle()).toBe(true);
    expect(state.renamedTo).toEqual({ oldBase: 'Unnamed Page 1', newBase: 'draft-title' });
    expect(store.activeContentPath).toBe('draft-title.md');
    expect(store.savedTitle).toBe('Draft Title');
    expect(state.pages['Unnamed Page 1.md']).toBeUndefined();
  });
});

describe('conflict and recovery dialogs', () => {
  it('renders HIG button order and destructive action variants', async () => {
    const modified = mount(ConflictDialog, {
      props: { open: true, conflict: 'modified-note' },
      attachTo: document.body
    });
    await flushPromises();
    let buttons = Array.from(document.body.querySelectorAll('.cp-modal-footer button')).map((b) =>
      b.textContent?.trim()
    );
    expect(buttons).toEqual(['Cancel', 'Reload from Disk', 'Overwrite']);
    expect(document.body.querySelector('.cp-button--destructive')?.textContent).toContain(
      'Overwrite'
    );
    (document.body.querySelectorAll('.cp-modal-footer button')[2] as HTMLButtonElement).click();
    expect(modified.emitted('overwrite')).toHaveLength(1);
    modified.unmount();

    const missing = mount(ConflictDialog, {
      props: { open: true, conflict: 'missing' },
      attachTo: document.body
    });
    await flushPromises();
    buttons = Array.from(document.body.querySelectorAll('.cp-modal-footer button')).map((b) =>
      b.textContent?.trim()
    );
    expect(buttons).toEqual(['Cancel', 'Reload from Disk', 'Recreate']);
    missing.unmount();

    const nonNote = mount(ConflictDialog, {
      props: { open: true, conflict: 'non-note' },
      attachTo: document.body
    });
    await flushPromises();
    buttons = Array.from(document.body.querySelectorAll('.cp-modal-footer button')).map((b) =>
      b.textContent?.trim()
    );
    expect(buttons).toEqual(['Cancel', 'Reload from Disk']);
    nonNote.unmount();
  });

  it('recovery dialog lists snapshots and emits restore/discard/close', async () => {
    const snapshot = {
      notebookRoot: '/notebook',
      relativePath: 'Alpha.md',
      draft: false,
      title: 'Alpha',
      body: 'body',
      capturedAt: '2026-01-03T00:00:00Z'
    };
    const wrapper = mount(RecoveryDialog, {
      props: { open: true, snapshots: [snapshot] },
      attachTo: document.body
    });
    await flushPromises();
    expect(document.body.textContent).toContain('Alpha.md');
    (document.body.querySelector('.cp-button--suggested') as HTMLButtonElement).click();
    expect(wrapper.emitted('restore')?.[0]).toEqual([snapshot]);
    const discard = Array.from(document.body.querySelectorAll('.cp-recovery-actions button')).find(
      (b) => b.textContent?.trim() === 'Discard'
    ) as HTMLButtonElement;
    discard.click();
    expect(wrapper.emitted('discard')?.[0]).toEqual([snapshot]);
    wrapper.unmount();
  });
});
