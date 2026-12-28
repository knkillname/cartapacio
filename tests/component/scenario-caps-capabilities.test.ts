// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import NotebookSettingsDialog from '../../src/renderer/src/components/NotebookSettingsDialog.vue';
import PreferencesDialog from '../../src/renderer/src/components/PreferencesDialog.vue';
import ReadView from '../../src/renderer/src/components/ReadView.vue';
import { CAPABILITIES, SHELL_PLUGINS } from '../../src/core/features/index';
import { clearMermaidCache } from '../../src/renderer/src/read/mermaid';
import { clearMathCache } from '../../src/renderer/src/read/math';
import { useAppStore } from '../../src/renderer/src/stores/app';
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

function makeSnapshot(
  activeFeatures = ['tables', 'math', 'mermaid'],
  activePlugins = ['tasks-explorer', 'journal']
): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-capabilities' as never,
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
      const data = payload as { colorTheme?: string; requested?: Record<string, unknown> };
      if (data.colorTheme)
        state.preferences = { ...state.preferences, colorTheme: data.colorTheme };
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
    if (channel === 'config:update') {
      const data = payload as { edit: Record<string, unknown> };
      const edit = data.edit;
      if (edit.kind === 'set-capability-override') {
        state.snapshot = {
          ...state.snapshot,
          config: {
            ...state.snapshot.config,
            capabilityOverrides: {
              ...state.snapshot.config.capabilityOverrides,
              [String(edit.id)]: Boolean(edit.enabled)
            }
          }
        };
      }
      return { ...state.snapshot, changed: true };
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
  clearMathCache();
  clearMermaidCache();
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
});

describe('markdown capability scenarios', () => {
  it('omits Markdown capability controls from Preferences while keeping Color Theme available', async () => {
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
    expect(dialog).toBeTruthy();
    expect(dialog.querySelector('#preferences-color-theme')).toBeTruthy();
    expect(dialog.querySelectorAll('.cp-settings-override')).toHaveLength(0);
    const rowLabels = Array.from(dialog.querySelectorAll('.cp-settings-row label')).map((label) =>
      label.textContent?.trim()
    );
    expect(rowLabels).toContain('Breadcrumbs');
    for (const descriptor of CAPABILITIES) {
      expect(rowLabels).not.toContain(descriptor.label);
      expect(dialog.textContent).not.toContain(descriptor.description);
    }
    wrapper.unmount();
  });

  it('makes every capability toggle keyboard reachable with labels, focus indicators, and Esc dismissal', async () => {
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
    const capabilitySection = dialog.querySelector(
      'section[aria-label="Capabilities"]'
    ) as HTMLElement;
    expect(capabilitySection).toBeTruthy();
    const rows = Array.from(capabilitySection.querySelectorAll('.cp-settings-override'));
    expect(rows).toHaveLength(CAPABILITIES.length);
    const ids = new Set<string>();
    for (const descriptor of CAPABILITIES) {
      const row = rows.find(
        (candidate) => candidate.querySelector('label')?.textContent?.trim() === descriptor.label
      );
      expect(row, descriptor.id).toBeTruthy();
      const input = row!.querySelector('input[role="switch"]') as HTMLInputElement;
      const label = row!.querySelector('label') as HTMLLabelElement;
      expect(input, descriptor.id).toBeTruthy();
      expect(input.disabled).toBe(false);
      expect(input.id).not.toBe('');
      ids.add(input.id);
      expect(label.htmlFor).toBe(input.id);
      expect(row!.textContent).toContain(descriptor.description);
      const describedBy = input.getAttribute('aria-describedby');
      expect(describedBy).toBeTruthy();
      expect(document.getElementById(describedBy!)?.textContent).toContain(descriptor.description);
      input.focus();
      expect(document.activeElement).toBe(input);
    }
    expect(ids.size).toBe(CAPABILITIES.length);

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

    const styles = readFileSync('src/renderer/src/styles.css', 'utf8');
    expect(styles).toMatch(/:focus-visible\s*\{[^}]*outline:\s*var\(--cp-focus-ring\)/su);

    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    await settle();
    expect(
      document.body.querySelector('[role="dialog"][aria-label="Notebook Settings"]')
    ).toBeNull();
    wrapper.unmount();
  });

  it('renders capability preview elements inside Markdown flow and falls back when rendering fails', async () => {
    const state: BridgeState = {
      snapshot: makeSnapshot(['tables', 'math', 'mermaid']),
      preferences: defaultPreferences(),
      calls: []
    };
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    useAppStore().applyCurrentTheme();
    const body = `Before formula and diagram.

Inline $x^2$ and bad $\\unknowncommand$.

\`\`\`mermaid
flowchart LR
A[Start] --> B[End]
\`\`\`

\`\`\`mermaid
notADiagram
A --> B
\`\`\`

After both previews.
`;
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const article = wrapper.find('article[aria-label="Page content"]');
    expect(article.find('.cp-math-inline').exists()).toBe(true);
    expect(article.find('.cp-math-fallback').text()).toContain('\\unknowncommand');
    expect(article.find('.cp-mermaid svg').exists()).toBe(true);
    const mermaidFallback = article.find('.cp-mermaid-fallback');
    expect(mermaidFallback.exists()).toBe(true);
    expect(mermaidFallback.find('.cp-code-block').text()).toContain('notADiagram');
    expect(mermaidFallback.text()).toContain('Diagram could not be rendered');
    expect(article.text()).toContain('Before formula and diagram.');
    expect(article.text()).toContain('After both previews.');
    wrapper.unmount();
  });
});
