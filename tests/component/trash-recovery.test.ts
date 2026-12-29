// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useTrashStore } from '../../src/renderer/src/stores/trash';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult,
  RecoverySnapshotDto,
  TrashEntryDto
} from '../../src/core/model/app.js';

function makeSnapshot(): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-trash' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation: 1,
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
      activePlugins: ['tasks-explorer', 'journal', 'trash'],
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
  entries: TrashEntryDto[];
  recovery: RecoverySnapshotDto[];
  restoreError: string | null;
  calls: { channel: string; payload: unknown }[];
}

function installBridge(state: State) {
  const openResult = (): NotebookOpenResult => ({
    snapshot: makeSnapshot(),
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  });
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    state.calls.push({ channel, payload });
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'notebook:get-snapshot') return openResult();
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'recovery:list') return { snapshots: state.recovery };
    if (channel === 'recovery:discard') {
      const data = payload as { relativePath: string };
      state.recovery = state.recovery.filter((snap) => snap.relativePath !== data.relativePath);
      return { ok: true };
    }
    if (channel === 'recovery:capture') return { ok: true };
    if (channel === 'pages:read') {
      return {
        kind: 'content',
        contentPath: 'Current.md' as never,
        basePath: 'Current' as never,
        title: 'Current',
        displayTitle: 'Current',
        body: '# Current\n',
        created: '2026-01-01T00:00:00Z',
        updated: '2026-01-01T00:00:00Z',
        baseline: { hash: 'h', size: 10, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'trash:list') return { entries: state.entries.map((entry) => ({ ...entry })) };
    if (channel === 'trash:restore') {
      if (state.restoreError) throw new Error(state.restoreError);
      const data = payload as { id: string };
      state.entries = state.entries.filter((entry) => entry.id !== data.id);
      return makeSnapshot();
    }
    if (channel === 'trash:delete') {
      const data = payload as { id: string };
      state.entries = state.entries.filter((entry) => entry.id !== data.id);
      return { ok: true };
    }
    if (channel === 'trash:empty') {
      state.entries = [];
      return { ok: true };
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

function trashEntries(): TrashEntryDto[] {
  return [
    {
      id: 'old-page',
      kind: 'page',
      notebookRoot: '/notebook',
      pageBase: 'Old Page',
      resourcePath: null,
      label: 'Old Page',
      deletedAt: '2026-12-20T10:00:00Z'
    },
    {
      id: 'new-resource',
      kind: 'resource',
      notebookRoot: '/notebook',
      pageBase: 'Current',
      resourcePath: 'Current/diagram.png',
      label: 'diagram.png',
      deletedAt: '2026-12-22T12:30:00Z'
    }
  ];
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('trash dialog', () => {
  it('lists newest first with metadata, rejects restore collisions, and confirms permanent actions', async () => {
    const state: State = { entries: trashEntries(), recovery: [], restoreError: null, calls: [] };
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const trashItem = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Trash');
    expect(trashItem).toBeTruthy();
    await trashItem!.trigger('click');
    await flushPromises();
    expect(document.body.querySelector('[role="dialog"][aria-label="Trash"]')).toBeTruthy();
    const rows = Array.from(document.body.querySelectorAll('.cp-trash-row'));
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('diagram.png');
    expect(rows[0]?.textContent).toContain('Resource');
    expect(rows[0]?.textContent).toContain('Current/diagram.png');
    expect(rows[0]?.textContent).toContain('/notebook');
    expect(rows[1]?.textContent).toContain('Old Page');
    expect(rows[1]?.textContent).toContain('Page');
    expect(rows[0]?.getAttribute('aria-label')).toContain('Resource: diagram.png');
    expect(rows[0]?.getAttribute('aria-label')).toContain('Current/diagram.png');

    // Restore collision keeps entry and shows error.
    state.restoreError = 'Restore target already exists';
    const restoreButton = rows[0]?.querySelector('button') as HTMLButtonElement;
    restoreButton.click();
    await flushPromises();
    expect(document.body.querySelector('.cp-trash-error')?.textContent).toContain(
      'Restore target already exists'
    );
    expect(document.body.querySelectorAll('.cp-trash-row')).toHaveLength(2);
    state.restoreError = null;
    (
      document.body
        .querySelectorAll('.cp-trash-row')[0]
        ?.querySelector('button') as HTMLButtonElement
    ).click();
    await flushPromises();
    expect(document.body.querySelectorAll('.cp-trash-row')).toHaveLength(1);

    // Delete Permanently confirmation: Cancel first/focused, Esc cancels, destructive confirms.
    const deleteButton = document.body
      .querySelectorAll('.cp-trash-row')[0]
      ?.querySelectorAll('button')[1] as HTMLButtonElement;
    deleteButton.click();
    await flushPromises();
    let dialogs = Array.from(document.body.querySelectorAll('[role="dialog"]'));
    const confirmDelete = dialogs.find(
      (dialog) => dialog.getAttribute('aria-label') === 'Delete Permanently?'
    );
    expect(confirmDelete).toBeTruthy();
    let buttons = Array.from(confirmDelete!.querySelectorAll('.cp-modal-footer button')).map((b) =>
      b.textContent?.trim()
    );
    expect(buttons).toEqual(['Cancel', 'Delete Permanently']);
    expect(confirmDelete!.querySelector('.cp-button--destructive')).toBeTruthy();
    expect(document.activeElement?.textContent?.trim()).toBe('Cancel');
    void confirmDelete!.querySelector('.cp-modal-backdrop');
    confirmDelete!.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();
    expect(
      Array.from(document.body.querySelectorAll('[role="dialog"]')).some(
        (dialog) => dialog.getAttribute('aria-label') === 'Delete Permanently?'
      )
    ).toBe(false);
    expect(state.calls.some((call) => call.channel === 'trash:delete')).toBe(false);

    (
      document.body
        .querySelectorAll('.cp-trash-row')[0]
        ?.querySelectorAll('button')[1] as HTMLButtonElement
    ).click();
    await flushPromises();
    dialogs = Array.from(document.body.querySelectorAll('[role="dialog"]'));
    const confirmDelete2 = dialogs.find(
      (dialog) => dialog.getAttribute('aria-label') === 'Delete Permanently?'
    )!;
    (confirmDelete2.querySelector('.cp-button--destructive') as HTMLButtonElement).click();
    await flushPromises();
    expect(state.calls.some((call) => call.channel === 'trash:delete')).toBe(true);
    expect(document.body.querySelectorAll('.cp-trash-row')).toHaveLength(0);
    expect(document.body.querySelector('.cp-trash-empty h2')?.textContent).toBe('Trash is Empty');

    // Empty Trash confirmation flow with existing entry.
    state.entries = trashEntries();
    const trash = useTrashStore();
    await trash.load();
    await flushPromises();
    const emptyButton = Array.from(document.body.querySelectorAll('.cp-modal-footer button')).find(
      (button) => button.textContent?.trim() === 'Empty Trash'
    ) as HTMLButtonElement;
    expect(emptyButton).toBeTruthy();
    emptyButton.click();
    await flushPromises();
    dialogs = Array.from(document.body.querySelectorAll('[role="dialog"]'));
    const confirmEmpty = dialogs.find(
      (dialog) => dialog.getAttribute('aria-label') === 'Empty Trash?'
    )!;
    buttons = Array.from(confirmEmpty.querySelectorAll('.cp-modal-footer button')).map((b) =>
      b.textContent?.trim()
    );
    expect(buttons).toEqual(['Cancel', 'Empty Trash']);
    expect(document.activeElement?.textContent?.trim()).toBe('Cancel');
    (confirmEmpty.querySelector('.cp-button--destructive') as HTMLButtonElement).click();
    await flushPromises();
    expect(state.calls.some((call) => call.channel === 'trash:empty')).toBe(true);
    expect(document.body.querySelector('.cp-trash-empty h2')?.textContent).toBe('Trash is Empty');

    // Esc closes the Trash dialog.
    const trashDialog = document.body.querySelector(
      '[role="dialog"][aria-label="Trash"]'
    ) as HTMLElement;
    trashDialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();
    expect(document.body.querySelector('[role="dialog"][aria-label="Trash"]')).toBeNull();
    wrapper.unmount();
  });
});

describe('recovery review integration', () => {
  it('shows startup recovery banner, opens review dialog, restores, and discards snapshots', async () => {
    const state: State = {
      entries: [],
      recovery: [
        {
          notebookRoot: '/notebook',
          relativePath: 'Current.md',
          draft: false,
          title: 'Recovered',
          body: 'recovered body',
          capturedAt: '2026-12-23T09:00:00Z'
        }
      ],
      restoreError: null,
      calls: []
    };
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    expect(wrapper.text()).toContain('Unsaved changes recovered');
    const review = wrapper.findAll('button').find((button) => button.text().trim() === 'Review');
    expect(review).toBeTruthy();
    await review!.trigger('click');
    await flushPromises();
    expect(
      document.body.querySelector('[role="dialog"][aria-label="Unsaved changes recovered"]')
    ).toBeTruthy();
    expect(document.body.textContent).toContain('Current.md');
    const restore = document.body.querySelector(
      '.cp-recovery-actions .cp-button--suggested'
    ) as HTMLButtonElement;
    restore.click();
    await flushPromises();
    const notebook = useNotebookStore();
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(notebook.titleDraft).toBe('Recovered');
    expect(notebook.bodyDraft).toBe('recovered body');
    expect(notebook.openInEdit).toBe(true);

    // Reopen review and discard the remaining snapshot.
    await notebook.loadRecovery();
    await flushPromises();
    const reviewAgain = wrapper
      .findAll('button')
      .find((button) => button.text().trim() === 'Review');
    await reviewAgain!.trigger('click');
    await flushPromises();
    const discard = document.body.querySelector(
      '.cp-recovery-actions .cp-button:not(.cp-button--suggested)'
    ) as HTMLButtonElement;
    discard.click();
    await flushPromises();
    expect(state.recovery).toHaveLength(0);
    expect(state.calls.some((call) => call.channel === 'recovery:discard')).toBe(true);
    wrapper.unmount();
  });
});
