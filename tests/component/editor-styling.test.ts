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

const BODY = `# Heading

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
    workspaceId: 'ws-edit-style' as never,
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

interface State {
  openedExternal: string[];
  savedBodies: string[];
}

function installBridge(state: State) {
  const openResult = (): NotebookOpenResult => ({
    snapshot: makeSnapshot(),
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  });
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    if (channel === 'notebook:get-snapshot') return openResult();
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'recovery:capture') return { ok: true };
    if (channel === 'recovery:discard') return { ok: true };
    if (channel === 'opener:open-external') {
      state.openedExternal.push((payload as { url: string }).url);
      return { opened: true };
    }
    if (channel === 'links:classify') {
      const data = payload as { pagePath: string; destinations: string[] };
      const result: Record<string, unknown> = {};
      for (const destination of data.destinations) {
        if (destination === 'Good.md') {
          result[destination] = {
            presentation: { kind: 'available' },
            action: { kind: 'open-page', relativePath: 'Good.md' }
          };
        } else if (destination === 'https://example.com') {
          result[destination] = {
            presentation: { kind: 'available' },
            action: { kind: 'open-external', url: 'https://example.com' }
          };
        } else if (destination === 'Missing.md') {
          result[destination] = {
            presentation: { kind: 'broken', reason: 'missing-page' },
            action: { kind: 'open-missing-page', contentPath: 'Missing.md' }
          };
        }
      }
      return result;
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      const body = data.contentPath === 'Good.md' ? '# Good\n' : BODY;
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
    if (channel === 'pages:save') {
      const data = payload as { contentPath: string; title: string; body: string };
      state.savedBodies.push(data.body);
      return {
        status: 'saved',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.title,
        displayTitle: data.title,
        body: data.body,
        baseline: { hash: 'h2', size: data.body.length, mtimeMs: 2, exists: true },
        created: false,
        createdTimestamp: '2026-12-01T10:00:00+00:00',
        updatedTimestamp: '2026-12-26T00:00:00+00:00'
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

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

async function settle(): Promise<void> {
  await flushPromises();
  await flushPromises();
}

describe('Edit view source styling', () => {
  it('decorates CommonMark constructs with semantic classes while keeping all source text intact', async () => {
    const state: State = { openedExternal: [], savedBodies: [] };
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    await notebook.toggleEditMode();
    const app = useAppStore();
    app.applyCurrentTheme();
    const wrapper = mount(EditView, { attachTo: document.body });
    await settle();

    const content = wrapper.find('.cm-content');
    expect(content.exists()).toBe(true);
    expect(content.text()).toContain('# Heading');
    expect(content.text()).toContain('**bold** *em* `code`');
    expect(content.text()).toContain('[Good](Good.md)');
    expect(content.text()).toContain('const answer = 42; // note');
    expect(content.find('.cm-line.cp-source-heading-1').exists()).toBe(true);
    expect(content.find('.cp-source-markup').exists()).toBe(true);
    expect(content.find('.cp-source-strong').text()).toBe('bold');
    expect(content.find('.cp-source-emphasis').text()).toBe('em');
    expect(content.find('.cp-source-code-span').text()).toBe('code');
    expect(content.findAll('.cp-source-link-label').map((node) => node.text())).toEqual([
      'Good',
      'Bad',
      'Web'
    ]);
    const brokenLabels = content.findAll('.cp-source-link-broken');
    expect(brokenLabels.length).toBeGreaterThanOrEqual(1);
    expect(brokenLabels[0]!.text()).toBe('Bad');
    expect(content.find('.cm-line.cp-source-quote').exists()).toBe(true);
    expect(content.findAll('.cp-source-list-marker').length).toBeGreaterThanOrEqual(2);
    expect(content.find('.cp-source-task-marker').text()).toBe('[ ]');
    expect(content.find('.cm-line.cp-source-thematic-break').exists()).toBe(true);
    expect(content.find('.cm-line.cp-source-code-block').exists()).toBe(true);
    expect(content.find('.cp-source-syntax-keyword').text()).toBe('const');
    expect(content.find('.cp-source-syntax-number').text()).toBe('42');
    expect(content.find('.cp-source-syntax-comment').text()).toBe('// note');

    // Themed colors update without recreating editor DOM (state untouched).
    const editorNode = wrapper.find('.cm-editor').element;
    app.setColorTheme('monokai');
    await settle();
    expect(document.documentElement.dataset.theme).toBe('monokai');
    expect(wrapper.find('.cm-editor').element).toBe(editorNode);

    // Ctrl+Click broken link does not navigate.
    const badLabel = content
      .findAll('.cp-source-link-label')
      .find((node) => node.text() === 'Bad')!;
    badLabel.element.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, ctrlKey: true, button: 0 })
    );
    await settle();
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(notebook.openInEdit).toBe(true);
    expect(state.openedExternal).toEqual([]);

    // Ctrl+Click external link opens via shared classification.
    const webLabel = content
      .findAll('.cp-source-link-label')
      .find((node) => node.text() === 'Web')!;
    webLabel.element.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, ctrlKey: true, button: 0 })
    );
    await settle();
    expect(state.openedExternal).toEqual(['https://example.com']);
    expect(notebook.activeContentPath).toBe('Current.md');

    // Ctrl+Click internal link navigates to the target page in Read view.
    const goodLabel = content
      .findAll('.cp-source-link-label')
      .find((node) => node.text() === 'Good')!;
    goodLabel.element.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, ctrlKey: true, button: 0 })
    );
    await settle();
    expect(notebook.activeContentPath).toBe('Good.md');
    expect(notebook.openInEdit).toBe(false);
    wrapper.unmount();
  });

  it('keeps suggested and destructive button hover surfaces semantic', () => {
    const css = readFileSync(join(process.cwd(), 'src/renderer/src/styles.css'), 'utf8');
    expect(css).toMatch(
      /\.cp-button--suggested:hover:not\(:disabled\)\s*\{[^}]*background:\s*color-mix\(in srgb, var\(--cp-accent\) 88%, var\(--cp-chrome-ink\)\);/u
    );
    expect(css).toMatch(
      /\.cp-button--destructive:hover:not\(:disabled\)\s*\{[^}]*background:\s*color-mix\(in srgb, var\(--cp-danger\) 88%, var\(--cp-chrome-ink\)\);/u
    );
  });

  it('preserves undo history, cursor, and selection across source/theme refreshes and supports undo/redo queries', () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const handle = createMarkdownEditor(parent, 'hello', () => undefined, { linkStates: {} });
    handle.view.dispatch({
      changes: { from: 5, insert: ' world' },
      selection: { anchor: 11 },
      userEvent: 'input.type'
    });
    expect(handle.getValue()).toBe('hello world');
    const contentDOM = handle.view.contentDOM;
    const press = (key: string, options: KeyboardEventInit = {}): void => {
      contentDOM.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
      );
    };
    const redo = (): void => {
      if (process.platform === 'win32') press('y', { ctrlKey: true });
      else press('z', { ctrlKey: true, shiftKey: true });
    };
    press('z', { ctrlKey: true });
    expect(handle.getValue()).toBe('hello');
    redo();
    expect(handle.getValue()).toBe('hello world');

    // Styling context updates preserve document, cursor, and undo history.
    handle.view.dispatch({ selection: { anchor: 3 } });
    handle.updateSource({});
    expect(handle.getValue()).toBe('hello world');
    expect(handle.view.state.selection.main.anchor).toBe(3);
    press('z', { ctrlKey: true });
    expect(handle.getValue()).toBe('hello');

    // External document replacement is not added to undo history.
    redo();
    handle.setValue('replaced');
    expect(handle.getValue()).toBe('replaced');
    press('z', { ctrlKey: true });
    expect(handle.getValue()).toBe('replaced');
    handle.destroy();
  });
});
