// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import ReadView from '../../src/renderer/src/components/ReadView.vue';
import { classifyLink } from '../../src/core/links/index.js';
import { asRelPath } from '../../src/core/model/index.js';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useResourcesStore } from '../../src/renderer/src/stores/resources';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult,
  ResourceEntryDto
} from '../../src/core/model/app.js';

function resource(relativePath: string, kind: 'image' | 'file' = 'file'): ResourceEntryDto {
  const name = relativePath.split('/').at(-1)!;
  return {
    relativePath: relativePath as never,
    filePath: `Current/${relativePath}` as never,
    name,
    kind,
    size: 12
  };
}

function makeSnapshot(generation = 1): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-res-caps' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation,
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
      activeFeatures: ['tables'],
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
}

interface State {
  snapshot: NotebookSnapshotDto;
  resources: ResourceEntryDto[];
  appearance: { dark: boolean; highContrast: boolean; textScale: number };
  calls: { channel: string; payload: unknown }[];
  renameError: string | null;
  renameErrorObject: (Error & { code?: string; pathProblem?: unknown }) | null;
}

function freshState(): State {
  return {
    snapshot: makeSnapshot(),
    resources: [resource('diagram.png', 'image'), resource('docs/notes.txt')],
    appearance: { dark: false, highContrast: false, textScale: 1 },
    calls: [],
    renameError: null,
    renameErrorObject: null
  };
}

function installBridge(state: State) {
  const openResult = (): NotebookOpenResult => ({
    snapshot: state.snapshot,
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  });
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    state.calls.push({ channel, payload });
    if (channel === 'app:get-appearance') return state.appearance;
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') return { open: true };
    if (channel === 'preferences:load') return { colorTheme: 'automatic', requested: {} };
    if (channel === 'notebook:get-snapshot') return openResult();
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      const body = `# ${data.contentPath.replace(/\.md$/u, '')}\n`;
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
    if (channel === 'resources:list') return state.resources.map((entry) => ({ ...entry }));
    if (channel === 'resources:rename') {
      if (state.renameError) throw new Error(state.renameError);
      if (state.renameErrorObject) throw state.renameErrorObject;
      const data = payload as { relativePath: string; newName: string };
      state.resources = state.resources.map((entry) =>
        entry.relativePath === data.relativePath
          ? { ...entry, name: data.newName, relativePath: data.newName as never }
          : entry
      );
      state.snapshot = makeSnapshot(2);
      return { resources: state.resources, snapshot: state.snapshot, rewriteErrors: [] };
    }
    if (channel === 'opener:open-asset') return { opened: true };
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
  await flushPromises();
  await nextTick();
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-high-contrast');
});

