// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ReadView from '../../src/renderer/src/components/ReadView.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { clearMathCache, mathCacheKey, mathRenderStats } from '../../src/renderer/src/read/math';
import type { NotebookOpenResult, NotebookSnapshotDto } from '../../src/core/model/app.js';

function makeSnapshot(activeFeatures = ['tables', 'math']): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-math' as never,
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
      }
    ]
  };
}

function installBridge(snapshot: () => NotebookSnapshotDto) {
  const openResult = (): NotebookOpenResult => ({
    snapshot: snapshot(),
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  });
  const request = vi.fn(async (channel: string) => {
    if (channel === 'notebook:get-snapshot') return openResult();
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'pages:read') {
      return {
        kind: 'content',
        contentPath: 'Current.md' as never,
        basePath: 'Current' as never,
        title: 'Current',
        displayTitle: 'Current',
        body: '# Current\n',
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'h', size: 10, mtimeMs: 1, exists: true }
      };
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
}

const BODY = `Before $a^2 + b^2 = c^2$ after [Link](https://example.com).

$$\\int_0^1 x^2 dx$$

Inline code \`$not math$\` and escaped \\$5.

\`\`\`md
$$block code math$$
\`\`\`
`;

async function settle(): Promise<void> {
  await flushPromises();
  await nextTick();
  await nextTick();
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
  clearMathCache();
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-polarity');
  document.documentElement.removeAttribute('data-high-contrast');
});

describe('LaTeX math capability rendering', () => {
  it('renders accessible inline and display formulas while keeping code, escapes, and surrounding links intact', async () => {
    installBridge(() => makeSnapshot());
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.applyCurrentTheme();
    const wrapper = mount(ReadView, { props: { body: BODY, contentPath: 'Current.md' } });
    await settle();
    const article = wrapper.find('article[aria-label="Page content"]');
    const inline = article.find('.cp-math-inline');
    expect(inline.exists()).toBe(true);
    expect(inline.attributes('role')).toBe('math');
    expect(inline.attributes('aria-label')).toBe('a^2 + b^2 = c^2');
    expect(inline.html()).toContain('katex');
    expect(inline.html()).toContain('<math');
    const display = article.find('.cp-math-display');
    expect(display.exists()).toBe(true);
    expect(display.attributes('role')).toBe('math');
    expect(display.attributes('aria-label')).toBe('\\int_0^1 x^2 dx');
    expect(display.html()).toContain('katex');
    expect(article.findAll('.cp-math')).toHaveLength(2);
    expect(article.text()).toContain('Before');
    expect(article.text()).toContain('after');
    expect(article.text()).not.toContain('$a^2 + b^2 = c^2$');
    expect(article.text()).not.toContain('$$\\int_0^1 x^2 dx$$');
    const link = article.find('a.cp-link');
    expect(link.exists()).toBe(true);
    expect(link.attributes('href')).toBe('https://example.com');
    expect(article.find('code.cp-inline-code').text()).toBe('$not math$');
    expect(article.find('code.cp-inline-code .cp-math').exists()).toBe(false);
    expect(article.find('.cp-code-block').text()).toContain('$$block code math$$');
    expect(article.find('.cp-code-block .cp-math').exists()).toBe(false);
    expect(article.text()).toContain('$5');
    wrapper.unmount();
  });

  it('falls back with literal source and notice for malformed or unsafe formulas without breaking the page', async () => {
    installBridge(() => makeSnapshot());
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.applyCurrentTheme();
    const body = `Before $\\unknowncommand$ after.\n\n$$\n\\badcommand\n$$\n\nDanger $\\href{javascript:alert(1)}{x}$ and $<img src=x onerror=alert(1)>$.\n\nStill rendered **bold**.\n`;
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const article = wrapper.find('article[aria-label="Page content"]');
    const fallbacks = article.findAll('.cp-math-fallback');
    expect(fallbacks.length).toBeGreaterThanOrEqual(2);
    expect(article.text()).toContain('Before');
    expect(article.text()).toContain('after');
    expect(article.text()).toContain('\\unknowncommand');
    expect(article.text()).toContain('Formula could not be rendered');
    expect(article.find('strong').text()).toBe('bold');
    expect(article.find('a[href^="javascript"]').exists()).toBe(false);
    expect(article.find('img').exists()).toBe(false);
    wrapper.unmount();
  });

  it('reuses cache by key and refreshes on edited TeX, theme, typography scale, and capability toggle', async () => {
    let snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.applyCurrentTheme();
    const wrapper = mount(ReadView, {
      props: { body: 'Formula $x^2$ here\n\n$$y^2$$', contentPath: 'Current.md' }
    });
    await settle();
    console.log(
      'DEBUG',
      mathRenderStats(),
      wrapper.findAll('.cp-math').map((m) => m.attributes('data-math-key'))
    );
    expect(mathRenderStats().renders).toBe(2);
    const keyBefore = wrapper.find('.cp-math-inline').attributes('data-math-key');
    wrapper.unmount();

    // Same formula + same theme/scale uses cache.
    const wrapper2 = mount(ReadView, {
      props: { body: 'Formula $x^2$ here again\n\n$$y^2$$', contentPath: 'Current.md' }
    });
    await settle();
    expect(mathRenderStats().renders).toBe(2);
    expect(wrapper2.find('.cp-math-inline').attributes('data-math-key')).toBe(keyBefore);

    // Edited TeX renders fresh.
    await wrapper2.setProps({ body: 'Formula $x^3$ here\n\n$$y^2$$' });
    await settle();
    expect(mathRenderStats().renders).toBe(3);
    expect(wrapper2.find('.cp-math-inline').attributes('aria-label')).toBe('x^3');

    // Theme change renders fresh with new theme foreground key.
    app.setColorTheme('monokai');
    await settle();
    expect(mathRenderStats().renders).toBe(5);
    const keyAfterTheme = wrapper2.find('.cp-math-inline').attributes('data-math-key');
    expect(keyAfterTheme).not.toBe(keyBefore);
    expect(document.documentElement.dataset.theme).toBe('monokai');

    // Typography text scale change renders fresh and updates inline font size.
    app.handleAppearanceChanged({ dark: false, highContrast: false, textScale: 2 });
    await settle();
    expect(mathRenderStats().renders).toBe(7);
    const inline = wrapper2.find('.cp-math-inline');
    expect(inline.attributes('style')).toContain('font-size: 32px');
    expect(inline.attributes('data-math-key')).not.toBe(keyAfterTheme);

    // Disabling math capability renders literal source without math elements; re-enabling typesets.
    snapshot = makeSnapshot(['tables']);
    notebook.applyExternalSnapshot(snapshot);
    await settle();
    expect(wrapper2.findAll('.cp-math')).toHaveLength(0);
    expect(wrapper2.find('article').text()).toContain('$x^3$');
    expect(wrapper2.find('article').text()).toContain('$$y^2$$');
    snapshot = makeSnapshot(['tables', 'math']);
    notebook.applyExternalSnapshot(snapshot);
    await settle();
    expect(wrapper2.findAll('.cp-math')).toHaveLength(2);
    expect(wrapper2.find('.cp-math-inline').attributes('aria-label')).toBe('x^3');
    expect(mathCacheKey('x^3', false, '#ffffff', 32, 1)).toContain('inline|x^3|#ffffff|32|1');
    wrapper2.unmount();
  });
});
