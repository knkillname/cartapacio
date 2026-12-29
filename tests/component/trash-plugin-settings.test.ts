// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MainMenu from '../../src/renderer/src/components/MainMenu.vue';
import NotebookSettingsDialog from '../../src/renderer/src/components/NotebookSettingsDialog.vue';
import { CAPABILITIES, SHELL_PLUGINS, pluginDescriptorFor } from '../../src/core/features/index';
import { parsePoCatalog } from '../../src/core/i18n/index';
import { setLocaleCatalog, t } from '../../src/renderer/src/i18n/index';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useResourcesStore } from '../../src/renderer/src/stores/resources';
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
    workspaceId: 'ws-trash-plugin' as never,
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
      activeFeatures: ['tables'],
      activePlugins: ['journal', 'trash'],
      capabilityOverrideIds: [],
      pluginOverrideIds: [],
      trashRetention: null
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
  calls: { channel: string; payload: unknown; workspaceId?: string | undefined }[];
}

function installBridge(state: BridgeState) {
  const request = vi.fn(async (channel: string, payload?: unknown, workspaceId?: string) => {
    state.calls.push({ channel, payload, workspaceId });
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
    if (channel === 'app:get-toc-open') return { open: true };
    if (channel === 'preferences:load') return state.preferences;
    if (channel === 'links:classify') return {};
    if (channel === 'resources:list') return [];
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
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
    if (channel === 'config:update') {
      const edit = (payload as { edit: Record<string, unknown> }).edit;
      const nextConfig = {
        ...state.snapshot.config,
        pluginOverrides: { ...state.snapshot.config.pluginOverrides }
      };
      if (edit.kind === 'set-trash-retention') {
        nextConfig.trashRetention = edit.retention as string | null;
      } else if (edit.kind === 'set-plugin-override') {
        nextConfig.pluginOverrides[String(edit.id)] = Boolean(edit.enabled);
        const active = new Set(nextConfig.activePlugins);
        if (edit.enabled) active.add(String(edit.id));
        else active.delete(String(edit.id));
        nextConfig.activePlugins = [...active];
      } else if (edit.kind === 'remove-plugin-override') {
        delete nextConfig.pluginOverrides[String(edit.id)];
        const active = new Set(nextConfig.activePlugins);
        active.add('trash');
        nextConfig.activePlugins = [...active];
      }
      state.snapshot = {
        ...state.snapshot,
        config: nextConfig,
        generation: state.snapshot.generation + 1
      };
      return { ...state.snapshot, changed: true };
    }
    if (channel === 'pages:delete') {
      return {
        snapshot: state.snapshot,
        deleted: {
          basePath: 'Current',
          contentBytes: null,
          directories: [],
          files: []
        },
        trashId: null
      };
    }
    if (channel === 'resources:delete') {
      return {
        id: null,
        relativePath: 'diagram.png',
        deleted: { path: 'Current/diagram.png', bytes: new Uint8Array([1, 2, 3]) },
        resources: [],
        snapshot: state.snapshot
      };
    }
    if (channel === 'resources:restore-deleted') {
      return state.snapshot;
    }
    if (channel === 'pages:restore-deleted') return state.snapshot;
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
  setLocaleCatalog(null);
  document.body.innerHTML = '';
});
afterEach(() => {
  setLocaleCatalog(null);
});

describe('Trash plugin menu visibility', () => {
  it('hides Trash without an active notebook or active plugin and shows it otherwise', async () => {
    const hidden = mount(MainMenu, {
      props: { hasNotebook: false, journalActive: false, trashActive: false }
    });
    await hidden.find('button[aria-label="Main Menu"]').trigger('click');
    expect(hidden.text()).not.toContain('Trash');
    const disabled = mount(MainMenu, {
      props: { hasNotebook: true, journalActive: false, trashActive: false }
    });
    await disabled.find('button[aria-label="Main Menu"]').trigger('click');
    expect(disabled.text()).not.toContain('Trash');
    const shown = mount(MainMenu, {
      props: { hasNotebook: true, journalActive: false, trashActive: true }
    });
    await shown.find('button[aria-label="Main Menu"]').trigger('click');
    expect(shown.text()).toContain('Trash');
  });
});

describe('Trash retention settings controls', () => {
  it('shows the static plugin row, switch and drop-down with 30d default and format-preserving edits', async () => {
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
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('Trash');
    const switchInput = dialog.querySelector(
      '.cp-settings-trash-retention input[role="switch"]'
    ) as HTMLInputElement;
    expect(switchInput).toBeTruthy();
    expect(switchInput.checked).toBe(false);
    const select = dialog.querySelector('#settings-trash-retention') as HTMLSelectElement;
    expect(select).toBeTruthy();
    expect(select.disabled).toBe(true);
    expect(Array.from(select.options).map((option) => option.value)).toEqual([
      '1h',
      '1d',
      '3d',
      '7d',
      '14d',
      '30d'
    ]);

    switchInput.click();
    await settle();
    expect(state.snapshot.config.trashRetention).toBe('30d');
    const editCall = state.calls.find(
      (call) =>
        call.channel === 'config:update' &&
        (call.payload as { edit?: { kind?: string } }).edit?.kind === 'set-trash-retention'
    ) as { payload: { edit: { retention: string | null } } };
    expect(editCall.payload.edit.retention).toBe('30d');
    const updatedSelect = dialog.querySelector('#settings-trash-retention') as HTMLSelectElement;
    expect(updatedSelect.disabled).toBe(false);
    expect(updatedSelect.value).toBe('30d');

    updatedSelect.value = '7d';
    updatedSelect.dispatchEvent(new Event('change'));
    await settle();
    expect(state.snapshot.config.trashRetention).toBe('7d');

    const updatedSwitch = dialog.querySelector(
      '.cp-settings-trash-retention input[role="switch"]'
    ) as HTMLInputElement;
    updatedSwitch.click();
    await settle();
    expect(state.snapshot.config.trashRetention).toBeNull();

    await settings.updateConfig({ kind: 'set-plugin-override', id: 'trash', enabled: false });
    await settle();
    expect(dialog.querySelector('#settings-trash-retention')).toBeNull();
    const trashRow = Array.from(dialog.querySelectorAll('.cp-settings-override')).find((row) =>
      row.textContent?.includes('Trash')
    );
    expect(trashRow).toBeTruthy();
    wrapper.unmount();
  });

  it('localizes the Trash plugin identity in every shipped locale', () => {
    const descriptor = pluginDescriptorFor('trash')!;
    const locales = ['es', 'fr', 'de', 'pt_BR', 'it'] as const;
    for (const locale of locales) {
      setLocaleCatalog(
        parsePoCatalog(readFileSync(`po/${locale}/LC_MESSAGES/cartapacio.po`, 'utf8'), locale)
      );
      expect(t(descriptor.label), `${locale} label`).not.toBe(descriptor.label);
      expect(t(descriptor.description), `${locale} description`).not.toBe(descriptor.description);
    }
  });
});

describe('memory-only Undo when the Trash plugin is inactive', () => {
  it('deletes and restores pages and resources without a persistent Trash id', async () => {
    const state: BridgeState = {
      snapshot: makeSnapshot(),
      preferences: defaultPreferences(),
      calls: []
    };
    state.snapshot.config.activePlugins = ['journal'];
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const deleted = await notebook.deletePage('Current');
    expect(deleted?.trashId).toBeNull();
    await notebook.restoreDeleted(deleted!.deleted, deleted!.trashId);
    const restorePageCall = state.calls.find((call) => call.channel === 'pages:restore-deleted');
    expect(restorePageCall?.payload).toMatchObject({ trashId: null });

    const app = useAppStore();
    const resources = useResourcesStore();
    await notebook.openContentPath('Current.md');
    await resources.open();
    await resources.remove('diagram.png');
    const resourceToast = app.toasts.at(-1)!;
    expect(resourceToast.onAction).toBeTypeOf('function');
    await resourceToast.onAction?.();
    await settle();
    const restoreResourceCall = state.calls.find(
      (call) => call.channel === 'resources:restore-deleted'
    );
    expect(restoreResourceCall?.payload).toMatchObject({
      trashId: null,
      snapshot: { path: 'Current/diagram.png' }
    });
  });
});
