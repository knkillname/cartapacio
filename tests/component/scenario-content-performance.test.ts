// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type { IpcEvent } from '../../src/core/model/ipc.js';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult,
  SavePageResult
} from '../../src/core/model/app.js';

function makeSnapshot(generation = 1): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-perf' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation,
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
      activeFeatures: ['tables', 'toc'],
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
        pending: false,
        hasContentFile: true,
        subpages: []
      }
    ]
  };
}

function installBridge() {
  let listener: ((event: IpcEvent) => void) | null = null;
  const saveCalls: { body: string; force?: boolean }[] = [];
  const openResult: NotebookOpenResult = {
    snapshot: makeSnapshot(),
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  };
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') return { open: true };
    if (channel === 'notebook:get-snapshot') return openResult;
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'resources:list') return [];
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      const body = '# Current\n\nOriginal body.\n';
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: 'Current' as never,
        title: 'Current',
        displayTitle: 'Current',
        body,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'original', size: body.length, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'pages:save') {
      const data = payload as { contentPath: string; title: string; body: string; force?: boolean };
      saveCalls.push({
        body: data.body,
        ...(data.force !== undefined ? { force: data.force } : {})
      });
      if (data.force !== true) {
        return { status: 'conflict', conflict: 'modified-note' } satisfies SavePageResult;
      }
      return {
        status: 'saved',
        contentPath: data.contentPath as never,
        basePath: 'Current' as never,
        title: data.title,
        displayTitle: data.title,
        body: data.body,
        baseline: { hash: 'forced', size: data.body.length, mtimeMs: 2, exists: true },
        created: false,
        createdTimestamp: '2026-12-01T10:00:00+00:00',
        updatedTimestamp: '2026-12-27T00:00:00+00:00'
      } satisfies SavePageResult;
    }
    return {};
  });
  window.cartapacio = {
    platform: 'linux',
    appReady: vi.fn(),
    request: request as never,
    cancel: vi.fn(async () => true),
    onEvent: vi.fn((callback: (event: IpcEvent) => void) => {
      listener = callback;
      return () => undefined;
    }),
    resolveClose: vi.fn(),
    onBeforeClose: vi.fn(() => () => undefined),
    onOpenPath: vi.fn(() => () => undefined),
    onOpenPathError: vi.fn(() => () => undefined)
  };
  return {
    request,
    saveCalls,
    emit: (event: IpcEvent) => listener?.(event)
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('external watcher changes and dirty editor safety', () => {
  it('preserves dirty editor content across external changes and presents conflict choices on explicit save', async () => {
    const bridge = installBridge();
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const notebook = useNotebookStore();
    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await flushPromises();
    expect(notebook.openInEdit).toBe(true);
    notebook.bodyDraft = '# Current\n\nUnsaved local draft.\n';
    expect(notebook.dirty).toBe(true);

    bridge.emit({
      type: 'notebook:changed',
      data: { snapshot: makeSnapshot(2) }
    });
    await flushPromises();
    expect(notebook.openInEdit).toBe(true);
    expect(notebook.bodyDraft).toBe('# Current\n\nUnsaved local draft.\n');
    expect(notebook.dirty).toBe(true);
    expect(notebook.conflict).toBeNull();
    expect(notebook.conflictModalOpen).toBe(false);
    expect(
      document.body.querySelector('[role="dialog"][aria-label="Page changed on disk"]')
    ).toBeNull();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await flushPromises();
    expect(bridge.saveCalls).toHaveLength(1);
    expect(bridge.saveCalls[0]?.body).toBe('# Current\n\nUnsaved local draft.\n');
    expect(notebook.conflict).toBe('modified-note');
    expect(notebook.conflictModalOpen).toBe(true);
    expect(notebook.bodyDraft).toBe('# Current\n\nUnsaved local draft.\n');
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Page changed on disk"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('modified outside Cartapacio');
    expect(dialog.textContent).toContain('Overwrite');
    wrapper.unmount();
  });
});
