// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ReadView from '../../src/renderer/src/components/ReadView.vue';
import NotebookSettingsDialog from '../../src/renderer/src/components/NotebookSettingsDialog.vue';
import App from '../../src/renderer/src/App.vue';
import {
  CAPABILITIES,
  defaultRequestedPreferences,
  featureActive,
  resolveFeatures
} from '../../src/core/features/index';
import { contrastRatio, rgbFromHex } from '../../src/core/theme/index';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useSettingsStore } from '../../src/renderer/src/stores/settings';
import { clearMathCache } from '../../src/renderer/src/read/math';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult
} from '../../src/core/model/app.js';

function makeSnapshot(activeFeatures = ['tables', 'math']): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-math-caps' as never,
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

interface BridgeState {
  body: string;
  calls: { channel: string; payload: unknown }[];
}

function installBridge(
  snapshot: () => NotebookSnapshotDto,
  state: BridgeState = { body: '# Current\n', calls: [] }
) {
  const openResult = (): NotebookOpenResult => ({
    snapshot: snapshot(),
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
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'preferences:load') {
      return { colorTheme: 'automatic', requested: defaultRequestedPreferences().values };
    }
    if (channel === 'links:classify') {
      const data = payload as { destinations: string[] };
      const result: Record<string, unknown> = {};
      for (const destination of data?.destinations ?? []) {
        if (destination.startsWith('https://')) {
          result[destination] = {
            presentation: { kind: 'available' },
            action: { kind: 'open-external', url: destination }
          };
        }
      }
      return result;
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: 'Current',
        displayTitle: 'Current',
        body: state.body,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'h', size: state.body.length, mtimeMs: 1, exists: true }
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

async function settle(): Promise<void> {
  await flushPromises();
  await nextTick();
  await nextTick();
}

function css(): string {
  return readFileSync('src/renderer/src/styles/math.css', 'utf8');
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

describe('LaTeX math capability scenarios', () => {
  it('is enabled by default and its Notebook Settings row inherits the enabled state', async () => {
    const descriptor = CAPABILITIES.find((entry) => entry.id === 'math');
    expect(descriptor).toMatchObject({
      id: 'math',
      label: 'LaTeX Math',
      defaultEnabled: true,
      availability: { kind: 'available' }
    });
    expect(descriptor?.description).toContain('$...$');
    expect(descriptor?.description).toContain('$$...$$');
    expect(featureActive(resolveFeatures(defaultRequestedPreferences()), 'math')).toBe(true);

    const snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    notebook.applySnapshot(snapshot);
    const settings = useSettingsStore();
    await settings.openNotebookSettings();
    const wrapper = mount(NotebookSettingsDialog, { attachTo: document.body });
    await settle();
    const row = Array.from(document.querySelectorAll('.cp-settings-override')).find(
      (element) => element.querySelector('label')?.textContent?.trim() === 'LaTeX Math'
    );
    expect(row).toBeTruthy();
    expect(row?.textContent).toContain('$...$');
    expect(row?.textContent).toContain('$$...$$');
    expect(row?.textContent).toContain('LaTeX Math — Inherits Global Default');
    const input = row?.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(input.checked).toBe(true);
    expect(input.disabled).toBe(false);
    const label = row?.querySelector('label') as HTMLLabelElement;
    expect(label.htmlFor).toBe(input.id);
    expect(input.id).not.toBe('');
    wrapper.unmount();
  });

  it('renders display math as a centered block between paragraphs without dollar delimiters', async () => {
    const snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    useAppStore().applyCurrentTheme();
    const wrapper = mount(ReadView, {
      props: {
        body: 'Before paragraph.\n\n$$\\sum_{i=1}^n i$$\n\nAfter paragraph.\n',
        contentPath: 'Current.md'
      }
    });
    await settle();
    const article = wrapper.find('article[aria-label="Page content"]');
    const children = Array.from(article.element.children);
    expect(children.map((element) => element.tagName)).toEqual(['P', 'DIV', 'P']);
    expect(children[0]?.textContent).toContain('Before paragraph.');
    expect(children[2]?.textContent).toContain('After paragraph.');
    const display = article.find('.cp-math-display');
    expect(display.exists()).toBe(true);
    expect(display.element.tagName).toBe('DIV');
    expect(display.attributes('role')).toBe('math');
    expect(display.attributes('aria-label')).toBe('\\sum_{i=1}^n i');
    expect(display.html()).toContain('katex');
    expect(article.text()).not.toContain('$$');
    expect(article.find('.cp-math-inline').exists()).toBe(false);
    expect(css()).toMatch(
      /\.cp-math-display\s*\{[^}]*display:\s*block;[^}]*text-align:\s*center;/su
    );
    wrapper.unmount();
  });

  it('constrains wide display formulas to the readable width with scrolling rather than clipping', async () => {
    const snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    useAppStore().applyCurrentTheme();
    const wide = `\\sum_{${'i=1 '.repeat(25)}}^{n} \\frac{${'x_i + '.repeat(20)}1}{y}`;
    const wrapper = mount(ReadView, {
      props: { body: `Before\n\n$$${wide}$$\n\nAfter\n`, contentPath: 'Current.md' }
    });
    await settle();
    const display = wrapper.find('.cp-math-display');
    expect(display.exists()).toBe(true);
    expect(display.find('.katex-display').exists()).toBe(true);
    expect(display.attributes('style')).toContain('font-size:');
    const styles = css();
    expect(styles).toMatch(/\.cp-math\s*\{[^}]*max-width:\s*100%;/su);
    expect(styles).toMatch(/\.cp-math-display\s*\{[^}]*width:\s*100%;/su);
    expect(styles).toMatch(/\.cp-math-display\s*\{[^}]*overflow-x:\s*auto;/su);
    wrapper.unmount();
  });

  it('uses a contrasting theme foreground in dark mode for formulas and fallback notices', async () => {
    const snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.setColorTheme('monokai');
    const root = document.documentElement;
    const background = rgbFromHex(root.style.getPropertyValue('--cp-page-bg'))!;
    const foreground = rgbFromHex(root.style.getPropertyValue('--cp-ink'))!;
    expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
    const wrapper = mount(ReadView, {
      props: {
        body: 'Legible $x^2$ and $\\unknowncommand$.\n',
        contentPath: 'Current.md'
      }
    });
    await settle();
    const inline = wrapper.find('.cp-math-inline');
    expect(inline.exists()).toBe(true);
    expect(inline.attributes('data-math-key')).toContain(
      `|${root.style.getPropertyValue('--cp-ink')}|`
    );
    expect(inline.attributes('style')).not.toContain('color:');
    const fallback = wrapper.find('.cp-math-fallback');
    expect(fallback.exists()).toBe(true);
    expect(fallback.text()).toContain('\\unknowncommand');
    expect(css()).toMatch(/\.cp-math\s*\{[^}]*color:\s*inherit;/su);
    wrapper.unmount();
  });

  it('keeps formulas and fallback notices readable in high-contrast mode', async () => {
    const snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.handleAppearanceChanged({ dark: false, highContrast: true, textScale: 1 });
    const root = document.documentElement;
    expect(root.dataset.highContrast).toBe('true');
    expect(root.style.getPropertyValue('--cp-high-contrast')).toBe('1');
    const background = rgbFromHex(root.style.getPropertyValue('--cp-page-bg'))!;
    const ink = rgbFromHex(root.style.getPropertyValue('--cp-ink'))!;
    const secondary = rgbFromHex(root.style.getPropertyValue('--cp-secondary-ink'))!;
    expect(contrastRatio(ink, background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(secondary, background)).toBeGreaterThanOrEqual(4.5);
    const wrapper = mount(ReadView, {
      props: { body: 'Good $x^2$ and bad $\\unknowncommand$.\n', contentPath: 'Current.md' }
    });
    await settle();
    const math = wrapper.find('.cp-math-inline');
    expect(math.exists()).toBe(true);
    expect(math.attributes('data-math-key')).toContain(
      `|${root.style.getPropertyValue('--cp-ink')}|`
    );
    const fallback = wrapper.find('.cp-math-fallback');
    expect(fallback.exists()).toBe(true);
    expect(fallback.find('.cp-math-source').text()).toBe('$\\unknowncommand$');
    expect(fallback.find('.cp-math-notice').text()).toContain('Formula could not be rendered');
    const styles = css();
    expect(styles).toMatch(/\.cp-math-fallback\s*\{[^}]*border:\s*1px dashed var\(--cp-rule/su);
    expect(styles).toMatch(/\.cp-math-notice\s*\{[^}]*color:\s*var\(--cp-secondary-ink/su);
    wrapper.unmount();
  });

  it('scales inline formulas with the surrounding body typography and baseline', async () => {
    const snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.applyCurrentTheme();
    const wrapper = mount(ReadView, {
      props: { body: 'Before $E = mc^2$ after.\n', contentPath: 'Current.md' }
    });
    await settle();
    const root = document.documentElement;
    expect(root.style.getPropertyValue('--cp-body-size')).toBe('16px');
    const inline = wrapper.find('.cp-math-inline');
    expect(inline.element.tagName).toBe('SPAN');
    expect(inline.attributes('style')).toContain('font-size: 16px');
    expect(inline.element.parentElement?.tagName).toBe('P');
    expect(inline.element.parentElement?.textContent).toContain('Before');
    expect(inline.element.parentElement?.textContent).toContain('after.');
    expect(css()).toMatch(/\.cp-math-inline\s*\{[^}]*vertical-align:\s*baseline;/su);

    app.handleAppearanceChanged({ dark: false, highContrast: false, textScale: 1.5 });
    await settle();
    expect(root.style.getPropertyValue('--cp-body-size')).toBe('24px');
    expect(wrapper.find('.cp-math-inline').attributes('style')).toContain('font-size: 24px');
    wrapper.unmount();
  });

  it('scales display formulas from the document display scale and centers them in the column', async () => {
    const snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.applyCurrentTheme();
    const wrapper = mount(ReadView, {
      props: { body: 'Before\n\n$$x^2$$\n\nAfter\n', contentPath: 'Current.md' }
    });
    await settle();
    const display = wrapper.find('.cp-math-display');
    expect(display.attributes('style')).toContain('font-size: 18.4px');
    expect(css()).toMatch(/\.cp-math-display\s*\{[^}]*text-align:\s*center;/su);
    expect(css()).toMatch(/\.cp-math-display\s*\{[^}]*width:\s*100%;/su);

    app.handleAppearanceChanged({ dark: false, highContrast: false, textScale: 2 });
    await settle();
    expect(wrapper.find('.cp-math-display').attributes('style')).toContain('font-size: 36.8px');
    wrapper.unmount();
  });

  it('follows the active named theme foreground and background palette without hard-coded colors', async () => {
    const snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.setColorTheme('gruvbox-dark');
    const root = document.documentElement;
    expect(root.style.getPropertyValue('--cp-page-bg')).toBe('#282828');
    expect(root.style.getPropertyValue('--cp-ink')).toBe('#ebdbb2');
    const wrapper = mount(ReadView, {
      props: { body: 'Theme $x^2$.\n\n$$y^2$$\n', contentPath: 'Current.md' }
    });
    await settle();
    expect(wrapper.find('.cp-math-inline').attributes('data-math-key')).toContain('|#ebdbb2|');
    expect(wrapper.find('.cp-math-display').exists()).toBe(true);
    expect(wrapper.find('.cp-math').attributes('style')).not.toContain('background');
    const styles = css();
    expect(styles).toMatch(/\.cp-math\s*\{[^}]*color:\s*inherit;/su);
    expect(styles).not.toMatch(/#[0-9a-f]{3,6}\b/iu);
    wrapper.unmount();
  });

  it('does not trap keyboard focus on formulas and keeps surrounding links operable', async () => {
    const snapshot = makeSnapshot();
    const state: BridgeState = {
      body: 'Before $x^2$ [Link](https://example.com) after.\n\n$$y^2$$\n',
      calls: []
    };
    const request = installBridge(() => snapshot, state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    useAppStore().applyCurrentTheme();
    const wrapper = mount(ReadView, {
      props: { body: state.body, contentPath: 'Current.md' },
      attachTo: document.body
    });
    await settle();
    const maths = wrapper.findAll('.cp-math');
    expect(maths).toHaveLength(2);
    for (const math of maths) {
      expect(math.attributes('tabindex')).toBeUndefined();
      expect(math.attributes('role')).toBe('math');
      expect((math.element as HTMLElement).tabIndex).toBe(-1);
    }
    const link = wrapper.find('a.cp-link');
    expect(link.exists()).toBe(true);
    expect(link.attributes('href')).toBe('https://example.com');
    expect((link.element as HTMLAnchorElement).tabIndex).toBeGreaterThanOrEqual(0);
    (link.element as HTMLElement).focus();
    expect(document.activeElement).toBe(link.element);
    await link.trigger('click');
    await settle();
    expect(request).toHaveBeenCalledWith(
      'opener:open-external',
      { url: 'https://example.com' },
      undefined
    );
    wrapper.unmount();
  });

  it('keeps malformed formula source in the note and leaves it present in Edit view', async () => {
    const snapshot = makeSnapshot();
    const malformed = 'Before $\\unknowncommand$ after.\n';
    const state: BridgeState = { body: malformed, calls: [] };
    installBridge(() => snapshot, state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const article = wrapper.find('article[aria-label="Page content"]');
    expect(article.exists()).toBe(true);
    expect(article.find('.cp-math-fallback').text()).toContain('\\unknowncommand');
    expect(state.calls.some((call) => call.channel === 'pages:save')).toBe(false);
    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await flushPromises();
    const content = wrapper.find('.cm-content');
    expect(content.exists()).toBe(true);
    expect(content.text()).toContain('$\\unknowncommand$');
    expect(state.calls.some((call) => call.channel === 'pages:save')).toBe(false);
    wrapper.unmount();
  });
});
