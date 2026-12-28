// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ReadView from '../../src/renderer/src/components/ReadView.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useAppStore } from '../../src/renderer/src/stores/app';
import type { NotebookSnapshotDto, PageReadResult } from '../../src/core/model/app.js';

const snapshot: NotebookSnapshotDto = {
  workspaceId: 'ws-test' as never,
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

function contentPage(contentPath: string, body: string): PageReadResult {
  return {
    kind: 'content',
    contentPath: contentPath as never,
    basePath: contentPath.replace(/\.md$/u, '') as never,
    title: contentPath,
    displayTitle: contentPath.replace(/\.md$/u, ''),
    body,
    created: '2026-01-01T00:00:00Z',
    updated: '2026-01-01T00:00:00Z',
    baseline: { hash: 'h', size: body.length, mtimeMs: 1, exists: true }
  };
}

function installBridge() {
  const classifications = {
    'other.md': {
      presentation: { kind: 'available' },
      action: { kind: 'open-page', relativePath: 'Other.md' }
    },
    'missing.md': {
      presentation: { kind: 'broken', reason: 'missing-page' },
      action: { kind: 'open-missing-page', contentPath: 'Missing Idea.md' }
    },
    'pending.md': {
      presentation: { kind: 'broken', reason: 'pending-page' },
      action: { kind: 'open-pending-page', contentPath: 'Pending.md' }
    },
    'https://example.com': {
      presentation: { kind: 'available' },
      action: { kind: 'open-external', url: 'https://example.com' }
    },
    'file:///etc/passwd': {
      presentation: { kind: 'broken', reason: 'unsupported' },
      action: { kind: 'show-error' }
    },
    'assets/diagram.png': {
      presentation: { kind: 'available' },
      action: { kind: 'open-asset', relativePath: 'assets/diagram.png' }
    },
    'https://example.com/remote.png': {
      presentation: { kind: 'broken', reason: 'missing-asset' },
      action: { kind: 'show-error' }
    }
  };
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    if (channel === 'notebook:get-snapshot') {
      return { snapshot, opened: null, notices: [] };
    }
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'pages:read') {
      const contentPath = (payload as { contentPath: string }).contentPath;
      if (contentPath === 'Missing Idea.md') {
        return {
          kind: 'draft',
          contentPath,
          basePath: 'Missing Idea',
          title: 'Missing Idea',
          displayTitle: 'Missing Idea',
          body: '',
          pending: false,
          draftKind: 'missing-link',
          baseline: null
        };
      }
      return contentPage(contentPath, `# ${contentPath}\n`);
    }
    if (channel === 'links:classify') return classifications;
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

beforeEach(async () => {
  setActivePinia(createPinia());
  installBridge();
});

const BODY = `# Heading

Paragraph with **bold**, *em*, \`code\`, [Other](other.md), [Missing](missing.md), [Web](https://example.com), [Bad](file:///etc/passwd), [Pending](pending.md).

- [ ] Pending task
- [x] Done task

\`\`\`ts
const x = 42; // comment
\`\`\`

![Diagram](assets/diagram.png)

![Remote](https://example.com/remote.png)

<script>alert(1)</script>
`;

describe('Read view Markdown renderer', () => {
  it('renders baseline Markdown, task markers, code tokens, links, images, and escaped HTML', async () => {
    const store = useNotebookStore();
    await store.initialize();
    const wrapper = mount(ReadView, {
      props: { body: BODY, contentPath: 'Current.md' }
    });
    await flushPromises();
    await flushPromises();
    const article = wrapper.find('article[aria-label="Page content"]');
    expect(article.exists()).toBe(true);
    expect(article.find('h1').text()).toBe('Heading');
    expect(article.find('strong').text()).toBe('bold');
    expect(article.find('em').text()).toBe('em');
    expect(article.find('code.cp-inline-code').text()).toBe('code');
    expect(article.findAll('.cp-task-marker').map((m) => m.text())).toEqual(['☒', '☑']);
    expect(article.find('.cp-task-marker--pending').attributes('aria-label')).toBe('Pending task');
    expect(article.find('.cp-code-block').text()).toContain('const x = 42; // comment');
    expect(article.find('.cp-syntax-keyword').text()).toBe('const');
    expect(article.find('.cp-syntax-number').text()).toBe('42');
    expect(article.find('.cp-syntax-comment').text()).toBe('// comment');

    const links = article.findAll('a');
    const other = links.find((a) => a.text() === 'Other')!;
    const missing = links.find((a) => a.text() === 'Missing')!;
    expect(other.classes()).toContain('cp-link');
    expect(other.classes()).not.toContain('cp-link-broken');
    expect(other.attributes('title')).toBe('other.md');
    expect(missing.classes()).toContain('cp-link-broken');
    expect(missing.attributes('title')).toContain('Open draft');

    const img = article.find('img.cp-image');
    expect(img.exists()).toBe(true);
    expect(img.attributes('src')).toBe('cartapacio-asset://ws-test/assets/diagram.png');
    expect(img.attributes('alt')).toBe('Diagram');
    const fallback = article.find('.cp-image-fallback');
    expect(fallback.text()).toBe('Remote');
    expect(article.find('script').exists()).toBe(false);
    expect(article.find('.cp-raw-html').text()).toContain('<script>');
    expect(wrapper.html()).not.toContain('separate static title');

    // Activate broken missing link -> draft opens in Edit with label title.
    await missing.trigger('click');
    await flushPromises();
    expect(store.activeContentPath).toBe('Missing Idea.md');
    expect(store.openInEdit).toBe(true);
    expect(store.activePage?.displayTitle).toBe('Missing Idea');
  });

  it('renders no static title when body lacks headings and handles task shapes', async () => {
    const store = useNotebookStore();
    await store.initialize();
    const wrapper = mount(ReadView, {
      props: { body: 'Plain paragraph\n', contentPath: 'Current.md' }
    });
    await flushPromises();
    expect(wrapper.find('article h1').exists()).toBe(false);
    expect(wrapper.find('article p').text()).toBe('Plain paragraph');
  });
});

describe('notebook store navigation and link activation', () => {
  it('records history, supports back/forward, and remaps/handles links through IPC', async () => {
    const request = installBridge();
    const store = useNotebookStore();
    const app = useAppStore();
    await store.initialize();
    await store.openContentPath('Current.md');
    await store.openContentPath('Other.md');
    expect(store.activeContentPath).toBe('Other.md');
    expect(store.canGoBack).toBe(true);
    expect(store.canGoForward).toBe(false);
    await store.goBack();
    expect(store.activeContentPath).toBe('Current.md');
    expect(store.canGoForward).toBe(true);
    await store.goForward();
    expect(store.activeContentPath).toBe('Other.md');
    expect(store.assetUrl('a/b c.png')).toBe('cartapacio-asset://ws-test/a/b%20c.png');

    await store.activateLink('https://example.com', 'Web', {
      presentation: { kind: 'available' },
      action: { kind: 'open-external', url: 'https://example.com' }
    });
    expect(request).toHaveBeenCalledWith(
      'opener:open-external',
      { url: 'https://example.com' },
      undefined
    );
    await store.activateLink('assets/diagram.png', 'Diagram', {
      presentation: { kind: 'available' },
      action: { kind: 'open-asset', relativePath: 'assets/diagram.png' as never }
    });
    expect(request).toHaveBeenCalledWith(
      'opener:open-asset',
      { path: 'assets/diagram.png' },
      'ws-test'
    );
    await store.activateLink('file:///etc/passwd', 'Bad', {
      presentation: { kind: 'broken', reason: 'unsupported' },
      action: { kind: 'show-error' }
    });
    expect(app.toasts.at(-1)?.message).toBe('Unsupported link');
    await store.activateLink('missing.md', 'Missing label', {
      presentation: { kind: 'broken', reason: 'missing-page' },
      action: { kind: 'open-missing-page', contentPath: 'Missing Idea.md' as never }
    });
    expect(store.openInEdit).toBe(true);
    expect(store.activePage?.displayTitle).toBe('Missing Idea');
  });
});
