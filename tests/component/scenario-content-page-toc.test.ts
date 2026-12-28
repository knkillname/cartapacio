// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useTocStore } from '../../src/renderer/src/stores/toc';
import { CAPABILITIES, defaultRequestedPreferences } from '../../src/core/features/index.js';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult,
  SavePageResult
} from '../../src/core/model/app.js';

const INITIAL_BODY = `# First

Intro text.

## Second

More text.

### Third

End.
`;

interface State {
  snapshot: NotebookSnapshotDto;
  tocOpen: boolean;
  noSavedState: boolean;
  saved: boolean[];
  body: string;
  requests: { channel: string; payload: unknown }[];
  generation: number;
}

function makeSnapshot(workspaceId: string, rootName: string): NotebookSnapshotDto {
  const pages = [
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
  ];
  return {
    workspaceId: workspaceId as never,
    rootDisplayPath: `/notebook/${workspaceId}`,
    rootName,
    generation: 1,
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
      activeFeatures: ['toc', 'tables'],
      activePlugins: ['tasks-explorer', 'journal'],
      capabilityOverrideIds: [],
      pluginOverrideIds: []
    },
    pages
  };
}

function installBridge(state: State) {
  const openResult = (): NotebookOpenResult => ({
    snapshot: state.snapshot,
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  });
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    state.requests.push({ channel, payload });
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') {
      return state.noSavedState ? {} : { open: state.tocOpen };
    }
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
    if (channel === 'preferences:load')
      return { colorTheme: 'automatic', requested: defaultRequestedPreferences().values };
    if (channel === 'notebook:open-path') {
      state.snapshot = makeSnapshot('ws-two', 'Second Notebook');
      return openResult();
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      const basePath = data.contentPath.replace(/\.md$/u, '');
      const body = data.contentPath === 'Current.md' ? state.body : 'Plain text without headings\n';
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
    if (channel === 'pages:save') {
      const data = payload as { contentPath: string; title: string; body: string };
      state.body = data.body;
      return {
        status: 'saved',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.title,
        displayTitle: data.title || 'Current',
        body: data.body,
        baseline: { hash: 'saved', size: data.body.length, mtimeMs: 2, exists: true },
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
    onEvent: vi.fn(() => () => undefined),
    resolveClose: vi.fn(),
    onBeforeClose: vi.fn(() => () => undefined),
    onOpenPath: vi.fn(() => () => undefined),
    onOpenPathError: vi.fn(() => () => undefined)
  };
  return request;
}

function freshState(overrides: Partial<State> = {}): State {
  return {
    snapshot: makeSnapshot('ws-one', 'Notebook'),
    tocOpen: true,
    noSavedState: false,
    saved: [],
    body: INITIAL_BODY,
    requests: [],
    generation: 1,
    ...overrides
  };
}

async function mountApp(state: State) {
  installBridge(state);
  const wrapper = mount(App, { attachTo: document.body });
  await flushPromises();
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('table of contents visibility and behavior', () => {
  it('defaults Contents visible without saved state and inherits toc enabled by default', async () => {
    const defaultFeatures = CAPABILITIES.filter(
      (descriptor) => descriptor.defaultEnabled && descriptor.availability.kind === 'available'
    ).map((descriptor) => descriptor.id);
    expect(defaultFeatures).toContain('toc');
    const state = freshState({ noSavedState: true, tocOpen: true });
    const wrapper = await mountApp(state);
    const toggle = wrapper.find('button[aria-label="Table of Contents"]');
    expect(toggle.exists()).toBe(true);
    expect(toggle.attributes('aria-pressed')).toBe('true');
    expect(toggle.attributes('title')).toContain('F9');
    const panel = wrapper.find('aside[aria-label="Contents"]');
    expect(panel.exists()).toBe(true);
    expect(panel.findAll('.cp-toc-entry').map((entry) => entry.text().trim())).toEqual([
      'First',
      'Second',
      'Third'
    ]);
    expect(state.saved).toEqual([]);

    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const settingsItem = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Notebook Settings');
    await settingsItem!.trigger('click');
    await flushPromises();
    const settings = document.body.querySelector(
      '[role="dialog"][aria-label="Notebook Settings"]'
    ) as HTMLElement;
    const row = Array.from(settings.querySelectorAll('.cp-row')).find((candidate) =>
      candidate.querySelector('.cp-row-label')?.textContent?.includes('Table of Contents')
    )!;
    expect(row).toBeTruthy();
    expect((row.querySelector('input[role="switch"]') as HTMLInputElement).checked).toBe(true);
    expect(row.parentElement?.textContent).toContain('Table of Contents — Inherits Global Default');
    wrapper.unmount();
  });

  it('keeps Contents out of the Markdown body and renders it only in the right side panel', async () => {
    const state = freshState();
    const wrapper = await mountApp(state);
    const article = wrapper.find('.cp-read-view');
    expect(article.exists()).toBe(true);
    expect(article.find('.cp-toc-panel').exists()).toBe(false);
    expect(article.find('nav[aria-label="Contents"]').exists()).toBe(false);
    expect(article.text()).not.toContain('Contents');
    expect(wrapper.find('main .cp-toc-panel').exists()).toBe(false);

    const contents = wrapper.findAll('aside[aria-label="Contents"]');
    expect(contents).toHaveLength(1);
    expect(contents[0]!.classes()).toContain('cp-contents');
    expect(contents[0]!.find('.cp-toc-panel').exists()).toBe(true);
    const workspace = wrapper.find('.cp-workspace').element;
    expect(workspace.lastElementChild).toBe(contents[0]!.element);
    expect(contents[0]!.element.previousElementSibling?.tagName).toBe('MAIN');
    wrapper.unmount();
  });

  it('navigates from a keyboard-focusable Contents entry to its heading without changing page selection', async () => {
    const state = freshState();
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    const entries = wrapper.findAll('.cp-toc-entry');
    const secondEntry = entries[1]!;
    const heading = wrapper
      .findAll('.cp-read-view [data-heading-ordinal]')
      .find((candidate) => candidate.text().trim() === 'Second')!;
    expect(secondEntry.element.tagName).toBe('BUTTON');
    expect((secondEntry.element as HTMLButtonElement).type).toBe('button');
    expect(secondEntry.attributes('aria-label')).toBe('Second, level 2');
    expect(secondEntry.attributes('tabindex')).toBeUndefined();
    (secondEntry.element as HTMLElement).focus();
    expect(document.activeElement).toBe(secondEntry.element);
    // Native buttons map Return/Space activation to a click.
    (secondEntry.element as HTMLElement).click();
    await flushPromises();
    expect(document.activeElement).toBe(heading.element);
    expect((document.activeElement as HTMLElement).dataset.headingOrdinal).toBe('1');
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(notebook.canGoBack).toBe(false);
    expect(notebook.canGoForward).toBe(false);
    wrapper.unmount();
  });

  it('refreshes Contents entries after editing headings in Edit view and returning to Read view', async () => {
    const state = freshState();
    const wrapper = await mountApp(state);
    expect(wrapper.findAll('.cp-toc-entry').map((entry) => entry.text().trim())).toEqual([
      'First',
      'Second',
      'Third'
    ]);
    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await flushPromises();
    const notebook = useNotebookStore();
    expect(notebook.openInEdit).toBe(true);
    notebook.bodyDraft = '# Renamed Top\n\n## Fresh Section\n';
    await wrapper.find('button[aria-label="Done Editing"]').trigger('click');
    await flushPromises();
    await flushPromises();
    expect(notebook.openInEdit).toBe(false);
    expect(state.body).toContain('# Renamed Top');
    const entries = wrapper.findAll('.cp-toc-entry');
    expect(entries.map((entry) => entry.text().trim())).toEqual(['Renamed Top', 'Fresh Section']);
    const freshHeading = wrapper
      .findAll('.cp-read-view [data-heading-ordinal]')
      .find((candidate) => candidate.text().trim() === 'Fresh Section')!;
    await entries[1]!.trigger('click');
    await flushPromises();
    expect(document.activeElement).toBe(freshHeading.element);
    expect((document.activeElement as HTMLElement).dataset.headingOrdinal).toBe('1');
    wrapper.unmount();
  });

  it('persists expanded Contents visibility across application restarts', async () => {
    const state = freshState({ tocOpen: false });
    const first = await mountApp(state);
    expect(first.find('button[aria-label="Table of Contents"]').attributes('aria-pressed')).toBe(
      'false'
    );
    expect(first.find('aside[aria-label="Contents"]').exists()).toBe(false);
    await first.find('button[aria-label="Table of Contents"]').trigger('click');
    await flushPromises();
    expect(state.tocOpen).toBe(true);
    expect(state.saved).toEqual([true]);
    first.unmount();

    setActivePinia(createPinia());
    document.body.innerHTML = '';
    const second = await mountApp(state);
    expect(second.find('button[aria-label="Table of Contents"]').attributes('aria-pressed')).toBe(
      'true'
    );
    expect(second.find('aside[aria-label="Contents"]').exists()).toBe(true);
    expect(second.findAll('.cp-toc-entry')).toHaveLength(3);
    second.unmount();
  });

  it('shares hidden Contents visibility across notebooks', async () => {
    const state = freshState({ tocOpen: true });
    const wrapper = await mountApp(state);
    await wrapper.find('button[aria-label="Table of Contents"]').trigger('click');
    await flushPromises();
    expect(state.tocOpen).toBe(false);
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(false);

    const notebook = useNotebookStore();
    await notebook.openPath('/notebook/two');
    await flushPromises();
    expect(notebook.snapshot?.workspaceId).toBe('ws-two');
    const toggle = wrapper.find('button[aria-label="Table of Contents"]');
    expect(toggle.exists()).toBe(true);
    expect(toggle.attributes('aria-pressed')).toBe('false');
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(false);
    expect(state.tocOpen).toBe(false);
    wrapper.unmount();
  });

  it('toggles panel visibility without changing capability preferences or overrides', async () => {
    const state = freshState();
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    const beforeFeatures = [...(notebook.snapshot?.config.activeFeatures ?? [])];
    const beforeOverrides = { ...(notebook.snapshot?.config.capabilityOverrides ?? {}) };
    const requestsBefore = state.requests.length;
    await wrapper.find('button[aria-label="Table of Contents"]').trigger('click');
    await flushPromises();
    await wrapper.find('button[aria-label="Table of Contents"]').trigger('click');
    await flushPromises();
    expect(state.saved).toEqual([false, true]);
    expect(state.tocOpen).toBe(true);
    const afterRequests = state.requests.slice(requestsBefore).map((entry) => entry.channel);
    expect(afterRequests).not.toContain('preferences:save');
    expect(afterRequests).not.toContain('config:update');
    expect(notebook.snapshot?.config.activeFeatures).toEqual(beforeFeatures);
    expect(notebook.snapshot?.config.capabilityOverrides).toEqual(beforeOverrides);
    expect(notebook.snapshot?.config.activeFeatures).toContain('toc');
    const toc = useTocStore();
    expect(toc.tocOpen).toBe(true);
    wrapper.unmount();
  });

  it('hides Contents in Resources mode and restores stored visibility on returning to Read', async () => {
    const state = freshState();
    const wrapper = await mountApp(state);
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(true);
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Table of Contents"]').exists()).toBe(false);
    expect(wrapper.find('.cp-resources-view').exists()).toBe(true);
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Table of Contents"]').attributes('aria-pressed')).toBe(
      'true'
    );

    await wrapper.find('button[aria-label="Table of Contents"]').trigger('click');
    await flushPromises();
    expect(state.tocOpen).toBe(false);
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(false);
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Table of Contents"]').attributes('aria-pressed')).toBe(
      'false'
    );
    wrapper.unmount();
  });

  it('keeps a hidden Contents preference hidden across window width changes', async () => {
    const state = freshState({ tocOpen: false });
    const wrapper = await mountApp(state);
    const assertHidden = () => {
      const toggle = wrapper.find('button[aria-label="Table of Contents"]');
      expect(toggle.exists()).toBe(true);
      expect(toggle.attributes('aria-pressed')).toBe('false');
      expect(wrapper.find('aside[aria-label="Contents"]').exists()).toBe(false);
    };
    assertHidden();
    for (const width of [850, 700, 1200]) {
      Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
      window.dispatchEvent(new Event('resize'));
      await flushPromises();
      assertHidden();
    }
    expect(state.saved).toEqual([]);
    expect(state.tocOpen).toBe(false);
    wrapper.unmount();
  });
});
