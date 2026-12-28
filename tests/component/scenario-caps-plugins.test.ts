// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import NotebookSettingsDialog from '../../src/renderer/src/components/NotebookSettingsDialog.vue';
import PreferencesDialog from '../../src/renderer/src/components/PreferencesDialog.vue';
import { CAPABILITIES, SHELL_PLUGINS } from '../../src/core/features/index';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useSettingsStore } from '../../src/renderer/src/stores/settings';
import type {
  AppPreferencesDto,
  NotebookSnapshotDto,
  PageReadResult
} from '../../src/core/model/app.js';

function defaultPreferences(): AppPreferencesDto {
  const requested: Record<string, boolean> = {};
  for (const descriptor of CAPABILITIES) requested[descriptor.id] = descriptor.defaultEnabled;
  for (const descriptor of SHELL_PLUGINS) requested[descriptor.id] = descriptor.defaultEnabled;
  return { colorTheme: 'automatic', requested };
}

function makeSnapshot(): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-plugins' as never,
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
      activeFeatures: ['toc', 'math', 'mermaid', 'page-information', 'tables'],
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
  snapshot: NotebookSnapshotDto;
  preferences: AppPreferencesDto;
  calls: { channel: string; payload: unknown }[];
}

function installBridge(state: BridgeState) {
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
      };
    }
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'preferences:load') return state.preferences;
    if (channel === 'preferences:save') {
      const data = payload as { requested?: Record<string, unknown> };
      if (data.requested) {
        state.preferences = {
          ...state.preferences,
          requested: {
            ...state.preferences.requested,
            ...(data.requested as Record<string, boolean>)
          }
        };
      }
      return state.preferences;
    }
    if (channel === 'notebook:refresh') return state.snapshot;
    if (channel === 'links:classify') return {};
    if (channel === 'pages:read') {
      return {
        kind: 'content',
        contentPath: 'Current.md' as never,
        basePath: 'Current' as never,
        title: 'Current',
        displayTitle: 'Current',
        body: '# Current\n',
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'h', size: 10, mtimeMs: 1, exists: true }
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

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('shell plugin keyboard accessibility scenarios', () => {
  it('makes global plugin switches keyboard reachable, labelled, togglable, and dismissible with Esc', async () => {
    const state: BridgeState = {
      snapshot: makeSnapshot(),
      preferences: defaultPreferences(),
      calls: []
    };
    installBridge(state);
    const notebook = useNotebookStore();
    notebook.applySnapshot(state.snapshot);
    const settings = useSettingsStore();
    await settings.openPreferences();
    const wrapper = mount(PreferencesDialog, { attachTo: document.body });
    await settle();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Preferences"]'
    ) as HTMLElement;
    const row = Array.from(dialog.querySelectorAll('.cp-settings-row')).find(
      (candidate) => candidate.querySelector('label')?.textContent?.trim() === 'Breadcrumbs'
    );
    expect(row).toBeTruthy();
    const input = row!.querySelector('input[role="switch"]') as HTMLInputElement;
    const label = row!.querySelector('label') as HTMLLabelElement;
    expect(input.disabled).toBe(false);
    expect(label.htmlFor).toBe(input.id);
    expect(input.id).not.toBe('');
    expect(row!.textContent).toContain(
      'Show clickable page hierarchy breadcrumbs below the header'
    );
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)?.textContent).toContain(
      'clickable page hierarchy'
    );
    input.focus();
    expect(document.activeElement).toBe(input);
    input.click();
    await settle();
    expect(state.preferences.requested.breadcrumbs).toBe(true);
    expect(state.calls.some((call) => call.channel === 'preferences:save')).toBe(true);

    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    last.focus();
    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    );
    expect(document.activeElement).toBe(first);
    first.focus();
    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })
    );
    expect(document.activeElement).toBe(last);
    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    await settle();
    expect(document.body.querySelector('[role="dialog"][aria-label="Preferences"]')).toBeNull();
    wrapper.unmount();
  });

  it('makes notebook-scoped plugin switches keyboard reachable, labelled, and dismissible with Esc', async () => {
    const state: BridgeState = {
      snapshot: makeSnapshot(),
      preferences: defaultPreferences(),
      calls: []
    };
    installBridge(state);
    const notebook = useNotebookStore();
    notebook.applySnapshot(state.snapshot);
    const settings = useSettingsStore();
    await settings.openNotebookSettings();
    const wrapper = mount(NotebookSettingsDialog, { attachTo: document.body });
    await settle();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Notebook Settings"]'
    ) as HTMLElement;
    const pluginSection = dialog.querySelector('section[aria-label="Plugins"]') as HTMLElement;
    expect(pluginSection).toBeTruthy();
    const rows = Array.from(pluginSection.querySelectorAll('.cp-settings-override'));
    const notebookPlugins = SHELL_PLUGINS.filter((plugin) => plugin.scope === 'notebook');
    expect(rows).toHaveLength(notebookPlugins.length);
    expect(pluginSection.textContent).not.toContain('Breadcrumbs');
    const ids = new Set<string>();
    for (const plugin of notebookPlugins) {
      const row = rows.find(
        (candidate) => candidate.querySelector('label')?.textContent?.trim() === plugin.label
      );
      expect(row, plugin.id).toBeTruthy();
      const input = row!.querySelector('input[role="switch"]') as HTMLInputElement;
      const label = row!.querySelector('label') as HTMLLabelElement;
      expect(input.disabled).toBe(false);
      expect(label.htmlFor).toBe(input.id);
      ids.add(input.id);
      expect(row!.textContent).toContain(plugin.description);
      const describedBy = input.getAttribute('aria-describedby');
      expect(describedBy).toBeTruthy();
      expect(document.getElementById(describedBy!)?.textContent).toContain(plugin.description);
      input.focus();
      expect(document.activeElement).toBe(input);
    }
    expect(ids.size).toBe(notebookPlugins.length);

    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    last.focus();
    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    );
    expect(document.activeElement).toBe(first);
    first.focus();
    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })
    );
    expect(document.activeElement).toBe(last);
    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    await settle();
    expect(
      document.body.querySelector('[role="dialog"][aria-label="Notebook Settings"]')
    ).toBeNull();
    wrapper.unmount();
  });
});
