// @vitest-environment happy-dom
import { createPinia, setActivePinia } from 'pinia';
import { flushPromises } from '@vue/test-utils';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  NotebookSnapshotDto,
  PageReadResult,
  SavePageResult
} from '../../src/core/model/app.js';
import type { ProductivityOverview } from '../../src/core/productivity/views.js';
import { setLocaleCatalog } from '../../src/renderer/src/i18n/index.js';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook.js';
import { useProductivityStore } from '../../src/renderer/src/stores/productivity.js';

const NOW = '2026-12-27T10:00:00Z';
const completeLayout = {
  inbox: 'Productivity/Inbox.md',
  actions: 'Productivity/Actions.md',
  waiting: 'Productivity/Waiting.md',
  someday: 'Productivity/Someday.md',
  projectsFolder: 'Projects'
};
const emptyLayout = {
  inbox: null,
  actions: null,
  waiting: null,
  someday: null,
  projectsFolder: null
};

function makeSnapshot(
  options: {
    activePlugins?: string[];
    layout?: typeof completeLayout | typeof emptyLayout;
    generation?: number;
  } = {}
): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-productivity' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation: options.generation ?? 1,
    pageCount: 1,
    config: {
      initialPage: null,
      ignoredFolders: [],
      journalFolder: 'Journal',
      pageTemplate: null,
      productivityLayout: { ...(options.layout ?? completeLayout) } as never,
      capabilityOverrides: {},
      pluginOverrides: { productivity: true },
      diagnostics: [],
      activeFeatures: [],
      activePlugins: options.activePlugins ?? ['tasks-explorer', 'journal', 'productivity'],
      capabilityOverrideIds: [],
      pluginOverrideIds: ['productivity']
    },
    pages: [
      {
        basePath: 'Productivity/Inbox' as never,
        contentPath: 'Productivity/Inbox.md' as never,
        name: 'Inbox',
        title: 'Inbox',
        pending: false,
        hasContentFile: true,
        subpages: []
      }
    ]
  };
}

function emptyOverview(): ProductivityOverview {
  return {
    inbox: [],
    nextActions: [],
    projects: [],
    waiting: [],
    scheduled: [],
    someday: [],
    diagnostics: []
  };
}

function inboxPage(body = '# Inbox\n', baselineHash = 'h1'): PageReadResult {
  return {
    kind: 'content',
    contentPath: 'Productivity/Inbox.md' as never,
    basePath: 'Productivity/Inbox' as never,
    title: 'Inbox',
    displayTitle: 'Inbox',
    body,
    created: NOW,
    updated: NOW,
    baseline: { hash: baselineHash, size: body.length, mtimeMs: 1, exists: true }
  };
}

