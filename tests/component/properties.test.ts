// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PagePropertiesDto,
  PageReadResult
} from '../../src/core/model/app.js';

function makeSnapshot(
  generation = 1,
  activeFeatures = ['tables', 'page-information']
): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-props' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation,
    pageCount: 4,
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
      },
      {
        basePath: 'Other' as never,
        contentPath: 'Other.md' as never,
        name: 'Other',
        title: 'Other',
        pending: false,
        hasContentFile: true,
        subpages: []
      },
      {
        basePath: 'Pending' as never,
        contentPath: 'Pending.md' as never,
        name: 'Pending',
        title: 'Pending Ideas',
        pending: true,
        hasContentFile: false,
        subpages: []
      },
      {
        basePath: 'Odd' as never,
        contentPath: 'Odd.md' as never,
        name: 'Odd',
        title: 'Odd',
        pending: false,
        hasContentFile: true,
        subpages: []
      }
    ]
  };
}

const linkOther = { basePath: 'Other' as never, contentPath: 'Other.md' as never, title: 'Other' };
const linkPending = {
  basePath: 'Pending' as never,
  contentPath: 'Pending.md' as never,
  title: 'Pending Ideas'
};

interface State {
  snapshot: NotebookSnapshotDto;
  saveError: string | null;
  savedTags: { basePath: string; tags: string[] }[];
  currentTags: string[];
  pendingMaterialized: boolean;
  generation: number;
}

function propertiesFor(state: State, basePath: string): PagePropertiesDto {
  if (basePath === 'Pending') {
    return {
      basePath: 'Pending' as never,
      contentPath: 'Pending.md' as never,
      displayTitle: 'Pending Ideas',
      tags: state.pendingMaterialized ? ['newtag'] : [],
      tagsEditable: true,
      created: state.pendingMaterialized ? '2026-12-26T23:00:00+00:00' : null,
      updated: state.pendingMaterialized ? '2026-12-26T23:00:00+00:00' : null,
      pending: !state.pendingMaterialized,
      pageInformation: {
        backlinks: [
          { basePath: 'Other' as never, contentPath: 'Other.md' as never, title: 'Other' }
        ],
        seeAlso: [],
        related: state.pendingMaterialized
          ? [{ basePath: 'Other' as never, contentPath: 'Other.md' as never, title: 'Other' }]
          : [],
        facts: {
          title: 'Pending Ideas',
          path: 'Pending.md',
          tags: state.pendingMaterialized ? ['newtag'] : [],
          tagsSupported: true,
          created: state.pendingMaterialized ? '2026-12-26T23:00:00+00:00' : null,
          updated: state.pendingMaterialized ? '2026-12-26T23:00:00+00:00' : null,
          headingCount: 0,
          wordCount: 0
        }
      }
    };
  }
  if (basePath === 'Odd') {
    return {
      basePath: 'Odd' as never,
      contentPath: 'Odd.md' as never,
      displayTitle: 'Odd',
      tags: [],
      tagsEditable: false,
      created: '2026-12-01T10:00:00+00:00',
      updated: '2026-12-01T10:00:00+00:00',
      pending: false,
      pageInformation: {
        backlinks: [],
        seeAlso: [],
        related: [],
        facts: {
          title: 'Odd',
          path: 'Odd.md',
          tags: [],
          tagsSupported: false,
          created: '2026-12-01T10:00:00+00:00',
          updated: '2026-12-01T10:00:00+00:00',
          headingCount: 0,
          wordCount: 0
        }
      }
    };
  }
  return {
    basePath: 'Current' as never,
    contentPath: 'Current.md' as never,
    displayTitle: 'Current',
    tags: state.currentTags,
    tagsEditable: true,
    created: '2026-12-01T10:00:00+00:00',
    updated: '2026-12-20T12:30:00+00:00',
    pending: false,
    pageInformation: {
      backlinks: [linkOther],
      seeAlso: [linkPending],
      related: [linkOther],
      facts: {
        title: 'Current',
        path: 'Current.md',
        tags: state.currentTags,
        tagsSupported: true,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        headingCount: 2,
        wordCount: 12
      }
    }
  };
}

