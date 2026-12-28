// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type { LinkResolution } from '../../src/core/links/index.js';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult
} from '../../src/core/model/app.js';

interface State {
  snapshot: NotebookSnapshotDto;
  bodies: Record<string, string>;
  draftPaths: Set<string>;
  classify: Record<string, LinkResolution>;
  requests: { channel: string; payload: unknown }[];
  externalError: string | null;
  assetError: string | null;
  highContrast: boolean;
  saveCalls: string[];
}

function page(basePath: string, subpages: NotebookSnapshotDto['pages'] = []) {
  return {
    basePath: basePath as never,
    contentPath: `${basePath}.md` as never,
    name: basePath.split('/').at(-1)!,
    title: basePath.split('/').at(-1)!,
    pending: false,
    hasContentFile: true,
    subpages
  };
}

function makeSnapshot(): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-links' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation: 1,
    pageCount: 6,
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
    pages: [
      page('Current'),
      page('Other'),
      page('Parent'),
      page('Notes', [page('Notes/A')]),
      page('Projects', [page('Projects/Child')])
    ]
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
    if (channel === 'app:get-appearance') {
      return { dark: false, highContrast: state.highContrast, textScale: 1 };
    }
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') return { open: true };
    if (channel === 'notebook:get-snapshot') return openResult();
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') {
      const data = payload as { pagePath: string; destinations: string[] };
      const result: Record<string, LinkResolution> = {};
      for (const destination of data.destinations) {
        if (state.classify[destination]) result[destination] = state.classify[destination]!;
      }
      return result;
    }
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'resources:list') return [];
    if (channel === 'opener:open-external') {
      if (state.externalError) throw new Error(state.externalError);
      return { opened: true };
    }
    if (channel === 'opener:open-asset') {
      if (state.assetError) throw new Error(state.assetError);
      return { opened: true };
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string; draftTitle?: string };
      const basePath = data.contentPath.replace(/\.md$/u, '');
      if (state.draftPaths.has(data.contentPath)) {
        const title = data.draftTitle?.trim() || basePath;
        return {
          kind: 'draft',
          contentPath: data.contentPath as never,
          basePath: basePath as never,
          title,
          displayTitle: title,
          body: '',
          pending: true,
          draftKind: 'pending',
          baseline: null
        } satisfies PageReadResult;
      }
      const body = state.bodies[data.contentPath] ?? `# ${basePath}\n`;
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
    if (channel === 'pages:save' || channel === 'pages:save-tags') {
      state.saveCalls.push(channel);
      return {};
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
    snapshot: makeSnapshot(),
    bodies: { 'Current.md': '# Current\n' },
    draftPaths: new Set(['Projects.md']),
    classify: {},
    requests: [],
    externalError: null,
    assetError: null,
    highContrast: false,
    saveCalls: [],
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

describe('markdown link activation and feedback', () => {
  it('opens a same-folder .md link in Read view and marks its sidebar row active', async () => {
    const state = freshState({
      bodies: { 'Current.md': '# Current\n\n[Other](other.md)\n', 'Other.md': '# Other\n' },
      classify: {
        'other.md': {
          presentation: { kind: 'available' },
          action: { kind: 'open-page', relativePath: 'Other.md' as never }
        }
      }
    });
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    const link = wrapper
      .findAll('.cp-read-view a.cp-link')
      .find((candidate) => candidate.text() === 'Other')!;
    await link.trigger('click');
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Other.md');
    expect(notebook.openInEdit).toBe(false);
    expect(wrapper.find('.cp-read-view').text()).toContain('Other');
    expect(wrapper.find('[data-base-path="Other"]').attributes('aria-current')).toBe('page');
    wrapper.unmount();
  });

  it('opens a link through nested folders at the notebook root in Read view', async () => {
    const state = freshState({
      bodies: {
        'Current.md': '# Current\n',
        'Notes/A.md': '# A\n\n[Parent](../parent.md)\n',
        'Parent.md': '# Parent\n'
      },
      classify: {
        '../parent.md': {
          presentation: { kind: 'available' },
          action: { kind: 'open-page', relativePath: 'Parent.md' as never }
        }
      }
    });
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    await notebook.openContentPath('Notes/A.md');
    await flushPromises();
    const link = wrapper
      .findAll('.cp-read-view a.cp-link')
      .find((candidate) => candidate.text() === 'Parent')!;
    await link.trigger('click');
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Parent.md');
    expect(notebook.activeBasePath).toBe('Parent');
    expect(notebook.openInEdit).toBe(false);
    expect(wrapper.find('.cp-read-view').text()).toContain('Parent');
    wrapper.unmount();
  });

  it('opens an implicit directory link as an editable draft without creating the page file', async () => {
    const state = freshState({
      bodies: { 'Current.md': '# Current\n\n[Projects](projects.md)\n' },
      draftPaths: new Set(['Projects.md']),
      classify: {
        'projects.md': {
          presentation: { kind: 'broken', reason: 'pending-page' },
          action: { kind: 'open-pending-page', contentPath: 'Projects.md' as never }
        }
      }
    });
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    const link = wrapper
      .findAll('.cp-read-view a.cp-link')
      .find((candidate) => candidate.text() === 'Projects')!;
    expect(link.classes()).toContain('cp-link-broken');
    await link.trigger('click');
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Projects.md');
    expect(notebook.openInEdit).toBe(true);
    expect(notebook.activePage?.kind).toBe('draft');
    expect(notebook.activePage?.kind === 'draft' ? notebook.activePage.pending : null).toBe(true);
    expect(notebook.activePage?.displayTitle).toBe('Projects');
    expect(wrapper.find('section[aria-label="Edit page"]').exists()).toBe(true);
    expect(state.saveCalls).toEqual([]);
    wrapper.unmount();
  });

  it('rejects escaping and missing link targets with toast feedback while keeping the page open', async () => {
    const state = freshState({
      bodies: {
        'Current.md':
          '# Current\n\n[Escape](../outside.md) [Missing](missing.pdf) [Ignored](Archive/old.pdf)\n'
      },
      classify: {
        '../outside.md': {
          presentation: { kind: 'broken', reason: 'escaping' },
          action: { kind: 'show-error' }
        },
        'missing.pdf': {
          presentation: { kind: 'broken', reason: 'missing-asset' },
          action: { kind: 'show-error' }
        },
        'Archive/old.pdf': {
          presentation: { kind: 'broken', reason: 'ignored' },
          action: { kind: 'show-error' }
        }
      }
    });
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    const app = useAppStore();
    const links = wrapper.findAll('.cp-read-view a.cp-link');

    const escape = links.find((candidate) => candidate.text() === 'Escape')!;
    await escape.trigger('click');
    await flushPromises();
    expect(app.toasts.at(-1)).toMatchObject({
      message: 'Link target escapes the notebook',
      kind: 'error'
    });
    expect(notebook.activeContentPath).toBe('Current.md');

    const missing = links.find((candidate) => candidate.text() === 'Missing')!;
    await missing.trigger('click');
    await flushPromises();
    expect(app.toasts.at(-1)).toMatchObject({
      message: 'Link target not found',
      kind: 'error'
    });
    expect(notebook.activeContentPath).toBe('Current.md');

    const ignored = links.find((candidate) => candidate.text() === 'Ignored')!;
    await ignored.trigger('click');
    await flushPromises();
    expect(app.toasts.at(-1)).toMatchObject({
      message: 'Link target is in an ignored folder',
      kind: 'error'
    });
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(
      state.requests.some(
        (entry) => entry.channel === 'opener:open-external' || entry.channel === 'opener:open-asset'
      )
    ).toBe(false);
    expect(state.saveCalls).toEqual([]);
    wrapper.unmount();
  });

  it('shows a toast error when the external link handler fails', async () => {
    const state = freshState({
      bodies: { 'Current.md': '# Current\n\n[Web](https://example.com)\n' },
      classify: {
        'https://example.com': {
          presentation: { kind: 'available' },
          action: { kind: 'open-external', url: 'https://example.com' }
        }
      },
      externalError: 'No application available'
    });
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    const app = useAppStore();
    const link = wrapper
      .findAll('.cp-read-view a.cp-link')
      .find((candidate) => candidate.text() === 'Web')!;
    await link.trigger('click');
    await flushPromises();
    expect(state.requests.some((entry) => entry.channel === 'opener:open-external')).toBe(true);
    expect(app.toasts.at(-1)).toMatchObject({
      message: 'No application available',
      kind: 'error'
    });
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(wrapper.find('.cp-read-view').text()).toContain('Current');
    wrapper.unmount();
  });

  it('shows a toast error when the asset handler fails', async () => {
    const state = freshState({
      bodies: { 'Current.md': '# Current\n\n[Report](assets/report.pdf)\n' },
      classify: {
        'assets/report.pdf': {
          presentation: { kind: 'available' },
          action: { kind: 'open-asset', relativePath: 'assets/report.pdf' as never }
        }
      },
      assetError: 'Could not open assets/report.pdf'
    });
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    const app = useAppStore();
    const link = wrapper
      .findAll('.cp-read-view a.cp-link')
      .find((candidate) => candidate.text() === 'Report')!;
    await link.trigger('click');
    await flushPromises();
    expect(state.requests.some((entry) => entry.channel === 'opener:open-asset')).toBe(true);
    expect(app.toasts.at(-1)).toMatchObject({
      message: 'Could not open assets/report.pdf',
      kind: 'error'
    });
    expect(notebook.activeContentPath).toBe('Current.md');
    wrapper.unmount();
  });

  it('activates a link with a single pointer click and exposes its destination tooltip', async () => {
    const state = freshState({
      bodies: { 'Current.md': '# Current\n\n[Other](other.md "Other page")\n' },
      classify: {
        'other.md': {
          presentation: { kind: 'available' },
          action: { kind: 'open-page', relativePath: 'Other.md' as never }
        }
      }
    });
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    const link = wrapper.find('.cp-read-view a.cp-link');
    expect(link.classes()).toContain('cp-link');
    expect(link.attributes('title')).toBe('other.md');
    expect(link.attributes('aria-label')).toBe('Other — other.md');
    await link.trigger('click', { button: 0, detail: 1 });
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Other.md');
    wrapper.unmount();
  });

  it('activates a focused link without pointer coordinates', async () => {
    const state = freshState({
      bodies: { 'Current.md': '# Current\n\n[Other](other.md)\n' },
      classify: {
        'other.md': {
          presentation: { kind: 'available' },
          action: { kind: 'open-page', relativePath: 'Other.md' as never }
        }
      }
    });
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    const link = wrapper.find('.cp-read-view a.cp-link');
    expect(link.element.tagName).toBe('A');
    expect(link.attributes('href')).toBe('other.md');
    expect(link.attributes('tabindex')).toBeUndefined();
    (link.element as HTMLElement).focus();
    expect(document.activeElement).toBe(link.element);
    // Native anchor activation from Return dispatches a click with detail 0.
    link.element.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 })
    );
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Other.md');
    wrapper.unmount();
  });

  it('shows header Back and Forward controls with standard labels and keyboard shortcuts', async () => {
    const state = freshState({
      bodies: { 'Current.md': '# Current\n', 'Other.md': '# Other\n' }
    });
    const wrapper = await mountApp(state);
    const notebook = useNotebookStore();
    await wrapper.find('[data-base-path="Other"]').trigger('click');
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Other.md');

    let back = wrapper.find('header button[aria-label="Back"]');
    expect(back.exists()).toBe(true);
    expect(back.attributes('title')).toBe('Back');
    const headerLabels = wrapper
      .findAll('header button')
      .map((button) => button.attributes('aria-label'));
    expect(headerLabels.indexOf('Back')).toBeGreaterThanOrEqual(0);
    expect(headerLabels.indexOf('Back')).toBeLessThan(headerLabels.indexOf('New Page'));
    await back.trigger('click');
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Current.md');

    const forward = wrapper.find('header button[aria-label="Forward"]');
    expect(forward.exists()).toBe(true);
    expect(forward.attributes('title')).toBe('Forward');
    await forward.trigger('click');
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Other.md');

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true })
    );
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Current.md');
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true })
    );
    await flushPromises();
    expect(notebook.activeContentPath).toBe('Other.md');
    back = wrapper.find('header button[aria-label="Back"]');
    expect(back.attributes('aria-label')).toBe('Back');
    wrapper.unmount();
  });

  it('distinguishes broken links with a class and accessible description beyond color', async () => {
    const state = freshState({
      bodies: {
        'Current.md': '# Current\n\n[Other](other.md) [Missing](missing.md)\n'
      },
      classify: {
        'other.md': {
          presentation: { kind: 'available' },
          action: { kind: 'open-page', relativePath: 'Other.md' as never }
        },
        'missing.md': {
          presentation: { kind: 'broken', reason: 'missing-page' },
          action: { kind: 'open-missing-page', contentPath: 'missing.md' as never }
        }
      },
      highContrast: true
    });
    const wrapper = await mountApp(state);
    expect(document.documentElement.dataset.highContrast).toBe('true');
    const links = wrapper.findAll('.cp-read-view a.cp-link');
    const available = links.find((candidate) => candidate.text() === 'Other')!;
    const broken = links.find((candidate) => candidate.text() === 'Missing')!;
    expect(available.classes()).toContain('cp-link');
    expect(available.classes()).not.toContain('cp-link-broken');
    expect(available.attributes('title')).toBe('other.md');
    expect(available.attributes('aria-label')).toBe('Other — other.md');
    expect(broken.classes()).toContain('cp-link');
    expect(broken.classes()).toContain('cp-link-broken');
    expect(broken.attributes('title')).toContain('Open draft');
    expect(broken.attributes('title')).toContain('missing.md');
    expect(broken.attributes('aria-label')).toContain('Open draft');
    expect(broken.attributes('aria-label')).toContain('missing.md');
    wrapper.unmount();
  });
});
