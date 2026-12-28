// @vitest-environment happy-dom
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import ReadView from '../../src/renderer/src/components/ReadView.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { clearMermaidCache } from '../../src/renderer/src/read/mermaid';
import { contrastRatio, rgbFromHex } from '../../src/core/theme/index';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult
} from '../../src/core/model/app.js';

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function makeSnapshot(activeFeatures = ['tables', 'mermaid']): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-mermaid-caps' as never,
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
    if (channel === 'links:classify') return {};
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
  return readFileSync('src/renderer/src/styles/mermaid.css', 'utf8');
}

const DIAGRAM = '```mermaid\nflowchart LR\nA[Start] --> B[End]\n```\n';

function mountReadView(body: string) {
  const snapshot = makeSnapshot();
  installBridge(() => snapshot, { body, calls: [] });
  const notebook = useNotebookStore();
  return notebook.initialize().then(async () => {
    useAppStore().applyCurrentTheme();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    return wrapper;
  });
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
  clearMermaidCache();
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-polarity');
  document.documentElement.removeAttribute('data-high-contrast');
});

describe('Mermaid diagram capability scenarios', () => {
  it('keeps the original fenced Mermaid source visible in Edit view', async () => {
    const snapshot = makeSnapshot();
    const body = `# Diagram\n\n${DIAGRAM}\nParagraph.\n`;
    const state: BridgeState = { body, calls: [] };
    installBridge(() => snapshot, state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    expect(wrapper.find('.cp-mermaid').exists()).toBe(true);

    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await flushPromises();
    const content = wrapper.find('.cm-content');
    expect(content.exists()).toBe(true);
    expect(content.text()).toContain('```mermaid');
    expect(content.text()).toContain('flowchart LR');
    expect(content.text()).toContain('A[Start] --> B[End]');
    expect(content.find('.cp-mermaid').exists()).toBe(false);
    expect(content.find('svg').exists()).toBe(false);
    wrapper.unmount();
  });

  it('fits wide diagrams inside the content area with scaling and horizontal containment', async () => {
    const nodes = Array.from(
      { length: 9 },
      (_, index) => `N${index}[${'Long Diagram Label '.repeat(3)}${index}]`
    ).join(' --> ');
    const body = `\`\`\`mermaid\nflowchart LR\n${nodes}\n\`\`\`\n`;
    const wrapper = await mountReadView(body);
    const diagram = wrapper.find('.cp-mermaid');
    expect(diagram.exists()).toBe(true);
    const svg = diagram.find('svg');
    expect(svg.exists()).toBe(true);
    const viewBox = /viewBox="0 0 (\d+(?:\.\d+)?)/u.exec(svg.html());
    expect(viewBox).toBeTruthy();
    expect(Number(viewBox?.[1])).toBeGreaterThan(600);
    const styles = css();
    expect(styles).toMatch(/\.cp-mermaid\s*\{[^}]*max-width:\s*100%;/su);
    expect(styles).toMatch(/\.cp-mermaid\s*\{[^}]*overflow-x:\s*auto;/su);
    expect(styles).toMatch(/\.cp-mermaid svg\s*\{[^}]*max-width:\s*100%;/su);
    expect(styles).toMatch(/\.cp-mermaid svg\s*\{[^}]*height:\s*auto;/su);
    wrapper.unmount();
  });

  it('renders diagrams without creating image or cache files beside the note', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cartapacio-mermaid-'));
    temps.push(dir);
    const notePath = join(dir, 'Current.md');
    writeFileSync(notePath, `# Current\n\n${DIAGRAM}`);
    const before = readdirSync(dir).sort();

    const snapshot = makeSnapshot();
    snapshot.rootDisplayPath = dir;
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    useAppStore().applyCurrentTheme();
    const wrapper = mount(ReadView, {
      props: { body: readFileSync(notePath, 'utf8'), contentPath: 'Current.md' }
    });
    await settle();
    expect(wrapper.find('.cp-mermaid svg').exists()).toBe(true);
    expect(readdirSync(dir).sort()).toEqual(before);
    expect(readFileSync(notePath, 'utf8')).toContain('```mermaid');
    wrapper.unmount();
  });

  it('uses contrasting dark-mode colors for diagram text, lines, and background', async () => {
    const snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.handleAppearanceChanged({ dark: true, highContrast: false, textScale: 1 });
    const root = document.documentElement;
    const background = root.style.getPropertyValue('--cp-page-bg');
    const foreground = root.style.getPropertyValue('--cp-ink');
    expect(contrastRatio(rgbFromHex(foreground)!, rgbFromHex(background)!)).toBeGreaterThanOrEqual(
      4.5
    );
    const wrapper = mount(ReadView, { props: { body: DIAGRAM, contentPath: 'Current.md' } });
    await settle();
    const html = wrapper.find('.cp-mermaid').html();
    expect(wrapper.find('.cp-mermaid svg').exists()).toBe(true);
    expect(html).toContain(`fill="${background}"`);
    expect(html).toContain(`fill="${foreground}"`);
    expect(html).toContain(`stroke="${foreground}"`);
    wrapper.unmount();
  });

  it('keeps high-contrast diagram labels, edges, and fallback notices distinguishable', async () => {
    const snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.handleAppearanceChanged({ dark: false, highContrast: true, textScale: 1 });
    const root = document.documentElement;
    expect(root.dataset.highContrast).toBe('true');
    const background = rgbFromHex(root.style.getPropertyValue('--cp-page-bg'))!;
    const foreground = rgbFromHex(root.style.getPropertyValue('--cp-ink'))!;
    const secondary = rgbFromHex(root.style.getPropertyValue('--cp-secondary-ink'))!;
    expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(secondary, background)).toBeGreaterThanOrEqual(4.5);
    const body = `${DIAGRAM}\n\`\`\`mermaid\nnotADiagram\nA --> B\n\`\`\`\n`;
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const svg = wrapper.find('.cp-mermaid svg');
    expect(svg.exists()).toBe(true);
    expect(svg.html()).toContain('stroke-width="2"');
    const fallback = wrapper.find('.cp-mermaid-fallback');
    expect(fallback.exists()).toBe(true);
    expect(fallback.attributes('role')).toBe('note');
    expect(fallback.text()).toContain('Diagram could not be rendered');
    expect(fallback.find('.cp-code-block').text()).toContain('notADiagram');
    wrapper.unmount();
  });

  it('matches the active named theme page background and semantic foreground palette', async () => {
    const snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.setColorTheme('monokai');
    const root = document.documentElement;
    expect(root.style.getPropertyValue('--cp-page-bg')).toBe('#272822');
    expect(root.style.getPropertyValue('--cp-ink')).toBe('#f8f8f2');
    const wrapper = mount(ReadView, { props: { body: DIAGRAM, contentPath: 'Current.md' } });
    await settle();
    const diagram = wrapper.find('.cp-mermaid');
    expect(diagram.attributes('data-mermaid-key')).toContain('|#f8f8f2|#272822|');
    const html = diagram.html();
    expect(html).toContain('fill="#272822"');
    expect(html).toContain('fill="#f8f8f2"');
    expect(html).toContain('stroke="#f8f8f2"');
    const styles = css();
    expect(styles).toMatch(/\.cp-mermaid\s*\{[^}]*background:\s*var\(--cp-page-bg/su);
    expect(styles).toMatch(/\.cp-mermaid\s*\{[^}]*color:\s*var\(--cp-ink/su);
    wrapper.unmount();
  });

  it('does not trap keyboard focus on diagrams while surrounding links remain operable', async () => {
    const snapshot = makeSnapshot();
    const body = `Before [After](https://example.com)\n\n${DIAGRAM}\nText after.\n`;
    installBridge(() => snapshot, { body, calls: [] });
    const notebook = useNotebookStore();
    await notebook.initialize();
    useAppStore().applyCurrentTheme();
    const wrapper = mount(ReadView, {
      props: { body, contentPath: 'Current.md' },
      attachTo: document.body
    });
    await settle();
    const diagram = wrapper.find('.cp-mermaid');
    expect(diagram.exists()).toBe(true);
    expect(diagram.attributes('tabindex')).toBeUndefined();
    expect(diagram.attributes('role')).toBe('img');
    expect((diagram.element as HTMLElement).tabIndex).toBe(-1);
    expect(diagram.attributes('aria-label')).toBe('Mermaid diagram: flowchart');
    const link = wrapper.find('a.cp-link');
    expect(link.exists()).toBe(true);
    expect((link.element as HTMLAnchorElement).tabIndex).toBeGreaterThanOrEqual(0);
    (link.element as HTMLElement).focus();
    expect(document.activeElement).toBe(link.element);
    expect(wrapper.find('h1').exists()).toBe(false);
    wrapper.unmount();
  });

  it('falls back to the original code block and notice for unsupported diagram types', async () => {
    const body = `# Supported\n\n${DIAGRAM}\n\`\`\`mermaid\npie\n"A": 1\n\`\`\`\n\nAfter paragraph.\n`;
    const wrapper = await mountReadView(body);
    const article = wrapper.find('article[aria-label="Page content"]');
    expect(article.findAll('.cp-mermaid')).toHaveLength(1);
    const fallback = article.find('.cp-mermaid-fallback');
    expect(fallback.exists()).toBe(true);
    expect(fallback.attributes('role')).toBe('note');
    const code = fallback.find('.cp-code-block');
    expect(code.text()).toContain('```mermaid');
    expect(code.text()).toContain('pie');
    expect(code.text()).toContain('"A": 1');
    expect(fallback.text()).toContain('Diagram could not be rendered');
    expect(article.find('h1').text()).toBe('Supported');
    expect(article.text()).toContain('After paragraph.');
    wrapper.unmount();
  });

  it('keeps malformed Mermaid fallback source in the note and in Edit view', async () => {
    const snapshot = makeSnapshot();
    const body = 'Before\n\n```mermaid\ninvalidDiagram\nA --> B\n```\n';
    const state: BridgeState = { body, calls: [] };
    installBridge(() => snapshot, state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const fallback = wrapper.find('.cp-mermaid-fallback');
    expect(fallback.exists()).toBe(true);
    expect(fallback.text()).toContain('invalidDiagram');
    expect(fallback.text()).toContain('Diagram could not be rendered');
    expect(state.calls.some((call) => call.channel === 'pages:save')).toBe(false);

    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await flushPromises();
    const content = wrapper.find('.cm-content');
    expect(content.text()).toContain('```mermaid');
    expect(content.text()).toContain('invalidDiagram');
    expect(state.calls.some((call) => call.channel === 'pages:save')).toBe(false);
    wrapper.unmount();
  });
});
