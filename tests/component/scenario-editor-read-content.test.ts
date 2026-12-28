// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EditView from '../../src/renderer/src/components/EditView.vue';
import ReadView from '../../src/renderer/src/components/ReadView.vue';
import { collectHeadings, parseMarkdown } from '../../src/core/document/index';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type { NotebookOpenResult, NotebookSnapshotDto } from '../../src/core/model/app.js';

function makeSnapshot(activeFeatures = ['tables', 'toc', 'math', 'mermaid']): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-read-content' as never,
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

function installBridge(body: string, activeFeatures = ['tables', 'toc', 'math', 'mermaid']) {
  const request = vi.fn(async (channel: string) => {
    if (channel === 'notebook:get-snapshot') {
      return {
        snapshot: makeSnapshot(activeFeatures),
        opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
        notices: []
      } satisfies NotebookOpenResult;
    }
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'recovery:capture') return { ok: true };
    if (channel === 'recovery:discard') return { ok: true };
    if (channel === 'links:classify') {
      return {
        'other.md': {
          presentation: { kind: 'available' },
          action: { kind: 'open-page', relativePath: 'other.md' }
        },
        'missing.md': {
          presentation: { kind: 'broken', reason: 'missing-page' },
          action: { kind: 'open-missing-page', contentPath: 'Missing.md' }
        },
        'https://example.com': {
          presentation: { kind: 'available' },
          action: { kind: 'open-external', url: 'https://example.com' }
        }
      };
    }
    if (channel === 'pages:read') {
      return {
        kind: 'content',
        contentPath: 'Current.md' as never,
        basePath: 'Current' as never,
        title: 'Current',
        displayTitle: 'Current',
        body,
        created: '2026-01-01T00:00:00Z',
        updated: '2026-01-01T00:00:00Z',
        baseline: { hash: 'h', size: body.length, mtimeMs: 1, exists: true }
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
  return request;
}

const styles = readFileSync(join(process.cwd(), 'src/renderer/src/styles.css'), 'utf8');
const editorStyles = readFileSync(
  join(process.cwd(), 'src/renderer/src/styles/editor.css'),
  'utf8'
);

async function settle(): Promise<void> {
  await flushPromises();
  await flushPromises();
  await nextTick();
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-polarity');
  document.documentElement.removeAttribute('data-high-contrast');
});

describe('read view tables and code treatments', () => {
  it('keeps the raw pipe-table Markdown source in Edit view instead of a table widget', async () => {
    const body = '# Table Page\n\n| Name | Value |\n| --- | --- |\n| Alpha | 42 |\n';
    installBridge(body);
    const notebook = useNotebookStore();
    await notebook.initialize();
    await notebook.toggleEditMode();
    const wrapper = mount(EditView, { attachTo: document.body });
    await settle();
    const content = wrapper.find('.cm-content');
    expect(content.exists()).toBe(true);
    expect(content.text()).toContain('| Name | Value |');
    expect(content.text()).toContain('| --- | --- |');
    expect(content.text()).toContain('| Alpha | 42 |');
    expect(wrapper.find('.cp-table-wrap').exists()).toBe(false);
    expect(wrapper.find('table.cp-table').exists()).toBe(false);
    expect(wrapper.find('.cp-edit-view').exists()).toBe(true);
    wrapper.unmount();
  });

  it('refreshes table semantics and styling with theme and accessibility changes', async () => {
    const body =
      '| Name | Value |\n| :--- | ---: |\n| **Bold** | `code` |\n\nParagraph after table.\n';
    installBridge(body);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.applyCurrentTheme();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const article = wrapper.find('article[aria-label="Page content"]');
    const table = article.find('table.cp-table');
    expect(table.exists()).toBe(true);
    expect(table.findAll('thead th').map((cell) => cell.text().trim())).toEqual(['Name', 'Value']);
    expect(table.findAll('thead th').every((cell) => cell.attributes('scope') === 'col')).toBe(
      true
    );
    expect(table.findAll('tbody td')).toHaveLength(2);
    expect(table.find('tbody strong').text()).toBe('Bold');
    expect(table.find('tbody code.cp-inline-code').text()).toBe('code');
    expect(table.find('tbody td').text()).toContain('Bold');
    expect(article.text()).toContain('Paragraph after table.');
    expect(styles).toMatch(
      /\.cp-table th,\s*\.cp-table td\s*\{[^}]*border:\s*1px solid var\(--cp-rule/u
    );

    const initialRule = document.documentElement.style.getPropertyValue('--cp-rule');
    const initialBg = document.documentElement.style.getPropertyValue('--cp-page-bg');
    app.setColorTheme('monokai');
    await settle();
    expect(document.documentElement.dataset.theme).toBe('monokai');
    expect(document.documentElement.style.getPropertyValue('--cp-page-bg')).toBe('#272822');
    expect(document.documentElement.style.getPropertyValue('--cp-rule')).not.toBe(initialRule);
    expect(document.documentElement.style.getPropertyValue('--cp-page-bg')).not.toBe(initialBg);
    expect(wrapper.find('table.cp-table').exists()).toBe(true);
    expect(wrapper.find('thead th').attributes('scope')).toBe('col');

    app.handleAppearanceChanged({ dark: false, highContrast: true, textScale: 1 });
    await settle();
    expect(document.documentElement.dataset.highContrast).toBe('true');
    expect(document.documentElement.style.getPropertyValue('--cp-high-contrast')).toBe('1');
    expect(document.documentElement.style.getPropertyValue('--cp-page-bg')).toBe('#1e1e1e');
    expect(document.documentElement.style.getPropertyValue('--cp-heading')).toBe(
      document.documentElement.style.getPropertyValue('--cp-ink')
    );
    expect(document.documentElement.style.getPropertyValue('--cp-code-block-surface')).toBe(
      document.documentElement.style.getPropertyValue('--cp-page-bg')
    );
    expect(wrapper.find('.cp-table-wrap').exists()).toBe(true);
    expect(wrapper.find('thead th').attributes('scope')).toBe('col');
    expect(wrapper.findAll('tbody td')).toHaveLength(2);

    app.handleAppearanceChanged({ dark: false, highContrast: false, textScale: 2 });
    await settle();
    expect(document.documentElement.style.getPropertyValue('--cp-body-size')).toBe('32px');
    expect(document.documentElement.style.getPropertyValue('--cp-h1-size')).toBe('56px');
    expect(wrapper.find('table.cp-table').exists()).toBe(true);
    wrapper.unmount();
  });

  it('falls back to plain monospace code for indented untagged and unsupported fences', async () => {
    const body = `    indented code line

\`\`\`
untagged code line
\`\`\`

\`\`\`unknown-language
mystery code
\`\`\`
`;
    installBridge(body);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const blocks = wrapper.findAll('.cp-code-block');
    expect(blocks).toHaveLength(3);
    expect(blocks.map((block) => block.text())).toEqual([
      'indented code line',
      'untagged code line',
      'mystery code'
    ]);
    for (const block of blocks) {
      expect(block.find('[class^="cp-syntax-"]').exists()).toBe(false);
    }
    const text = wrapper.find('article').text();
    expect(text).toContain('indented code line');
    expect(text).not.toMatch(/could not be rendered|unsupported|error/i);
    wrapper.unmount();
  });

  it('renders code spans and blocks with monospace classes and subtle theme surfaces', async () => {
    const body = 'Inline `code span` and\n\n```text\nplain block\n```\n';
    installBridge(body);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    expect(wrapper.find('code.cp-inline-code').text()).toBe('code span');
    expect(wrapper.find('pre.cp-code-block code').text()).toBe('plain block');
    expect(styles).toMatch(
      /\.cp-inline-code,\s*\.cp-code-block\s*\{[^}]*font-family:\s*var\(--cp-font-mono\);[^}]*background:\s*var\(--cp-code-surface/u
    );
    expect(styles).toMatch(/\.cp-code-block\s*\{[^}]*background:\s*var\(--cp-code-block-surface/u);
    expect(styles).toMatch(/\.cp-code-block\s*\{[^}]*overflow-x:\s*auto/u);
    wrapper.unmount();
  });
});

describe('read view block cues and headings', () => {
  it('renders quotes and nested lists with structural styling cues', async () => {
    const body = '> quoted line\n\n- outer\n  - inner\n';
    installBridge(body);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const quote = wrapper.find('blockquote.cp-quote');
    expect(quote.exists()).toBe(true);
    expect(quote.text()).toContain('quoted line');
    const lists = wrapper.findAll('ul.cp-list');
    expect(lists).toHaveLength(2);
    expect(wrapper.findAll('li.cp-list-item')).toHaveLength(2);
    expect(lists[1]!.text()).toContain('inner');
    expect(styles).toMatch(/\.cp-quote\s*\{[^}]*border-left:\s*4px solid var\(--cp-rule/u);
    expect(editorStyles).toMatch(
      /\.cp-read-view ul li::marker,\s*\.cp-read-view ol li::marker\s*\{[^}]*color:\s*var\(--cp-secondary-ink/u
    );
    expect(styles).toMatch(/\.cp-list\s*\{[^}]*padding-left:/u);
    wrapper.unmount();
  });

  it('renders a thematic break as a rule without changing heading offsets or navigation', async () => {
    const body = '# First\n\n---\n\n## Second\n';
    const root = parseMarkdown(body);
    const headings = collectHeadings(root);
    expect(headings.map((heading) => heading.offset)).toEqual([
      body.indexOf('# First'),
      body.indexOf('## Second')
    ]);
    installBridge(body);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const rule = wrapper.find('hr.cp-rule');
    expect(rule.exists()).toBe(true);
    const articleText = wrapper.find('article').text();
    expect(articleText).not.toContain('---');
    expect(wrapper.find('h1').attributes('data-heading-ordinal')).toBe('0');
    expect(wrapper.find('h2').attributes('data-heading-ordinal')).toBe('1');
    expect(wrapper.find('h2').attributes('id')).toBe('heading-1');
    wrapper.unmount();
  });

  it('styles emphasis with non-italic medium weight and secondary ink distinct from strong', async () => {
    const body = '*emphasized* and **strong**\n';
    installBridge(body);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    expect(wrapper.find('em').text()).toBe('emphasized');
    expect(wrapper.find('strong').text()).toBe('strong');
    const emBlock = styles.match(/\.cp-read-view em\s*\{([^}]*)\}/u)?.[1] ?? '';
    const strongBlock = styles.match(/\.cp-read-view strong\s*\{([^}]*)\}/u)?.[1] ?? '';
    expect(emBlock).toContain('font-style: normal');
    expect(emBlock).toContain('font-weight: 500');
    expect(emBlock).toContain('var(--cp-secondary-ink');
    expect(emBlock).not.toMatch(/italic|oblique/u);
    expect(strongBlock).toContain('font-weight: 700');
    wrapper.unmount();
  });

  it('keeps links underlined as a non-color cue with distinct available and broken colors', async () => {
    const body = '[Other](other.md) and [Missing](missing.md)\n';
    installBridge(body);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.applyCurrentTheme();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const links = wrapper.findAll('a.cp-link');
    expect(links).toHaveLength(2);
    const other = links.find((link) => link.text() === 'Other')!;
    const missing = links.find((link) => link.text() === 'Missing')!;
    expect(other.classes()).not.toContain('cp-link-broken');
    expect(missing.classes()).toContain('cp-link-broken');
    const linkColor = document.documentElement.style.getPropertyValue('--cp-link');
    const brokenColor = document.documentElement.style.getPropertyValue('--cp-link-broken');
    expect(linkColor).toMatch(/^#[0-9a-f]{6}$/u);
    expect(brokenColor).toMatch(/^#[0-9a-f]{6}$/u);
    expect(brokenColor).not.toBe(linkColor);
    expect(styles).toMatch(
      /\.cp-read-view a,\s*\.cp-link\s*\{[^}]*color:\s*var\(--cp-link[^}]*text-decoration:\s*underline/u
    );
    expect(styles).toMatch(
      /\.cp-read-view a\.cp-link-broken,\s*\.cp-link-broken\s*\{[^}]*text-decoration:\s*underline wavy/u
    );
    wrapper.unmount();
  });
});

describe('adaptive reading width', () => {
  it('expands for a wide table, resets for narrow content, and cleans up listeners', async () => {
    const body = '| A | B | C |\n| --- | --- | --- |\n| one | two | three |\n';
    installBridge(body);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const article = wrapper.find('article[aria-label="Page content"]').element as HTMLElement;
    Object.defineProperty(article.parentElement!, 'clientWidth', {
      value: 1200,
      configurable: true
    });
    const table = article.querySelector('table.cp-table') as HTMLElement;
    Object.defineProperty(table, 'scrollWidth', { value: 900, configurable: true });
    window.dispatchEvent(new Event('resize'));
    await settle();
    expect(article.classList.contains('cp-read-view--adaptive')).toBe(true);
    expect(article.style.width).toBe('956px');

    Object.defineProperty(table, 'scrollWidth', { value: 400, configurable: true });
    window.dispatchEvent(new Event('resize'));
    await settle();
    expect(article.classList.contains('cp-read-view--adaptive')).toBe(false);
    expect(article.style.width).toBe('');

    wrapper.unmount();
    expect(() => window.dispatchEvent(new Event('resize'))).not.toThrow();
  });
});
