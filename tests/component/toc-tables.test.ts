// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useTocStore } from '../../src/renderer/src/stores/toc';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult
} from '../../src/core/model/app.js';

function makeSnapshot(generation = 1, activeFeatures = ['toc', 'tables']): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-toc' as never,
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
      activeFeatures,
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
}

const BODY = `# First

## Second

Paragraph text.

# Duplicate

## Duplicate

\`\`\`md
# Not a heading
\`\`\`

# Third

| Name | Value |
| --- | --- |
| Alpha | \`code\` |
`;

interface State {
  snapshot: NotebookSnapshotDto;
  tocOpen: boolean;
  saved: boolean[];
}

function installBridge(state: State) {
  const openResult = (): NotebookOpenResult => ({
    snapshot: state.snapshot,
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  });
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') return { open: state.tocOpen };
    if (channel === 'app:set-toc-open') {
      const data = payload as { open: boolean };
      state.tocOpen = data.open;
      state.saved.push(data.open);
      return { open: state.tocOpen };
    }
    if (channel === 'notebook:get-snapshot') return openResult();
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'resources:list') return [];
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string; draftTitle?: string };
      const body = data.contentPath === 'Other.md' ? 'Plain text without headings\n' : BODY;
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.contentPath.replace(/\.md$/u, ''),
        displayTitle: data.contentPath.replace(/\.md$/u, ''),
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

describe('table of contents and tables capability', () => {
  it('shows semantically wrapped tables and accessible TOC with duplicate heading navigation, F9 persistence, and transient hiding', async () => {
    const state: State = { snapshot: makeSnapshot(), tocOpen: true, saved: [] };
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const notebook = useNotebookStore();
    const toc = useTocStore();

    // Tables render inside horizontal-scroll wrapper with header/body cells and inline content.
    const tableWrap = wrapper.find('.cp-table-wrap');
    expect(tableWrap.exists()).toBe(true);
    expect(tableWrap.find('table.cp-table').exists()).toBe(true);
    const headers = wrapper.findAll('th').map((cell) => cell.text().trim());
    expect(headers).toEqual(['Name', 'Value']);
    expect(wrapper.find('tbody td').text()).toContain('Alpha');
    expect(wrapper.find('tbody code.cp-inline-code').text()).toBe('code');

    // TOC header toggle and side panel list headings in order excluding code-fence heading.
    const tocButton = wrapper.find('button[aria-label="Table of Contents"]');
    expect(tocButton.exists()).toBe(true);
    expect(tocButton.attributes('title')).toContain('F9');
    expect(tocButton.attributes('aria-pressed')).toBe('true');
    const panel = wrapper.find('aside[aria-label="Contents"]');
    expect(panel.exists()).toBe(true);
    const entries = panel.findAll('.cp-toc-entry');
    expect(entries.map((entry) => entry.text().trim())).toEqual([
      'First',
      'Second',
      'Duplicate',
      'Duplicate',
      'Third'
    ]);
    expect(entries.map((entry) => entry.attributes('aria-label'))).toEqual([
      'First, level 1',
      'Second, level 2',
      'Duplicate, level 1',
      'Duplicate, level 2',
      'Third, level 1'
    ]);
    expect(panel.text()).not.toContain('Not a heading');

    // Activate second duplicate entry -> focuses matching heading ordinal without navigation history.
    const backlinksBefore = notebook.canGoBack;
    await entries[3]!.trigger('click');
    await flushPromises();
    expect((document.activeElement as HTMLElement).dataset.headingOrdinal).toBe('3');
    expect((document.activeElement as HTMLElement).textContent?.trim()).toBe('Duplicate');
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(notebook.canGoBack).toBe(backlinksBefore);

    // F9 toggles panel and persists immediately.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9' }));
    await flushPromises();
    expect(wrapper.find('button[aria-label="Table of Contents"]').attributes('aria-pressed')).toBe(
      'false'
    );
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(false);
    expect(state.tocOpen).toBe(false);
    expect(state.saved).toEqual([false]);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9' }));
    await flushPromises();
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(true);
    expect(state.saved).toEqual([false, true]);

    // Transient hiding: Edit hides toggle/panel, F9 inert, returning Read restores stored visibility.
    await wrapper.find('button[aria-label="Table of Contents"]').trigger('click');
    await flushPromises();
    expect(state.tocOpen).toBe(false);
    await notebook.toggleEditMode();
    await flushPromises();
    expect(wrapper.find('button[aria-label="Table of Contents"]').exists()).toBe(false);
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(false);
    const savedBeforeEditF9 = state.saved.length;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9' }));
    await flushPromises();
    expect(state.saved).toHaveLength(savedBeforeEditF9);
    await notebook.toggleEditMode();
    await flushPromises();
    expect(wrapper.find('button[aria-label="Table of Contents"]').attributes('aria-pressed')).toBe(
      'false'
    );
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(false);

    // Resources and Tasks hide TOC and make F9 inert.
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Table of Contents"]').exists()).toBe(false);
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9' }));
    await flushPromises();
    expect(state.saved).toHaveLength(savedBeforeEditF9);
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Table of Contents"]').exists()).toBe(true);

    await wrapper.find('button[aria-label="Tasks"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Table of Contents"]').exists()).toBe(false);
    await wrapper.find('button[aria-label="Tasks"]').trigger('click');
    await flushPromises();

    // Disabling toc capability hides panel/toggle and makes F9 inert; re-enabling restores preference.
    notebook.applyExternalSnapshot(makeSnapshot(state.snapshot.generation + 1, ['tables']));
    await flushPromises();
    expect(wrapper.find('button[aria-label="Table of Contents"]').exists()).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9' }));
    await flushPromises();
    expect(state.saved).toHaveLength(savedBeforeEditF9);
    notebook.applyExternalSnapshot(makeSnapshot(state.snapshot.generation + 1, ['toc', 'tables']));
    await flushPromises();
    expect(wrapper.find('button[aria-label="Table of Contents"]').exists()).toBe(true);
    expect(toc.tocOpen).toBe(false);

    // Disabling tables capability falls back to plain paragraph text.
    notebook.applyExternalSnapshot(makeSnapshot(state.snapshot.generation + 1, ['toc']));
    await flushPromises();
    expect(wrapper.find('.cp-table-wrap').exists()).toBe(false);
    expect(wrapper.find('.cp-read-view').text()).toContain('| Name | Value |');
    notebook.applyExternalSnapshot(makeSnapshot(state.snapshot.generation + 1, ['toc', 'tables']));
    await flushPromises();
    expect(wrapper.find('.cp-table-wrap').exists()).toBe(true);

    // Opening a page without headings hides toggle/panel; returning restores visibility state.
    await notebook.openContentPath('Other.md');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Table of Contents"]').exists()).toBe(false);
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(false);
    await notebook.openContentPath('Current.md');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Table of Contents"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it('loads persisted toc_open false on startup and restores it when shown', async () => {
    const state: State = { snapshot: makeSnapshot(), tocOpen: false, saved: [] };
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    expect(wrapper.find('button[aria-label="Table of Contents"]').attributes('aria-pressed')).toBe(
      'false'
    );
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(false);
    await wrapper.find('button[aria-label="Table of Contents"]').trigger('click');
    await flushPromises();
    expect(state.tocOpen).toBe(true);
    expect(state.saved).toEqual([true]);
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(true);
    wrapper.unmount();
  });
});