function installBridge(state: State) {
  const openResult = (): NotebookOpenResult => ({
    snapshot: state.snapshot,
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  });
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'notebook:get-snapshot') return openResult();
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'pages:properties') {
      const data = payload as { basePath: string };
      return propertiesFor(state, data.basePath);
    }
    if (channel === 'pages:save-tags') {
      const data = payload as { basePath: string; tags: string[] };
      state.savedTags.push(data);
      if (state.saveError) throw new Error(state.saveError);
      if (data.basePath === 'Current') state.currentTags = [...data.tags];
      if (data.basePath === 'Pending') {
        state.pendingMaterialized = data.tags.length > 0;
      }
      state.snapshot = { ...state.snapshot, generation: ++state.generation };
      if (data.basePath === 'Pending' && state.pendingMaterialized) {
        state.snapshot.pages = state.snapshot.pages.map((page) =>
          page.basePath === 'Pending' ? { ...page, pending: false, hasContentFile: true } : page
        );
      }
      return { properties: propertiesFor(state, data.basePath), snapshot: state.snapshot };
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string; draftTitle?: string };
      if (data.contentPath === 'Other.md') {
        return {
          kind: 'content',
          contentPath: 'Other.md' as never,
          basePath: 'Other' as never,
          title: 'Other',
          displayTitle: 'Other',
          body: '# Other\n',
          created: '2026-12-01T10:00:00+00:00',
          updated: '2026-12-01T10:00:00+00:00',
          baseline: { hash: 'o', size: 8, mtimeMs: 1, exists: true }
        } satisfies PageReadResult;
      }
      if (data.contentPath === 'Pending.md') {
        if (state.pendingMaterialized) {
          return {
            kind: 'content',
            contentPath: 'Pending.md' as never,
            basePath: 'Pending' as never,
            title: 'Pending Ideas',
            displayTitle: 'Pending Ideas',
            body: '',
            created: '2026-12-26T23:00:00+00:00',
            updated: '2026-12-26T23:00:00+00:00',
            baseline: { hash: 'p', size: 10, mtimeMs: 1, exists: true }
          } satisfies PageReadResult;
        }
        return {
          kind: 'draft',
          contentPath: 'Pending.md' as never,
          basePath: 'Pending' as never,
          title: 'Pending Ideas',
          displayTitle: 'Pending Ideas',
          body: '',
          pending: true,
          draftKind: 'pending',
          baseline: null
        } satisfies PageReadResult;
      }
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.contentPath.replace(/\.md$/u, ''),
        displayTitle: data.contentPath.replace(/\.md$/u, ''),
        body: '# Current\n',
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'c', size: 10, mtimeMs: 1, exists: true }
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