function installBridge(
  handler: (channel: string, payload: unknown, workspaceId?: unknown) => unknown | Promise<unknown>
) {
  const request = vi.fn(async (channel: string, payload?: unknown, workspaceId?: unknown) =>
    handler(channel, payload, workspaceId)
  );
  window.cartapacio = {
    platform: 'linux',
    appReady: vi.fn(),
    request: request as never,
    cancel: vi.fn(async () => true) as never,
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
  setLocaleCatalog(null);
  document.documentElement.lang = 'en';
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('productivity renderer store capture coordination', () => {
  it('captures through an open dirty inbox buffer and preserves local edits', async () => {
    const savedBodies: string[] = [];
    const request = installBridge((channel, payload) => {
      if (channel === 'pages:save') {
        const data = payload as { body: string; title: string; contentPath: string };
        savedBodies.push(data.body);
        return {
          status: 'saved',
          contentPath: data.contentPath as never,
          basePath: 'Productivity/Inbox' as never,
          title: data.title,
          displayTitle: data.title,
          body: data.body,
          baseline: { hash: 'h2', size: data.body.length, mtimeMs: 2, exists: true },
          created: false,
          createdTimestamp: NOW,
          updatedTimestamp: NOW
        } satisfies SavePageResult;
      }
      if (channel === 'productivity:overview') return emptyOverview();
      if (channel === 'recovery:discard') return {};
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const page = inboxPage('# Inbox\n');
    notebook.activeContentPath = 'Productivity/Inbox.md' as never;
    notebook.activeBasePath = 'Productivity/Inbox' as never;
    notebook.activePage = page;
    notebook.openInEdit = true;
    notebook.savedTitle = 'Inbox';
    notebook.titleDraft = 'Inbox';
    notebook.savedBody = '# Inbox\n';
    notebook.bodyDraft = '# Inbox\n\nLocal unsaved edit\n';
    notebook.baseline = { hash: 'h1', size: 10, mtimeMs: 1, exists: true };
    const productivity = useProductivityStore();
    productivity.openCapture();
    expect(await productivity.submitCapture('Captured idea')).toBe(true);
    expect(savedBodies[0]).toContain('Local unsaved edit');
    expect(savedBodies[0]).toContain('- Captured idea');
    expect(notebook.bodyDraft).toContain('Local unsaved edit');
    expect(request).not.toHaveBeenCalledWith(
      'productivity:capture',
      expect.anything(),
      expect.anything()
    );
    expect(productivity.captureOpen).toBe(false);
  });

  it('captures a clean open inbox through the same buffer path', async () => {
    let savedBody = '';
    const request = installBridge((channel, payload) => {
      if (channel === 'pages:save') {
        const data = payload as { body: string; title: string; contentPath: string };
        savedBody = data.body;
        return {
          status: 'saved',
          contentPath: data.contentPath as never,
          basePath: 'Productivity/Inbox' as never,
          title: data.title,
          displayTitle: data.title,
          body: data.body,
          baseline: { hash: 'h2', size: data.body.length, mtimeMs: 2, exists: true },
          created: false,
          createdTimestamp: NOW,
          updatedTimestamp: NOW
        } satisfies SavePageResult;
      }
      if (channel === 'productivity:overview') return emptyOverview();
      if (channel === 'recovery:discard') return {};
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    notebook.activeContentPath = 'Productivity/Inbox.md' as never;
    notebook.activeBasePath = 'Productivity/Inbox' as never;
    notebook.activePage = inboxPage('# Inbox\n');
    notebook.openInEdit = false;
    notebook.savedTitle = 'Inbox';
    notebook.titleDraft = 'Inbox';
    notebook.savedBody = '# Inbox\n';
    notebook.bodyDraft = '# Inbox\n';
    notebook.baseline = { hash: 'h1', size: 10, mtimeMs: 1, exists: true };
    const productivity = useProductivityStore();
    productivity.openCapture();
    expect(await productivity.submitCapture('Clean buffer idea')).toBe(true);
    expect(savedBody).toBe('# Inbox\n- Clean buffer idea\n');
    expect(notebook.savedBody).toBe('# Inbox\n- Clean buffer idea\n');
    expect(notebook.bodyDraft).toBe('# Inbox\n- Clean buffer idea\n');
    expect(notebook.baseline?.hash).toBe('h2');
    expect(productivity.captureOpen).toBe(false);
    expect(productivity.captureError).toBeNull();
    expect(request).not.toHaveBeenCalledWith(
      'productivity:capture',
      expect.anything(),
      expect.anything()
    );
  });

  it('uses the host append when the inbox is closed and supports undo', async () => {
    const snapshot = makeSnapshot();
    const capture = {
      path: 'Productivity/Inbox.md',
      blockStart: 8,
      blockEnd: 27,
      blockText: '- Closed idea',
      baseline: { hash: 'h2', size: 28, mtimeMs: 2, exists: true },
      createdNote: false
    };
    const request = installBridge((channel) => {
      if (channel === 'productivity:capture') return { capture, snapshot };
      if (channel === 'productivity:overview') return emptyOverview();
      if (channel === 'productivity:undo-capture') return { snapshot };
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(snapshot);
    notebook.activeContentPath = 'Other.md' as never;
    const productivity = useProductivityStore();
    productivity.openCapture();
    expect(await productivity.submitCapture('Closed idea')).toBe(true);
    expect(request).toHaveBeenCalledWith(
      'productivity:capture',
      { text: 'Closed idea' },
      'ws-productivity'
    );
    await productivity.undoCapture();
    expect(request).toHaveBeenCalledWith(
      'productivity:undo-capture',
      { capture },
      'ws-productivity'
    );
  });

  it('keeps input and restores buffer on save conflict', async () => {
    installBridge((channel) => {
      if (channel === 'pages:save')
        return { status: 'conflict', conflict: 'modified-note' } satisfies SavePageResult;
      if (channel === 'productivity:overview') return emptyOverview();
      if (channel === 'recovery:discard') return {};
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    notebook.activeContentPath = 'Productivity/Inbox.md' as never;
    notebook.activeBasePath = 'Productivity/Inbox' as never;
    notebook.activePage = inboxPage('# Inbox\n');
    notebook.openInEdit = true;
    notebook.savedTitle = 'Inbox';
    notebook.titleDraft = 'Inbox';
    notebook.savedBody = '# Inbox\n';
    notebook.bodyDraft = '# Inbox\n\nDraft\n';
    notebook.baseline = { hash: 'h1', size: 10, mtimeMs: 1, exists: true };
    const productivity = useProductivityStore();
    productivity.openCapture();
    expect(await productivity.submitCapture('Do not lose me')).toBe(false);
    expect(notebook.bodyDraft).toBe('# Inbox\n\nDraft\n');
    expect(productivity.captureOpen).toBe(true);
    expect(productivity.captureError).not.toBeNull();
  });

  it('offers setup before first capture and resumes the retained text', async () => {
    const incomplete = makeSnapshot({ layout: emptyLayout });
    const complete = makeSnapshot({ layout: completeLayout, generation: 2 });
    const capture = {
      path: 'Productivity/Inbox.md',
      blockStart: 0,
      blockEnd: 10,
      blockText: '- Setup idea',
      baseline: { hash: 'h3', size: 11, mtimeMs: 3, exists: true },
      createdNote: false
    };
    const request = installBridge((channel) => {
      if (channel === 'productivity:save-layout') return { ...complete, changed: true };
      if (channel === 'productivity:capture') return { capture, snapshot: complete };
      if (channel === 'productivity:overview') return emptyOverview();
      if (channel === 'productivity:review-load')
        return { lastCompletedAt: null, inProgress: null };
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(incomplete);
    const productivity = useProductivityStore();
    productivity.openCapture();
    expect(await productivity.submitCapture('Setup idea')).toBe(false);
    expect(productivity.pendingCaptureText).toBe('Setup idea');
    expect(productivity.layoutDialogOpen).toBe(true);
    expect(request).not.toHaveBeenCalledWith(
      'productivity:capture',
      expect.anything(),
      expect.anything()
    );
    expect(await productivity.saveLayout(completeLayout)).toBe(true);
    await flushPromises();
    expect(request).toHaveBeenCalledWith(
      'productivity:save-layout',
      { layout: completeLayout },
      'ws-productivity'
    );
    expect(request).toHaveBeenCalledWith(
      'productivity:capture',
      { text: 'Setup idea' },
      'ws-productivity'
    );
    expect(productivity.captureOpen).toBe(false);
  });
});

describe('productivity renderer gating and review state', () => {
  it('closes the productivity view when the plugin is disabled and exposes no capture without it', async () => {
    installBridge(() => ({}));
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    notebook.openProductivityView();
    expect(notebook.contentView).toBe('productivity');
    expect(productivity.available).toBe(true);
    notebook.applySnapshot(
      makeSnapshot({ activePlugins: ['tasks-explorer', 'journal'], generation: 2 })
    );
    await nextTick();
    expect(notebook.contentView).toBe('content');
    expect(productivity.available).toBe(false);
    productivity.openCapture();
    expect(productivity.captureOpen).toBe(false);
  });

  it('persists resumable review state through the host without touching notes', async () => {
    const saves: unknown[] = [];
    installBridge((channel, payload) => {
      if (channel === 'productivity:review-save') {
        saves.push(payload);
        return (payload as { state: unknown }).state;
      }
      if (channel === 'productivity:review-load') {
        return { lastCompletedAt: null, inProgress: null };
      }
      if (channel === 'productivity:overview') return emptyOverview();
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    await productivity.loadReviewState();
    await productivity.startReview();
    expect(productivity.review.inProgress?.currentSection).toBe('inbox');
    await productivity.completeSection('inbox');
    expect(productivity.review.inProgress?.completedSections).toEqual(['inbox']);
    expect(productivity.review.inProgress?.currentSection).toBe('calendar');
    await productivity.finishCurrentReview();
    expect(productivity.review.lastCompletedAt).not.toBeNull();
    expect(productivity.review.inProgress).toBeNull();
    expect(saves.length).toBeGreaterThanOrEqual(3);
  });
});