describe('resource explorer scenarios', () => {
  it('returns to Read view for the same page when the Resources toggle is activated again', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const pagePath = useNotebookStore().activeContentPath;
    expect(wrapper.find('article[aria-label="Page content"]').exists()).toBe(true);
    const toggle = wrapper.find('button[aria-label="Resources"]');
    expect(toggle.attributes('aria-pressed')).toBe('false');
    await toggle.trigger('click');
    await settle();
    expect(wrapper.find('section[aria-label="Resources"].cp-resources-view').exists()).toBe(true);
    expect(wrapper.find('article[aria-label="Page content"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Resources"]').attributes('aria-pressed')).toBe('true');
    expect(wrapper.text()).toContain('diagram.png');

    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await settle();
    expect(wrapper.find('section[aria-label="Resources"].cp-resources-view').exists()).toBe(false);
    expect(wrapper.find('article[aria-label="Page content"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Resources"]').attributes('aria-pressed')).toBe('false');
    expect(useNotebookStore().activeContentPath).toBe(pagePath);
    wrapper.unmount();
  });

  it('lets keyboard users focus and activate view controls, asset entries, and asset actions', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await settle();
    const details = document.querySelector('section[aria-label="Resources"]') as HTMLElement;
    const controls = [
      'Add Resources',
      'Open Resources Directory',
      'Grid View',
      'List View',
      'Open diagram.png',
      'Rename diagram.png',
      'Delete diagram.png',
      'Open notes.txt',
      'Rename notes.txt',
      'Delete notes.txt'
    ].map((label) => {
      const button = details.querySelector(
        `button[aria-label="${label}"]`
      ) as HTMLButtonElement | null;
      expect(button, label).toBeTruthy();
      expect(button!.tagName).toBe('BUTTON');
      expect(button!.disabled).toBe(false);
      expect(button!.tabIndex).toBeGreaterThanOrEqual(0);
      button!.focus();
      expect(document.activeElement).toBe(button);
      return button!;
    });
    const listButton = details.querySelector('button[aria-label="List View"]') as HTMLButtonElement;
    listButton.focus();
    listButton.click();
    await settle();
    expect(wrapper.find('.cp-resources-list').exists()).toBe(true);
    expect(details.querySelectorAll('.cp-resource-item')).toHaveLength(2);
    const openButton = details.querySelector(
      'button[aria-label="Open diagram.png"]'
    ) as HTMLButtonElement;
    openButton.focus();
    openButton.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    );
    await settle();
    expect(state.calls).toContainEqual({
      channel: 'opener:open-asset',
      payload: { path: 'Current/diagram.png' }
    });
    expect(controls.every((button) => button.isConnected)).toBe(true);
    wrapper.unmount();
  });

  it('keeps resource labels, icons, focus cues, and actions usable with high contrast and large text', async () => {
    const state = freshState();
    state.appearance = { dark: false, highContrast: true, textScale: 1.5 };
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const root = document.documentElement;
    expect(root.dataset.highContrast).toBe('true');
    expect(root.style.getPropertyValue('--cp-high-contrast')).toBe('1');
    expect(root.style.getPropertyValue('--cp-body-size')).toBe('24px');
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await settle();
    const details = document.querySelector('section[aria-label="Resources"]') as HTMLElement;
    expect(details.querySelector('.cp-resources-heading')?.textContent).toBe('Resources');
    expect(details.querySelector('img.cp-resource-thumb')).toBeTruthy();
    expect(details.querySelector('.cp-resource-icon')).toBeTruthy();
    expect(details.querySelector('.cp-resource-name')?.textContent).toBe('diagram.png');
    const openButton = details.querySelector(
      'button[aria-label="Open diagram.png"]'
    ) as HTMLButtonElement;
    expect(openButton.getAttribute('aria-label')).toBe('Open diagram.png');
    const addButton = details.querySelector(
      'button[aria-label="Add Resources"]'
    ) as HTMLButtonElement;
    expect(addButton.textContent?.trim()).toBe('Add…');
    expect(details.querySelector('button[aria-label="Rename diagram.png"]')?.textContent).toContain(
      'Rename'
    );
    expect(details.querySelector('button[aria-label="Delete diagram.png"]')?.textContent).toContain(
      'Delete'
    );
    openButton.focus();
    expect(document.activeElement).toBe(openButton);
    const styles = readFileSync('src/renderer/src/styles/resources.css', 'utf8');
    expect(styles).toMatch(/\.cp-resource-open:focus-visible[^{]*\{[^}]*outline:\s*2px solid/su);
    expect(styles).toMatch(/\.cp-resource-icon\s*\{[^}]*color:\s*var\(--cp-chrome-muted\)/su);
    expect(styles).toMatch(/\.cp-resource-item\s*\{[^}]*min-width:\s*0/su);
    expect(styles).toMatch(/\.cp-resource-actions\s*\{[^}]*flex-wrap:\s*wrap[^}]*min-width:\s*0/su);
    expect(styles).toMatch(/\.cp-resource-open\s*\{[^}]*min-width:\s*0/su);
    expect(styles).toContain('minmax(min(220px, 100%), 1fr)');
    wrapper.unmount();
  });

  it('reports a hidden resource path as a complete localized resource-name message', async () => {
    const state = freshState();
    state.renameErrorObject = Object.assign(new Error('Invalid resource name'), {
      code: 'invalid-path',
      pathProblem: { kind: 'hidden', segment: '.secret' }
    });
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    await wrapper.find('button[aria-label="Resources"]').trigger('click');
    await settle();
    await wrapper.find('button[aria-label="Rename diagram.png"]').trigger('click');
    await settle();
    const input = document.body.querySelector('#rename-resource-name') as HTMLInputElement;
    input.value = '.secret';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const renameButton = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((button) => button.textContent?.trim() === 'Rename')!;
    renameButton.click();
    await settle();
    const error = document.body.querySelector('#rename-resource-error') as HTMLElement;
    expect(error.textContent).toBe('Resource name cannot contain the hidden component “.secret”');
    expect(error.textContent).not.toContain('Invalid resource name');
    expect(useResourcesStore().resources.map((entry) => entry.name)).toEqual([
      'diagram.png',
      'notes.txt'
    ]);
    wrapper.unmount();
  });

  it('reports a failed resource rename with an error toast and keeps the original asset listed', async () => {
    const state = freshState();
    state.renameError = 'Could not move resource';
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    const resources = useResourcesStore();
    await resources.open();
    const generation = notebook.snapshot?.generation;
    const message = await resources.rename('diagram.png', 'figure.png');
    expect(message).toBe('Could not move resource');
    expect(resources.resources.map((entry) => entry.name)).toEqual(['diagram.png', 'notes.txt']);
    expect(notebook.snapshot?.generation).toBe(generation);
    expect(app.toasts.at(-1)).toMatchObject({
      kind: 'error',
      message: 'Could not move resource'
    });
  });

  it('renders a readable fallback for a missing relative image without breaking surrounding content', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('Current.md'), '# Current\n');
    const resolution = await classifyLink(
      storage,
      asRelPath('Current.md'),
      'Current/missing.png',
      []
    );
    expect(resolution.presentation).toEqual({ kind: 'broken', reason: 'missing-asset' });
    expect(resolution.action).toEqual({ kind: 'show-error' });
    const snapshot = makeSnapshot();
    const calls: { channel: string; payload: unknown }[] = [];
    const request = vi.fn(async (channel: string, payload?: unknown) => {
      calls.push({ channel, payload });
      if (channel === 'app:get-appearance')
        return { dark: false, highContrast: false, textScale: 1 };
      if (channel === 'app:get-platform-capabilities') return {};
      if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
      if (channel === 'notebook:get-snapshot') {
        return {
          snapshot,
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
      if (channel === 'links:classify') return { 'Current/missing.png': resolution };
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
    const notebook = useNotebookStore();
    await notebook.initialize();
    useAppStore().applyCurrentTheme();
    const body =
      'Before the image.\n\n![Missing Diagram](Current/missing.png)\n\nAfter the image.\n';
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const article = wrapper.find('article[aria-label="Page content"]');
    expect(article.find('img').exists()).toBe(false);
    const fallback = article.find('.cp-image-fallback');
    expect(fallback.exists()).toBe(true);
    expect(fallback.attributes('role')).toBe('img');
    expect(fallback.attributes('aria-label')).toBe('Missing Diagram');
    expect(fallback.text()).toBe('Missing Diagram');
    expect(article.text()).toContain('Before the image.');
    expect(article.text()).toContain('After the image.');
    expect(calls.some((call) => call.channel === 'links:classify')).toBe(true);
    wrapper.unmount();
  });
});