function freshState(): State {
  return {
    snapshot: makeSnapshot(),
    saveError: null,
    savedTags: [],
    currentTags: ['alpha', 'beta'],
    pendingMaterialized: false,
    generation: 1
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('properties dialog from page menu', () => {
  it('opens focused tags, adds/removes tags, shows timestamps and collapsible page info, handles errors, and navigates entries', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    await wrapper.find('button[aria-label="Page Menu"]').trigger('click');
    const propertiesItem = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Properties');
    await propertiesItem!.trigger('click');
    await flushPromises();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Properties"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    const input = dialog.querySelector('#properties-tags-input') as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-label')).toBe('Add tag');
    const tokens = Array.from(dialog.querySelectorAll('.cp-tag-token')).map((token) =>
      token.textContent?.trim()
    );
    expect(tokens).toEqual(['alpha×', 'beta×']);
    expect(dialog.querySelector('button[aria-label="Remove tag alpha"]')).toBeTruthy();
    expect(dialog.textContent).toContain('Created');
    expect(dialog.textContent).toContain('Updated');

    // Page Information collapsible group and sections.
    const infoToggle = dialog.querySelector('.cp-info-toggle') as HTMLButtonElement;
    expect(infoToggle.getAttribute('aria-expanded')).toBe('true');
    expect(dialog.textContent).toContain('What Links Here');
    expect(dialog.textContent).toContain('See Also');
    expect(dialog.textContent).toContain('Related Pages');
    expect(dialog.textContent).toContain('Page Facts');
    expect(dialog.textContent).toContain('Headings');
    expect(dialog.textContent).toContain('Words');
    expect(dialog.textContent).toContain('Pending Ideas');
    infoToggle.click();
    await flushPromises();
    expect(infoToggle.getAttribute('aria-expanded')).toBe('false');
    expect(dialog.textContent).not.toContain('Page Facts');
    infoToggle.click();
    await flushPromises();

    // Add tag via Enter.
    input.value = 'gamma';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushPromises();
    expect(state.savedTags.at(-1)).toEqual({
      basePath: 'Current',
      tags: ['alpha', 'beta', 'gamma']
    });
    expect(
      Array.from(dialog.querySelectorAll('.cp-tag-token')).map((token) => token.textContent?.trim())
    ).toContain('gamma×');
    expect(input.value).toBe('');
    const removeAlpha = dialog.querySelector(
      'button[aria-label="Remove tag alpha"]'
    ) as HTMLButtonElement;
    removeAlpha.click();
    await flushPromises();
    expect(state.savedTags.at(-1)).toEqual({ basePath: 'Current', tags: ['beta', 'gamma'] });
    expect(
      Array.from(dialog.querySelectorAll('.cp-tag-token')).map((token) => token.textContent?.trim())
    ).not.toContain('alpha×');

    // Save failure shows inline error and keeps dialog open; input remains.
    state.saveError = 'Disk full';
    input.value = 'delta';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushPromises();
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('Disk full');
    expect(input.value).toBe('delta');
    expect(document.body.querySelector('[role="dialog"][aria-label="Properties"]')).toBeTruthy();
    state.saveError = null;

    // Esc closes dialog.
    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();
    expect(document.body.querySelector('[role="dialog"][aria-label="Properties"]')).toBeNull();

    // Open again and activate a Page Information backlink.
    await wrapper.find('button[aria-label="Page Menu"]').trigger('click');
    await wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Properties')!
      .trigger('click');
    await flushPromises();
    const reopened = document.body.querySelector(
      '[role="dialog"][aria-label="Properties"]'
    ) as HTMLElement;
    const backlink = reopened.querySelector(
      'section[aria-label="What Links Here"] .cp-info-link'
    ) as HTMLButtonElement;
    expect(backlink.textContent?.trim()).toBe('Other');
    backlink.click();
    await flushPromises();
    expect(document.body.querySelector('[role="dialog"][aria-label="Properties"]')).toBeNull();
    const notebook = useNotebookStore();
    expect(notebook.activeContentPath).toBe('Other.md');
    expect(notebook.activeBasePath).toBe('Other');
    expect(notebook.openInEdit).toBe(false);
    wrapper.unmount();
  });

  it('opens Properties with Alt+Return from Read and Edit, but not in Tasks or without a page', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', altKey: true }));
    await flushPromises();
    let dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Properties"]'
    ) as HTMLElement | null;
    expect(dialog).toBeTruthy();
    expect(document.activeElement).toBe(dialog?.querySelector('#properties-tags-input'));
    dialog?.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();
    expect(document.body.querySelector('[role="dialog"][aria-label="Properties"]')).toBeNull();

    await wrapper.find('button[aria-label="Edit Page"]').trigger('click');
    await flushPromises();
    const notebook = useNotebookStore();
    expect(notebook.openInEdit).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', altKey: true }));
    await flushPromises();
    dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Properties"]'
    ) as HTMLElement | null;
    expect(dialog).toBeTruthy();
    expect(notebook.openInEdit).toBe(true);
    dialog?.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();

    await wrapper.find('button[aria-label="Done Editing"]').trigger('click');
    await flushPromises();
    await wrapper.find('button[aria-label="Tasks"]').trigger('click');
    await flushPromises();
    expect(notebook.contentView).toBe('tasks');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', altKey: true }));
    await flushPromises();
    expect(document.body.querySelector('[role="dialog"][aria-label="Properties"]')).toBeNull();
    wrapper.unmount();

    document.body.innerHTML = '';
    delete (window as unknown as { cartapacio?: unknown }).cartapacio;
    const empty = mount(App, { attachTo: document.body });
    await flushPromises();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', altKey: true }));
    await flushPromises();
    expect(document.body.querySelector('[role="dialog"][aria-label="Properties"]')).toBeNull();
    empty.unmount();
  });

  it('hides Page Information sections when capability is disabled', async () => {
    const state = freshState();
    state.snapshot = makeSnapshot(1, ['tables']);
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    await wrapper.find('button[aria-label="Page Menu"]').trigger('click');
    await wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Properties')!
      .trigger('click');
    await flushPromises();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Properties"]'
    ) as HTMLElement;
    expect(dialog.querySelector('.cp-info-toggle')).toBeNull();
    expect(dialog.textContent).not.toContain('Page Facts');
    expect(dialog.querySelector('#properties-tags-input')).toBeTruthy();
    expect(dialog.textContent).toContain('Created');
    wrapper.unmount();
  });

  it('opens sidebar context Properties for a pending directory, materializes on tag add, and handles unsupported tags', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const notebook = useNotebookStore();
    expect(notebook.activeContentPath).toBe('Current.md');

    const pendingRow = wrapper.find('[data-base-path="Pending"]');
    await pendingRow.trigger('contextmenu');
    await flushPromises();
    const menu = document.body.querySelector(
      '[role="menu"][aria-label="Page actions"]'
    ) as HTMLElement;
    expect(menu).toBeTruthy();
    const propsButton = Array.from(menu.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Properties'
    ) as HTMLButtonElement;
    propsButton.click();
    await flushPromises();
    let dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Properties"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    // Open page and selection unchanged.
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(notebook.canGoBack).toBe(false);
    const input = dialog.querySelector('#properties-tags-input') as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect(dialog.querySelectorAll('.cp-tag-token')).toHaveLength(0);
    expect(dialog.textContent).toContain('What Links Here');
    expect(dialog.textContent).toContain('Other');
    expect(dialog.textContent).toContain('No outgoing links yet');
    expect(dialog.textContent).toContain('No related pages yet');
    expect(notebook.openInEdit).toBe(false);

    input.value = 'newtag';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushPromises();
    expect(state.savedTags.at(-1)).toEqual({ basePath: 'Pending', tags: ['newtag'] });
    expect(state.pendingMaterialized).toBe(true);
    dialog = document.body.querySelector('[role="dialog"][aria-label="Properties"]') as HTMLElement;
    expect(
      Array.from(dialog.querySelectorAll('.cp-tag-token')).map((token) => token.textContent?.trim())
    ).toEqual(['newtag×']);
    expect(dialog.textContent).toContain('2026');
    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();

    // Unsupported tags shape: input disabled and kept unchanged message.
    const oddRow = wrapper.find('[data-base-path="Odd"]');
    await oddRow.trigger('contextmenu');
    await flushPromises();
    const menu2 = document.body.querySelector(
      '[role="menu"][aria-label="Page actions"]'
    ) as HTMLElement;
    (
      Array.from(menu2.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === 'Properties'
      ) as HTMLButtonElement
    ).click();
    await flushPromises();
    const oddDialog = document.body.querySelector(
      '[role="dialog"][aria-label="Properties"]'
    ) as HTMLElement;
    const oddInput = oddDialog.querySelector('#properties-tags-input') as HTMLInputElement;
    expect(oddInput.disabled).toBe(true);
    expect(oddInput.getAttribute('placeholder')).toBe('Tags cannot be edited');
    expect(oddDialog.textContent).toContain(
      'This page’s tags use an unsupported format and are kept unchanged'
    );
    expect(oddDialog.querySelector('.cp-tag-remove')).toBeNull();
    expect(oddDialog.textContent).toContain('Unsupported format');
    // Esc closes without applying uncommitted text.
    oddDialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();
    expect(document.body.querySelector('[role="dialog"][aria-label="Properties"]')).toBeNull();
    expect(state.savedTags).toHaveLength(1);

    wrapper.unmount();
  });
});
