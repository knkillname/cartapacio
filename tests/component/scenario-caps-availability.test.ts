// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@core/features/index', async () => {
  const actual = await vi.importActual<typeof import('../../src/core/features/index')>(
    '../../src/core/features/index'
  );
  return {
    ...actual,
    CAPABILITIES: [
      ...actual.CAPABILITIES,
      {
        id: 'test-preview',
        label: 'Test Preview',
        description: 'Preview declarations unavailable in this build',
        defaultEnabled: true,
        availability: { kind: 'unavailable', reason: 'Preview engine is not installed' }
      }
    ],
    SHELL_PLUGINS: [
      ...actual.SHELL_PLUGINS,
      {
        id: 'test-global',
        label: 'Test Global Plugin',
        description: 'Unavailable global plugin integration',
        defaultEnabled: false,
        scope: 'global',
        availability: { kind: 'unavailable', reason: 'Global integration is unavailable' }
      },
      {
        id: 'test-notebook',
        label: 'Test Notebook Plugin',
        description: 'Unavailable notebook plugin integration',
        defaultEnabled: true,
        scope: 'notebook',
        availability: { kind: 'unavailable', reason: 'Notebook integration is unavailable' }
      }
    ]
  };
});

import NotebookSettingsDialog from '../../src/renderer/src/components/NotebookSettingsDialog.vue';
import PreferencesDialog from '../../src/renderer/src/components/PreferencesDialog.vue';
import { CAPABILITIES, SHELL_PLUGINS } from '@core/features/index';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useSettingsStore } from '../../src/renderer/src/stores/settings';
import type {
  AppPreferencesDto,
  NotebookSnapshotDto,
  PageReadResult
} from '../../src/core/model/app.js';

function requestedPreferences(): Record<string, boolean> {
  const requested: Record<string, boolean> = {};
  for (const descriptor of CAPABILITIES) requested[descriptor.id] = descriptor.defaultEnabled;
  for (const descriptor of SHELL_PLUGINS) requested[descriptor.id] = descriptor.defaultEnabled;
  requested['test-global'] = true;
  requested['test-preview'] = true;
  return requested;
}

function makeSnapshot(): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-availability' as never,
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
      activeFeatures: CAPABILITIES.filter(
        (descriptor) => descriptor.availability.kind === 'available' && descriptor.defaultEnabled
      ).map((descriptor) => descriptor.id),
      activePlugins: SHELL_PLUGINS.filter(
        (descriptor) => descriptor.availability.kind === 'available' && descriptor.defaultEnabled
      ).map((descriptor) => descriptor.id),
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
    if (channel === 'preferences:save') return state.preferences;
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

function overrideRow(dialog: Element, label: string): Element | undefined {
  return Array.from(dialog.querySelectorAll('.cp-settings-override')).find(
    (row) => row.querySelector('label')?.textContent?.trim() === label
  );
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('capability availability scenarios', () => {
  it('shows an unavailable capability row insensitive with its reason and without activating it', async () => {
    const state: BridgeState = {
      snapshot: makeSnapshot(),
      preferences: { colorTheme: 'automatic', requested: requestedPreferences() },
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
    const row = overrideRow(dialog, 'Test Preview');
    expect(row).toBeTruthy();
    expect(row?.textContent).toContain('Preview declarations unavailable in this build');
    expect(row?.textContent).toContain('Preview engine is not installed');
    const input = row?.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(input.checked).toBe(false);
    expect(notebook.snapshot?.config.activeFeatures).not.toContain('test-preview');
    expect(state.preferences.requested['test-preview']).toBe(true);
    wrapper.unmount();
  });
});

describe('shell plugin availability scenarios', () => {
  it('shows an unavailable global plugin row insensitive with its reason and retained preference', async () => {
    const state: BridgeState = {
      snapshot: makeSnapshot(),
      preferences: { colorTheme: 'automatic', requested: requestedPreferences() },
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
    const row =
      overrideRow(dialog, 'Test Global Plugin') ??
      Array.from(dialog.querySelectorAll('.cp-settings-row')).find(
        (candidate) =>
          candidate.querySelector('label')?.textContent?.trim() === 'Test Global Plugin'
      );
    expect(row).toBeTruthy();
    expect(row?.textContent).toContain('Unavailable global plugin integration');
    expect(row?.textContent).toContain('Global integration is unavailable');
    const input = row?.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(input.checked).toBe(true);
    expect(settings.preferences?.requested['test-global']).toBe(true);
    expect(notebook.snapshot?.config.activePlugins).not.toContain('test-global');
    wrapper.unmount();
  });

  it('shows an unavailable notebook plugin row insensitive with its reason and without activating it', async () => {
    const state: BridgeState = {
      snapshot: makeSnapshot(),
      preferences: { colorTheme: 'automatic', requested: requestedPreferences() },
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
    const row = overrideRow(dialog, 'Test Notebook Plugin');
    expect(row).toBeTruthy();
    expect(row?.textContent).toContain('Unavailable notebook plugin integration');
    expect(row?.textContent).toContain('Notebook integration is unavailable');
    const input = row?.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(input.checked).toBe(false);
    expect(notebook.snapshot?.config.activePlugins).not.toContain('test-notebook');
    wrapper.unmount();
  });
});
