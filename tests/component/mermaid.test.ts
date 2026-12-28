// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ReadView from '../../src/renderer/src/components/ReadView.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import {
  clearMermaidCache,
  diagramType,
  mermaidRenderStats,
  renderMermaid,
  type MermaidPalette
} from '../../src/renderer/src/read/mermaid';
import type { NotebookOpenResult, NotebookSnapshotDto } from '../../src/core/model/app.js';

function makeSnapshot(activeFeatures = ['tables', 'mermaid']): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-mermaid' as never,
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

const PALETTE: MermaidPalette = {
  foreground: '#202020',
  background: '#ffffff',
  highContrast: false,
  fontFamily: 'system-ui, sans-serif',
  fontSize: 16,
  scale: 1
};

const BODY = `# Diagram

\`\`\`mermaid
flowchart LR
A[Start] --> B[End]
\`\`\`

[After](https://example.com)

\`\`\`Mermaid
graph TD
X{Choice} --> Y((Done))
\`\`\`

\`\`\`javascript
console.log(1)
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
  clearMermaidCache();
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-polarity');
  document.documentElement.removeAttribute('data-high-contrast');
});

describe('Mermaid diagrams capability', () => {
  it('renders fenced mermaid blocks as accessible SVGs while preserving other code and surrounding content', async () => {
    installBridge(() => makeSnapshot());
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.applyCurrentTheme();
    const wrapper = mount(ReadView, { props: { body: BODY, contentPath: 'Current.md' } });
    await settle();
    const article = wrapper.find('article[aria-label="Page content"]');
    const diagrams = article.findAll('.cp-mermaid');
    expect(diagrams).toHaveLength(2);
    expect(diagrams[0]!.attributes('role')).toBe('img');
    expect(diagrams[0]!.attributes('aria-label')).toBe('Mermaid diagram: flowchart');
    expect(diagrams[0]!.find('svg').exists()).toBe(true);
    expect(diagrams[0]!.text()).toContain('Start');
    expect(diagrams[0]!.text()).toContain('End');
    expect(diagrams[1]!.attributes('aria-label')).toBe('Mermaid diagram: graph');
    expect(diagrams[1]!.text()).toContain('Choice');
    expect(diagrams[1]!.text()).toContain('Done');
    expect(article.find('h1').text()).toBe('Diagram');
    expect(article.find('a.cp-link').attributes('href')).toBe('https://example.com');
    const codeBlocks = article.findAll('.cp-code-block');
    expect(codeBlocks).toHaveLength(1);
    expect(codeBlocks[0]!.text()).toContain('console.log(1)');
    expect(article.findAll('.cp-mermaid .cp-code-block')).toHaveLength(0);
    wrapper.unmount();
  });

  it('falls back to literal source with notice for malformed/unsupported/unsafe diagrams without breaking the page', async () => {
    installBridge(() => makeSnapshot());
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.applyCurrentTheme();
    const body = `# Title\n\n\`\`\`mermaid\nnotADiagram\nA --> B\n\`\`\`\n\n\`\`\`mermaid\nflowchart LR\nA["<script>alert(1)</script>"] --> B\n\`\`\`\n\nAfter paragraph with **bold**.\n`;
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const article = wrapper.find('article[aria-label="Page content"]');
    expect(article.findAll('.cp-mermaid')).toHaveLength(1);
    expect(article.find('.cp-mermaid script').exists()).toBe(false);
    expect(article.find('.cp-mermaid').text()).toContain('<script>alert(1)</script>');
    const fallback = article.find('.cp-mermaid-fallback');
    expect(fallback.exists()).toBe(true);
    expect(fallback.find('.cp-code-block').text()).toContain('notADiagram');
    expect(fallback.text()).toContain('Diagram could not be rendered');
    expect(article.find('h1').text()).toBe('Title');
    expect(article.find('p strong').text()).toBe('bold');
    wrapper.unmount();
  });

  it('keeps mermaid blocks as code when the capability is disabled and toggles live', async () => {
    let snapshot = makeSnapshot();
    installBridge(() => snapshot);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.applyCurrentTheme();
    const wrapper = mount(ReadView, {
      props: {
        body: '```mermaid\nflowchart LR\nA --> B\n```\n',
        contentPath: 'Current.md'
      }
    });
    await settle();
    expect(wrapper.findAll('.cp-mermaid')).toHaveLength(1);
    snapshot = makeSnapshot(['tables']);
    notebook.applyExternalSnapshot(snapshot);
    await settle();
    expect(wrapper.findAll('.cp-mermaid')).toHaveLength(0);
    const code = wrapper.find('.cp-code-block');
    expect(code.exists()).toBe(true);
    expect(code.text()).toContain('flowchart LR');
    snapshot = makeSnapshot(['tables', 'mermaid']);
    notebook.applyExternalSnapshot(snapshot);
    await settle();
    expect(wrapper.findAll('.cp-mermaid')).toHaveLength(1);
    wrapper.unmount();
  });

  it('caches by source/palette/font/scale and refreshes on edits, theme, typography, and font changes', async () => {
    installBridge(() => makeSnapshot());
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.applyCurrentTheme();
    const diagram = (label: string): string =>
      `\`\`\`mermaid\nflowchart LR\nA[${label}] --> B[End]\n\`\`\`\n`;
    const wrapper = mount(ReadView, {
      props: { body: diagram('Start'), contentPath: 'Current.md' }
    });
    await settle();
    expect(mermaidRenderStats().renders).toBe(1);
    const keyBefore = wrapper.find('.cp-mermaid').attributes('data-mermaid-key');
    wrapper.unmount();

    const wrapper2 = mount(ReadView, {
      props: { body: diagram('Start'), contentPath: 'Current.md' }
    });
    await settle();
    expect(mermaidRenderStats().renders).toBe(1);
    expect(wrapper2.find('.cp-mermaid').attributes('data-mermaid-key')).toBe(keyBefore);
    await wrapper2.setProps({ body: diagram('Edited') });
    await settle();
    expect(mermaidRenderStats().renders).toBe(2);
    expect(wrapper2.find('.cp-mermaid').text()).toContain('Edited');

    app.setColorTheme('monokai');
    await settle();
    expect(mermaidRenderStats().renders).toBe(3);
    expect(wrapper2.find('.cp-mermaid').attributes('data-mermaid-key')).not.toBe(keyBefore);
    app.handleAppearanceChanged({ dark: false, highContrast: true, textScale: 2 });
    await settle();
    expect(mermaidRenderStats().renders).toBe(4);
    document.documentElement.style.setProperty('--cp-font-ui', 'Fira Sans');
    await settle();
    expect(mermaidRenderStats().renders).toBe(5);
    expect(wrapper2.find('.cp-mermaid').html()).toContain('font-family="Fira Sans"');
    wrapper2.unmount();
  });

  it('supports sequence, class, and state diagrams and rejects invalid sources with stats helpers', () => {
    const sequence = renderMermaid(
      'sequenceDiagram\nparticipant A as Alice\nparticipant B as Bob\nA->>B: Hello\nB-->>A: Hi',
      PALETTE
    );
    expect(sequence.diagram?.svg).toContain('<svg');
    expect(sequence.diagram?.svg).toContain('Alice');
    expect(sequence.diagram?.svg).toContain('Hello');
    expect(sequence.error).toBeNull();
    const cls = renderMermaid('classDiagram\nclass Animal\nAnimal --> Dog', PALETTE);
    expect(cls.diagram?.svg).toContain('Animal');
    const state = renderMermaid('stateDiagram-v2\nstate "Idle" as Idle\nIdle --> Busy', PALETTE);
    expect(state.diagram?.svg).toContain('Idle');
    expect(diagramType('%% comment\n\nflowchart LR\nA-->B')).toBe('flowchart');
    expect(renderMermaid('', PALETTE).error).toContain('empty');
    expect(renderMermaid('pie\n"A": 1', PALETTE).error).toContain('unsupported');
    expect(renderMermaid(`flowchart LR\nA --> ${'x'.repeat(4100)}`, PALETTE).error).toContain(
      'too long'
    );
    expect(clearMermaidCache).toBeTypeOf('function');
  });
});
