// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import ReadView from '../../src/renderer/src/components/ReadView.vue';
import { CAPABILITIES, SHELL_PLUGINS } from '../../src/core/features/index';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type { LinkResolution } from '../../src/core/links/index.js';
import type { NotebookOpenResult, NotebookSnapshotDto } from '../../src/core/model/app.js';

function snapshot(
  activePlugins = ['productivity', 'journal', 'github-markdown']
): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-github' as never,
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
      activeFeatures: ['toc', 'tables', 'math'],
      activePlugins,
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
  snapshot: NotebookSnapshotDto;
  body: string;
  calls: { channel: string; payload: unknown }[];
}

function installBridge(state: BridgeState): void {
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    state.calls.push({ channel, payload });
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'notebook:get-snapshot') {
      return {
        snapshot: state.snapshot,
        opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
        notices: []
      } satisfies NotebookOpenResult;
    }
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') {
      const destinations = (payload as { destinations?: string[] }).destinations ?? [];
      const result: Record<string, LinkResolution> = {};
      for (const destination of destinations) {
        if (destination === 'other.md') {
          result[destination] = {
            presentation: { kind: 'available' },
            action: { kind: 'open-page', relativePath: 'Other.md' as never }
          };
        } else if (/^(?:https?|mailto):/u.test(destination)) {
          result[destination] = {
            presentation: { kind: 'available' },
            action: { kind: 'open-external', url: destination }
          };
        } else {
          result[destination] = {
            presentation: { kind: 'broken', reason: 'unsupported' },
            action: { kind: 'show-error' }
          };
        }
      }
      return result;
    }
    if (channel === 'pages:read') {
      return {
        kind: 'content',
        contentPath: 'Current.md' as never,
        basePath: 'Current' as never,
        title: 'Current',
        displayTitle: 'Current',
        body: state.body,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'h', size: state.body.length, mtimeMs: 1, exists: true }
      };
    }
    if (channel === 'opener:open-external') return { opened: true };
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

const BODY = `# GitHub page

~~struck~~ and **bold**.

> [!NOTE]
> Note body

> [!TIP]
> Tip body

> [!IMPORTANT]
> Important body

> [!WARNING]
> Warning body

> [!CAUTION]
> Caution body

> [!UNKNOWN]
> Unknown body

Bare https://example.com. and www.example.com, and a@b.com and \`code :smile:\`.

See note[^second] and [^first].

[^first]: First definition with [Other](other.md).
[^second]: Second definition.

<details open><summary>More</summary>Hidden <strong>bold</strong></details>

<mark onclick="window.__xss = 1">Marked :tada:</mark>

<script>window.__xss = 1</script>
<img src="https://example.com/remote.png" alt="remote">

:smile: and :not_known:
`;

async function settle(): Promise<void> {
  await flushPromises();
  await nextTick();
  await nextTick();
}

async function mountRead(body = BODY, activePlugins?: string[]) {
  const state: BridgeState = { snapshot: snapshot(activePlugins), body, calls: [] };
  installBridge(state);
  const notebook = useNotebookStore();
  await notebook.initialize();
  const wrapper = mount(ReadView, {
    props: { body, contentPath: 'Current.md' },
    attachTo: document.body
  });
  await settle();
  return { state, notebook, wrapper };
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-polarity');
  document.documentElement.removeAttribute('data-high-contrast');
  delete (window as unknown as { __xss?: unknown }).__xss;
});

