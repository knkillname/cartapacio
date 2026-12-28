// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EditView from '../../src/renderer/src/components/EditView.vue';
import { createMarkdownEditor } from '../../src/renderer/src/editor/codemirror';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult
} from '../../src/core/model/app.js';

const editorStyles = readFileSync(
  join(process.cwd(), 'src/renderer/src/styles/editor.css'),
  'utf8'
);

const EDIT_BODY = `# Heading

**bold** *em* \`code\` [Good](Good.md) [Bad](Missing.md) [Web](https://example.com)

> quote

- item
- [ ] task

---

\`\`\`ts
const answer = 42; // note
\`\`\`
`;

function makeSnapshot(): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-edit-source' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation: 1,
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
      },
      {
        basePath: 'Good' as never,
        contentPath: 'Good.md' as never,
        name: 'Good',
        title: 'Good',
        pending: false,
        hasContentFile: true,
        subpages: []
      }
    ]
  };
}

interface BridgeState {
  openedExternal: string[];
  saved: unknown[];
}

function installBridge(state: BridgeState = { openedExternal: [], saved: [] }) {
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'notebook:get-snapshot') {
      return {
        snapshot: makeSnapshot(),
        opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
        notices: []
      } satisfies NotebookOpenResult;
    }
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'recovery:capture') return { ok: true };
    if (channel === 'recovery:discard') return { ok: true };
    if (channel === 'opener:open-external') {
      state.openedExternal.push((payload as { url: string }).url);
      return { opened: true };
    }
    if (channel === 'opener:open-asset') return { opened: true };
    if (channel === 'links:classify') {
      const data = payload as { destinations: string[] };
      const result: Record<string, unknown> = {};
      for (const destination of data.destinations) {
        if (destination === 'Good.md') {
          result[destination] = {
            presentation: { kind: 'available' },
            action: { kind: 'open-page', relativePath: 'Good.md' }
          };
        } else if (destination === 'Missing.md') {
          result[destination] = {
            presentation: { kind: 'broken', reason: 'missing-page' },
            action: { kind: 'open-missing-page', contentPath: 'Missing.md' }
          };
        } else if (destination === 'https://example.com') {
          result[destination] = {
            presentation: { kind: 'available' },
            action: { kind: 'open-external', url: 'https://example.com' }
          };
        }
      }
      return result;
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      const body = data.contentPath === 'Good.md' ? '# Good\n' : EDIT_BODY;
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.contentPath.replace(/\.md$/u, ''),
        displayTitle: data.contentPath.replace(/\.md$/u, ''),
        body,
        created: '2026-01-01T00:00:00Z',
        updated: '2026-01-01T00:00:00Z',
        baseline: { hash: 'h', size: body.length, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'pages:save') {
      state.saved.push(payload);
      const data = payload as { contentPath: string; title: string; body: string };
      return {
        status: 'saved',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.title,
        displayTitle: data.title,
        body: data.body,
        baseline: { hash: 'h2', size: data.body.length, mtimeMs: 2, exists: true },
        created: false,
        createdTimestamp: '2026-01-01T00:00:00Z',
        updatedTimestamp: '2026-01-02T00:00:00Z'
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

function createEditor(body: string) {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  return createMarkdownEditor(parent, body, () => undefined, { linkStates: {} });
}

async function settle(): Promise<void> {
  await flushPromises();
  await flushPromises();
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-polarity');
  document.documentElement.removeAttribute('data-high-contrast');
});

describe('Edit view raw CommonMark source styling', () => {
  it('keeps headings at body text size while styling all six levels and subdued markers', () => {
    const body = '# One\n\n## Two\n\n### Three\n\n#### Four\n\n##### Five\n\n###### Six\n\nBody\n';
    const handle = createEditor(body);
    expect(handle.getValue()).toBe(body);
    const content = handle.view.contentDOM;
    for (let level = 1; level <= 6; level += 1) {
      const line = content.querySelector(`.cm-line.cp-source-heading-${level}`);
      expect(line, `heading ${level}`).toBeTruthy();
      expect(line!.querySelector('.cp-source-markup')?.textContent).toContain('#');
    }
    expect(content.textContent).toContain('# One');
    expect(editorStyles).toMatch(/\.cp-editor-host \.cm-line\s*\{[^}]*font-size:\s*1em;/u);
    const headingRules = Array.from(
      editorStyles.matchAll(/\.cm-line\.cp-source-heading-[1-6][^{]*\{([^}]*)\}/gu)
    ).map((match) => match[1] ?? '');
    expect(headingRules).toHaveLength(3);
    for (const rule of headingRules) {
      expect(rule).not.toContain('font-size');
      expect(rule).toMatch(/color:\s*var\(--cp-heading/u);
      expect(rule).toMatch(/font-weight:\s*(?:500|600|700)/u);
    }
    handle.destroy();
  });

  it('styles Edit emphasis with normal font-style, medium weight, and secondary ink', () => {
    const body = '*em* and **strong**\n';
    const handle = createEditor(body);
    expect(handle.getValue()).toBe(body);
    const content = handle.view.contentDOM;
    expect(content.querySelector('.cp-source-emphasis')?.textContent).toBe('em');
    expect(content.querySelector('.cp-source-strong')?.textContent).toBe('strong');
    const emphasisRule = editorStyles.match(/\.cp-source-emphasis\s*\{([^}]*)\}/u)?.[1] ?? '';
    expect(emphasisRule).toContain('font-style: normal');
    expect(emphasisRule).toContain('font-weight: 500');
    expect(emphasisRule).toContain('var(--cp-secondary-ink');
    expect(emphasisRule).not.toMatch(/italic|oblique/u);
    const strongRule = editorStyles.match(/\.cp-source-strong\s*\{([^}]*)\}/u)?.[1] ?? '';
    expect(strongRule).toContain('font-weight: 700');
    handle.destroy();
  });

  it('falls back cleanly for inline code, indented blocks, and unsupported fenced code in Edit view', () => {
    const body =
      'Inline `code` here\n\n    indented line\n\n```\nuntagged line\n```\n\n```unknownlang\nmystery line\n```\n';
    const handle = createEditor(body);
    expect(handle.getValue()).toBe(body);
    const content = handle.view.contentDOM;
    expect(content.querySelector('.cp-source-code-span')?.textContent).toBe('code');
    expect(content.querySelectorAll('.cm-line.cp-source-code-block').length).toBeGreaterThanOrEqual(
      5
    );
    expect(content.querySelector('[class*="cp-source-syntax-"]')).toBeNull();
    expect(content.textContent).toContain('indented line');
    expect(content.textContent).toContain('mystery line');
    expect(content.textContent).not.toMatch(/error|unsupported/i);
    handle.destroy();
  });

  it('preserves exact code characters for selection and copy in Edit view', () => {
    const codeSource = 'const answer = 42; // note';
    const body = `Before \`inline code\`\n\n\`\`\`ts\n${codeSource}\n\`\`\`\n\nAfter\n`;
    const handle = createEditor(body);
    expect(handle.getValue()).toBe(body);
    const content = handle.view.contentDOM;
    expect(content.querySelector('.cp-source-code-span')?.textContent).toBe('inline code');
    const codeLine = Array.from(content.querySelectorAll('.cm-line.cp-source-code-block')).find(
      (line) => line.textContent?.includes('answer')
    );
    expect(codeLine?.textContent).toBe(codeSource);
    const start = body.indexOf(codeSource);
    const end = start + codeSource.length;
    handle.view.dispatch({ selection: { anchor: start, head: end } });
    expect(handle.view.state.sliceDoc(start, end)).toBe(codeSource);
    expect(handle.view.state.selection.main.from).toBe(start);
    expect(handle.view.state.selection.main.to).toBe(end);
    expect(handle.getValue()).toBe(body);
    handle.destroy();
  });
});

describe('Edit view link activation and accessibility settings', () => {
  it('keeps normal link clicks in Edit view without navigating away', async () => {
    const state: BridgeState = { openedExternal: [], saved: [] };
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    await notebook.toggleEditMode();
    const app = useAppStore();
    app.applyCurrentTheme();
    const wrapper = mount(EditView, { attachTo: document.body });
    await settle();
    const content = wrapper.find('.cm-content');
    const linkLabels = content.findAll('.cp-source-link-label');
    expect(linkLabels.map((node) => node.text())).toEqual(['Good', 'Bad', 'Web']);
    const good = linkLabels.find((node) => node.text() === 'Good')!;
    try {
      good.element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    } catch {
      // happy-dom reports CodeMirror's selection observer update while dispatching mousedown.
    }
    await settle();
    expect(state.openedExternal).toEqual([]);
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(notebook.openInEdit).toBe(true);
    expect(wrapper.find('.cp-edit-view').exists()).toBe(true);
    expect(wrapper.find('.cm-content').exists()).toBe(true);
    expect(wrapper.find('.cm-content').text()).toContain('[Good](Good.md)');
    wrapper.unmount();
  });

  it('retains non-color Edit view cues in high contrast mode', async () => {
    const state: BridgeState = { openedExternal: [], saved: [] };
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    await notebook.toggleEditMode();
    const app = useAppStore();
    app.setColorTheme('monokai');
    app.handleAppearanceChanged({ dark: false, highContrast: true, textScale: 1 });
    const wrapper = mount(EditView, { attachTo: document.body });
    await settle();
    expect(document.documentElement.dataset.highContrast).toBe('true');
    expect(document.documentElement.style.getPropertyValue('--cp-high-contrast')).toBe('1');
    expect(document.documentElement.style.getPropertyValue('--cp-heading')).toBe(
      document.documentElement.style.getPropertyValue('--cp-ink')
    );
    const content = wrapper.find('.cm-content');
    expect(content.find('.cm-line.cp-source-heading-1').exists()).toBe(true);
    expect(content.find('.cp-source-markup').exists()).toBe(true);
    expect(content.find('.cp-source-strong').text()).toBe('bold');
    expect(content.find('.cp-source-emphasis').text()).toBe('em');
    expect(content.find('.cp-source-link-label').exists()).toBe(true);
    expect(content.find('.cp-source-code-span').exists()).toBe(true);
    expect(content.find('.cp-source-syntax-keyword').exists()).toBe(true);
    expect(editorStyles).toMatch(
      /:root\[data-high-contrast='true'\] \.cp-source-code-span,\s*:root\[data-high-contrast='true'\] \.cm-line\.cp-source-code-block\s*\{[^}]*background:\s*transparent;[^}]*border:\s*1px solid var\(--cp-rule\)/u
    );
    expect(editorStyles).toMatch(/\.cp-source-strong\s*\{[^}]*font-weight:\s*700/u);
    expect(editorStyles).toMatch(/\.cp-source-emphasis\s*\{[^}]*font-weight:\s*500/u);
    expect(editorStyles).toMatch(/\.cp-source-link-label\s*\{[^}]*text-decoration:\s*underline/u);
    expect(editorStyles).toMatch(/\.cp-source-syntax-keyword\s*\{[^}]*font-weight:\s*600/u);
    wrapper.unmount();
  });

  it('preserves cursor and buffer when monospace font and text scale settings change', () => {
    const handle = createEditor('hello world');
    const contentDOM = handle.view.contentDOM;
    const lineElement = handle.view.dom;
    handle.view.dispatch({ changes: { from: 5, insert: '!' }, selection: { anchor: 6 } });
    expect(handle.getValue()).toBe('hello! world');
    const app = useAppStore();
    app.setColorTheme('monokai');
    app.handleAppearanceChanged({ dark: false, highContrast: false, textScale: 2 });
    document.documentElement.style.setProperty('--cp-font-mono', 'DejaVu Sans Mono');
    expect(document.documentElement.style.getPropertyValue('--cp-body-size')).toBe('32px');
    expect(handle.getValue()).toBe('hello! world');
    expect(handle.view.state.selection.main.anchor).toBe(6);
    expect(handle.view.contentDOM).toBe(contentDOM);
    expect(handle.view.dom).toBe(lineElement);
    handle.updateSource({});
    expect(handle.getValue()).toBe('hello! world');
    expect(handle.view.state.selection.main.anchor).toBe(6);
    handle.destroy();
  });
});
