// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult
} from '../../src/core/model/app.js';

function makeSnapshot(): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-workspace' as never,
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

function installBridge(openDialogError: string | null) {
  const snapshot = makeSnapshot();
  const openResult: NotebookOpenResult = {
    snapshot,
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
    if (channel === 'notebook:open-dialog') {
      if (openDialogError) throw new Error(openDialogError);
      return null;
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      const basePath = data.contentPath.replace(/\.md$/u, '');
      const body = `# ${basePath}\n\nStill open.\n`;
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: basePath as never,
        title: basePath,
        displayTitle: basePath,
        body,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'h', size: body.length, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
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
  document.body.innerHTML = '';
});

describe('workspace open errors', () => {
  it('rejects an unreadable folder with an error toast and keeps the previous notebook', async () => {
    const request = installBridge('EACCES: permission denied');
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const notebook = useNotebookStore();
    const app = useAppStore();
    const before = notebook.snapshot;
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(wrapper.find('[data-base-path="Current"]').attributes('aria-current')).toBe('page');

    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const openItem = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Open Notebook…');
    await openItem!.trigger('click');
    await flushPromises();
    const folderChoice = Array.from(document.body.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Folder…')
    );
    expect(folderChoice).toBeTruthy();
    folderChoice!.click();
    await flushPromises();
    expect(request).toHaveBeenCalledWith('notebook:open-dialog', undefined, undefined);
    expect(app.toasts.at(-1)).toMatchObject({
      message: 'EACCES: permission denied',
      kind: 'error'
    });
    expect(notebook.snapshot).toBe(before);
    expect(notebook.snapshot?.workspaceId).toBe('ws-workspace');
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(wrapper.find('.cp-read-view').text()).toContain('Still open.');
    expect(wrapper.find('[data-base-path="Current"]').attributes('aria-current')).toBe('page');
    wrapper.unmount();
  });
});