describe('GitHub Markdown Read view rendering', () => {
  it('renders active extensions, accessible footnotes and alerts, sanitized HTML, autolinks, and emoji', async () => {
    const { state, wrapper } = await mountRead();
    const article = wrapper.find('article[aria-label="Page content"]');
    expect(article.find('del.cp-strikethrough').text()).toBe('struck');

    const alerts = article.findAll('aside.cp-alert');
    expect(alerts).toHaveLength(5);
    expect(alerts.map((alert) => alert.attributes('data-alert-kind'))).toEqual([
      'NOTE',
      'TIP',
      'IMPORTANT',
      'WARNING',
      'CAUTION'
    ]);
    expect(alerts.map((alert) => alert.attributes('aria-label'))).toEqual([
      'Note',
      'Tip',
      'Important',
      'Warning',
      'Caution'
    ]);
    expect(alerts.every((alert) => alert.attributes('role') === 'note')).toBe(true);
    expect(alerts.every((alert) => alert.find('.cp-alert-title .cp-icon').exists())).toBe(true);
    expect(alerts[0]!.find('.cp-alert-body').text()).toContain('Note body');
    expect(article.find('blockquote.cp-quote').text()).toContain('[!UNKNOWN]');

    const links = article.findAll('a.cp-link');
    expect(links.some((link) => link.attributes('href') === 'https://example.com')).toBe(true);
    expect(links.some((link) => link.attributes('href') === 'http://www.example.com')).toBe(true);
    expect(links.some((link) => link.attributes('href') === 'mailto:a@b.com')).toBe(true);
    const external = links.find((link) => link.attributes('href') === 'https://example.com')!;
    await external.trigger('click');
    await settle();
    expect(state.calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          channel: 'opener:open-external',
          payload: { url: 'https://example.com' }
        })
      ])
    );

    const references = article.findAll('.cp-footnote-link');
    expect(references.map((button) => button.text())).toEqual(['1', '2']);
    expect(references.map((button) => button.attributes('aria-label'))).toEqual([
      'Footnote 1',
      'Footnote 2'
    ]);
    const footnotes = article.find('section.cp-footnotes');
    expect(footnotes.attributes('role')).toBe('doc-endnotes');
    expect(footnotes.attributes('aria-label')).toBe('Footnotes');
    expect(footnotes.find('h2').text()).toBe('Footnotes');
    const items = footnotes.findAll('.cp-footnote-item');
    expect(items).toHaveLength(2);
    expect(items[0]!.text()).toContain('Second definition');
    expect(items[1]!.text()).toContain('First definition');
    expect(items[1]!.find('a.cp-link').attributes('href')).toBe('other.md');
    await references[0]!.trigger('click');
    expect(document.activeElement?.id).toBe('footnote-1');
    const backref = items[1]!.find('.cp-footnote-backref');
    expect(backref.attributes('aria-label')).toBe('Back to footnote 2');
    await backref.trigger('click');
    expect(document.activeElement?.id).toBe('footnote-ref-2-1');

    const details = article.find('details.cp-safe-html--details');
    expect(details.exists()).toBe(true);
    expect(details.attributes('open')).toBe('');
    expect(details.find('summary').text()).toBe('More');
    expect(details.find('strong').text()).toBe('bold');
    const mark = article.find('mark.cp-safe-html--mark');
    expect(mark.exists()).toBe(true);
    expect(mark.attributes('onclick')).toBeUndefined();
    expect(mark.text()).toContain('🎉');

    const emojis = article.findAll('.cp-emoji');
    expect(emojis.map((emoji) => emoji.text())).toEqual(['🎉', '😄']);
    expect(emojis.every((emoji) => emoji.attributes('role') === 'img')).toBe(true);
    expect(emojis.map((emoji) => emoji.attributes('aria-label'))).toEqual([':tada:', ':smile:']);
    expect(article.text()).toContain(':not_known:');
    expect(article.find('code.cp-inline-code').text()).toBe('code :smile:');

    expect(article.find('script').exists()).toBe(false);
    expect(article.find('img').exists()).toBe(false);
    expect(
      article
        .findAll('.cp-raw-html')
        .map((node) => node.text())
        .join('')
    ).toContain('<script>');
    expect((window as unknown as { __xss?: unknown }).__xss).toBeUndefined();
    expect(article.element.querySelectorAll('[onclick]')).toHaveLength(0);
    wrapper.unmount();
  });

  it('falls back to ordinary Markdown and literal GitHub syntax when disabled, then re-renders live', async () => {
    const { notebook, wrapper } = await mountRead(BODY, ['productivity', 'journal']);
    let article = wrapper.find('article[aria-label="Page content"]');
    expect(article.find('del').exists()).toBe(false);
    expect(article.find('aside.cp-alert').exists()).toBe(false);
    expect(article.find('blockquote.cp-quote').text()).toContain('[!NOTE]');
    expect(article.find('blockquote.cp-quote').text()).toContain('Note body');
    expect(article.find('section.cp-footnotes').exists()).toBe(false);
    expect(article.find('details').exists()).toBe(false);
    expect(article.find('.cp-emoji').exists()).toBe(false);
    expect(article.text()).toContain('~~struck~~');
    expect(article.text()).toContain('https://example.com');
    expect(article.text()).toContain(':smile:');
    expect(article.text()).toContain('[^second]');
    expect(article.find('script').exists()).toBe(false);
    expect(
      article
        .findAll('.cp-raw-html')
        .map((node) => node.text())
        .join('')
    ).toContain('<script>');
    expect(article.findAll('a.cp-link').map((link) => link.attributes('href'))).toEqual([
      'other.md'
    ]);

    notebook.applySnapshot(snapshot(['productivity', 'journal', 'github-markdown']));
    await settle();
    article = wrapper.find('article[aria-label="Page content"]');
    expect(article.find('del').exists()).toBe(true);
    expect(article.findAll('aside.cp-alert')).toHaveLength(5);
    expect(article.find('section.cp-footnotes').exists()).toBe(true);
    expect(article.find('details').exists()).toBe(true);
    expect(article.findAll('.cp-emoji')).toHaveLength(2);
    wrapper.unmount();
  });

  it('keeps GitHub Markdown presentation themed, high-contrast aware, and keyboard operable', async () => {
    const { wrapper } = await mountRead();
    const app = useAppStore();
    app.applyCurrentTheme();
    app.setColorTheme('monokai');
    await settle();
    app.handleAppearanceChanged({ dark: false, highContrast: true, textScale: 2 });
    await settle();
    const article = wrapper.find('article[aria-label="Page content"]');
    expect(article.findAll('aside.cp-alert')).toHaveLength(5);
    expect(article.find('section.cp-footnotes').exists()).toBe(true);
    expect(article.find('details').exists()).toBe(true);
    expect(document.documentElement.dataset.highContrast).toBe('true');
    expect(document.documentElement.style.getPropertyValue('--cp-body-size')).toBe('32px');
    expect(document.documentElement.style.getPropertyValue('--cp-ink')).not.toBe('');

    const reference = article.find('.cp-footnote-link');
    const backref = article.find('.cp-footnote-backref');
    expect(reference.element.tagName).toBe('BUTTON');
    expect(backref.element.tagName).toBe('BUTTON');
    expect(reference.attributes('aria-label')).toMatch(/^Footnote \d+$/u);
    expect(backref.attributes('aria-label')).toMatch(/^Back to footnote \d+$/u);
    (reference.element as HTMLElement).focus();
    expect(document.activeElement).toBe(reference.element);
    (backref.element as HTMLElement).focus();
    expect(document.activeElement).toBe(backref.element);

    const css = readFileSync('src/renderer/src/styles/github-markdown.css', 'utf8');
    expect(css).toContain('var(--cp-');
    expect(css).toMatch(/\.cp-alert-title\s*\{[^}]*font-weight:\s*700/u);
    expect(css).toMatch(/\.cp-alert--warning\s*\{[^}]*border-left-style:\s*dotted/u);
    expect(css).toMatch(/\.cp-footnote-link:focus-visible/u);
    expect(css).toMatch(
      /\.cp-read-view \.cp-strikethrough\s*\{[^}]*text-decoration:\s*line-through/u
    );
    wrapper.unmount();
  });

  it('disables and re-enables GitHub Markdown immediately from Notebook Settings without changing the open page', async () => {
    const requested: Record<string, boolean> = {};
    for (const descriptor of [...CAPABILITIES, ...SHELL_PLUGINS]) {
      requested[descriptor.id] = descriptor.defaultEnabled;
    }
    const state = {
      snapshot: snapshot(),
      body: '# Current\n\n~~struck~~ and > [!TIP]\n\n> [!TIP]\n> Tip body\n',
      calls: [] as { channel: string; payload: unknown }[]
    };
    const rebuild = (pluginOverrides: Record<string, boolean>): NotebookSnapshotDto => {
      const next = snapshot(
        SHELL_PLUGINS.filter((descriptor) => {
          const override =
            descriptor.scope === 'notebook' ? pluginOverrides[descriptor.id] : undefined;
          return override ?? requested[descriptor.id] ?? descriptor.defaultEnabled;
        }).map((descriptor) => descriptor.id)
      );
      next.generation = state.snapshot.generation + 1;
      next.config.pluginOverrides = { ...pluginOverrides };
      next.config.pluginOverrideIds = Object.keys(pluginOverrides);
      return next;
    };
    const request = vi.fn(async (channel: string, payload?: unknown) => {
      state.calls.push({ channel, payload });
      if (channel === 'app:get-appearance')
        return { dark: false, highContrast: false, textScale: 1 };
      if (channel === 'app:get-platform-capabilities') return {};
      if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
      if (channel === 'app:get-toc-open') return { open: true };
      if (channel === 'notebook:get-snapshot') {
        return {
          snapshot: state.snapshot,
          opened: {
            basePath: 'Current' as never,
            contentPath: 'Current.md' as never,
            draft: false
          },
          notices: []
        } satisfies NotebookOpenResult;
      }
      if (channel === 'notebook:list-recent') return { entries: [] };
      if (channel === 'recovery:list') return { snapshots: [] };
      if (channel === 'links:classify') return {};
      if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
      if (channel === 'resources:list') return [];
      if (channel === 'preferences:load') return { colorTheme: 'automatic', requested };
      if (channel === 'config:update') {
        const edit = (payload as { edit: { kind: string; id: string; enabled: boolean } }).edit;
        const overrides = { ...state.snapshot.config.pluginOverrides };
        if (edit.kind === 'set-plugin-override') overrides[edit.id] = edit.enabled;
        if (edit.kind === 'remove-plugin-override') delete overrides[edit.id];
        state.snapshot = rebuild(overrides);
        return { ...state.snapshot, changed: true };
      }
      if (channel === 'pages:read') {
        return {
          kind: 'content',
          contentPath: 'Current.md' as never,
          basePath: 'Current' as never,
          title: 'Current',
          displayTitle: 'Current',
          body: state.body,
          created: '2026-12-01T10:00:00+00:00',
          updated: '2026-12-20T12:30:00+00:00',
          baseline: { hash: 'h', size: state.body.length, mtimeMs: 1, exists: true }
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
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    await settle();
    const notebook = useNotebookStore();
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(wrapper.find('article').findAll('aside.cp-alert')).toHaveLength(1);
    expect(wrapper.find('article').find('del').exists()).toBe(true);

    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const settingsItem = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Notebook Settings')!;
    await settingsItem.trigger('click');
    await settle();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Notebook Settings"]'
    ) as HTMLElement;
    const row = Array.from(dialog.querySelectorAll('.cp-settings-override')).find(
      (candidate) => candidate.querySelector('label')?.textContent?.trim() === 'GitHub Markdown'
    )!;
    expect(row).toBeTruthy();
    const input = row.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(input.checked).toBe(true);

    input.checked = false;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(notebook.snapshot?.config.activePlugins).not.toContain('github-markdown');
    expect(state.snapshot.config.pluginOverrides['github-markdown']).toBe(false);
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(wrapper.find('article').find('del').exists()).toBe(false);
    expect(wrapper.find('article').find('aside.cp-alert').exists()).toBe(false);
    expect(wrapper.find('article').text()).toContain('[!TIP]');
    expect(wrapper.find('article').text()).toContain('~~struck~~');
    expect(state.calls.some((call) => call.channel === 'pages:save')).toBe(false);

    const reopenRow = Array.from(dialog.querySelectorAll('.cp-settings-override')).find(
      (candidate) => candidate.querySelector('label')?.textContent?.trim() === 'GitHub Markdown'
    )!;
    const reopenInput = reopenRow.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(reopenInput.checked).toBe(false);
    reopenInput.checked = true;
    reopenInput.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(notebook.snapshot?.config.activePlugins).toContain('github-markdown');
    expect(wrapper.find('article').find('del').exists()).toBe(true);
    expect(wrapper.find('article').findAll('aside.cp-alert')).toHaveLength(1);
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(state.calls.some((call) => call.channel === 'pages:save')).toBe(false);
    wrapper.unmount();
  });
});
