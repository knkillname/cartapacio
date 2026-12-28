// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import PreferencesDialog from '../../src/renderer/src/components/PreferencesDialog.vue';
import ReadView from '../../src/renderer/src/components/ReadView.vue';
import {
  BODY_TEXT_MIN_CONTRAST,
  COLOR_THEMES,
  contrastRatio,
  derivePalette,
  paletteToCssVariables,
  rgb,
  rgbFromHex,
  rgbToHex
} from '../../src/core/theme/index.js';
import type {
  AppPreferencesDto,
  NotebookOpenResult,
  NotebookSnapshotDto
} from '../../src/core/model/app.js';
import type { SystemAppearance } from '../../src/core/model/types.js';
import { clearMathCache } from '../../src/renderer/src/read/math';
import { clearMermaidCache } from '../../src/renderer/src/read/mermaid';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useSettingsStore } from '../../src/renderer/src/stores/settings';

const styles = readFileSync(join(process.cwd(), 'src/renderer/src/styles.css'), 'utf8');
const themeStyles = readFileSync(join(process.cwd(), 'src/renderer/src/styles/theme.css'), 'utf8');
const settingsStyles = readFileSync(
  join(process.cwd(), 'src/renderer/src/styles/settings.css'),
  'utf8'
);
const mathStyles = readFileSync(join(process.cwd(), 'src/renderer/src/styles/math.css'), 'utf8');
const mermaidStyles = readFileSync(
  join(process.cwd(), 'src/renderer/src/styles/mermaid.css'),
  'utf8'
);
const editorStyles = readFileSync(
  join(process.cwd(), 'src/renderer/src/styles/editor.css'),
  'utf8'
);

function makeSnapshot(): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-theme' as never,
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
      activeFeatures: ['tables', 'toc', 'math', 'mermaid'],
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

interface State {
  body: string;
  preferences: AppPreferencesDto;
  appearance: SystemAppearance;
  writes: { channel: string; payload: unknown }[];
  calls: { channel: string; payload: unknown }[];
}

function freshState(body = '# Current\n'): State {
  return {
    body,
    preferences: { colorTheme: 'automatic', requested: {} },
    appearance: { dark: false, highContrast: false, textScale: 1 },
    writes: [],
    calls: []
  };
}

function installBridge(state: State) {
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    state.calls.push({ channel, payload });
    if (
      channel === 'pages:save' ||
      channel === 'pages:rename' ||
      channel === 'pages:delete' ||
      channel === 'pages:move' ||
      channel === 'pages:create-untitled' ||
      channel === 'config:update'
    ) {
      state.writes.push({ channel, payload });
    }
    if (channel === 'app:get-appearance') return state.appearance;
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') return { open: false };
    if (channel === 'notebook:get-snapshot') {
      return {
        snapshot: makeSnapshot(),
        opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
        notices: []
      } satisfies NotebookOpenResult;
    }
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'notebook:refresh') return makeSnapshot();
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'recovery:capture' || channel === 'recovery:discard') return { ok: true };
    if (channel === 'preferences:load') return state.preferences;
    if (channel === 'preferences:save') {
      const data = payload as { colorTheme?: string; requested?: Record<string, unknown> };
      state.preferences = {
        colorTheme: data.colorTheme ?? state.preferences.colorTheme,
        requested: {
          ...state.preferences.requested,
          ...((data.requested ?? {}) as Record<string, boolean>)
        }
      };
      return state.preferences;
    }
    if (channel === 'links:classify') {
      return {
        'other.md': {
          presentation: { kind: 'available' },
          action: { kind: 'open-page', relativePath: 'other.md' }
        },
        'missing.md': {
          presentation: { kind: 'broken', reason: 'missing-page' },
          action: { kind: 'open-missing-page', contentPath: 'Missing.md' }
        },
        'https://example.com': {
          presentation: { kind: 'available' },
          action: { kind: 'open-external', url: 'https://example.com' }
        }
      };
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      const body = data.contentPath === 'Current.md' ? state.body : '# Other\n';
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

async function settle(): Promise<void> {
  await flushPromises();
  await flushPromises();
  await nextTick();
  await nextTick();
}

function resetDocument(): void {
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-polarity');
  document.documentElement.removeAttribute('data-high-contrast');
}

function cssColor(name: string): string {
  return document.documentElement.style.getPropertyValue(name);
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
  resetDocument();
  clearMathCache();
  clearMermaidCache();
});

describe('reading color theme preferences', () => {
  it('displays the complete selected theme name without truncation', async () => {
    const state = freshState();
    state.preferences = { colorTheme: 'solarized-light', requested: {} };
    installBridge(state);
    const app = useAppStore();
    const settings = useSettingsStore();
    await settings.initialize();
    expect(app.colorTheme).toBe('solarized-light');
    await settings.openPreferences();
    const wrapper = mount(PreferencesDialog, { attachTo: document.body });
    await settle();
    const select = document.body.querySelector('#preferences-color-theme') as HTMLSelectElement;
    expect(select).toBeTruthy();
    expect(select.value).toBe('solarized-light');
    expect(select.selectedOptions[0]?.textContent?.trim()).toBe('Solarized Light');
    const labels = Array.from(select.options).map((option) => option.textContent?.trim() ?? '');
    expect(labels).toHaveLength(15);
    expect(labels).toContain('Gruvbox Light');
    expect(labels).toContain('GitHub Dark');
    expect(labels.every((label) => label.length > 0)).toBe(true);
    expect(settingsStyles).toMatch(
      /\.cp-settings-select\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*220px;/u
    );
    expect(settingsStyles).not.toMatch(/\.cp-settings-select[^}]*text-overflow:\s*ellipsis/u);
    wrapper.unmount();
  });

  it('persists the selected color theme app-wide across restarts without touching notebook files', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await settle();
    const app = useAppStore();
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const item = wrapper
      .findAll('[role="menuitem"]')
      .find((entry) => entry.text().trim() === 'Preferences');
    expect(item).toBeTruthy();
    await item!.trigger('click');
    await settle();
    const select = document.body.querySelector('#preferences-color-theme') as HTMLSelectElement;
    select.value = 'dracula';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(state.preferences.colorTheme).toBe('dracula');
    expect(app.colorTheme).toBe('dracula');
    expect(document.documentElement.dataset.theme).toBe('dracula');
    expect(state.writes).toEqual([]);
    wrapper.unmount();

    setActivePinia(createPinia());
    resetDocument();
    installBridge(state);
    const restarted = mount(App, { attachTo: document.body });
    await settle();
    const restartedApp = useAppStore();
    const restartedSettings = useSettingsStore();
    await restartedSettings.initialize();
    expect(restartedApp.colorTheme).toBe('dracula');
    expect(document.documentElement.dataset.theme).toBe('dracula');
    expect(state.preferences.colorTheme).toBe('dracula');
    expect(state.writes).toEqual([]);
    restarted.unmount();
  });
});

describe('reading color theme behavior in Read view', () => {
  it('respects runtime system colors and accent for the Automatic theme', async () => {
    const body = '# Heading\n\nText with [Other](other.md).\n';
    const state = freshState(body);
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.handleAppearanceChanged({
      dark: true,
      highContrast: false,
      textScale: 1,
      foreground: '#eeeeee',
      background: '#101010',
      accent: '#ff6600'
    });
    const expected = derivePalette(
      rgb(0xee, 0xee, 0xee),
      rgb(0x10, 0x10, 0x10),
      rgb(0xff, 0x66, 0x00),
      false
    );
    expect(document.documentElement.dataset.theme).toBe('automatic');
    expect(document.documentElement.dataset.polarity).toBe('dark');
    expect(cssColor('--cp-page-bg')).toBe('#101010');
    expect(cssColor('--cp-ink')).toBe('#eeeeee');
    expect(cssColor('--cp-link')).toBe(rgbToHex(expected.link));
    expect(cssColor('--cp-page-bg')).toBe(rgbToHex(expected.background));
    for (const [name, value] of Object.entries(paletteToCssVariables(expected))) {
      expect(cssColor(name), name).toBe(value);
    }
    for (const role of [
      '--cp-ink',
      '--cp-secondary-ink',
      '--cp-heading',
      '--cp-link',
      '--cp-link-broken',
      '--cp-task-checked',
      '--cp-task-unchecked',
      '--cp-syntax-keyword'
    ]) {
      const color = rgbFromHex(cssColor(role));
      expect(color, role).not.toBeNull();
      expect(contrastRatio(color!, expected.background), role).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
    }
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    expect(wrapper.find('article.cp-read-view').exists()).toBe(true);
    expect(wrapper.find('h1').text()).toBe('Heading');
    expect(wrapper.find('a.cp-link').classes()).toContain('cp-link');
    wrapper.unmount();
  });

  it('keeps Automatic headings syntax roles and task markers colorblind-safe in Read view', async () => {
    const body = `# Heading

- [ ] Pending task
- [x] Done task

\`\`\`ts
const answer: number = 42;
// comment
\`\`\`
`;
    const state = freshState(body);
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.applyCurrentTheme();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const heading = rgbFromHex(cssColor('--cp-heading'))!;
    expect(heading.blue).toBeGreaterThan(heading.red);
    expect(heading.blue).toBeGreaterThan(heading.green);
    const pendingColor = rgbFromHex(cssColor('--cp-task-unchecked'))!;
    const doneColor = rgbFromHex(cssColor('--cp-task-checked'))!;
    expect(pendingColor.red).toBeGreaterThan(pendingColor.green);
    expect(pendingColor.red).toBeGreaterThan(pendingColor.blue);
    expect(doneColor.green).toBeGreaterThan(doneColor.red);
    expect(doneColor.green).toBeGreaterThan(doneColor.blue);
    const pending = wrapper.find('.cp-task-marker--pending');
    const done = wrapper.find('.cp-task-marker--done');
    expect(pending.text()).toBe('☒');
    expect(done.text()).toBe('☑');
    expect(pending.attributes('aria-label')).toBe('Pending task');
    expect(done.attributes('aria-label')).toBe('Completed task');
    const syntaxVars = [
      '--cp-syntax-keyword',
      '--cp-syntax-type',
      '--cp-syntax-function',
      '--cp-syntax-string',
      '--cp-syntax-number',
      '--cp-syntax-comment'
    ].map((name) => cssColor(name));
    expect(new Set(syntaxVars).size).toBeGreaterThanOrEqual(5);
    const blockSurface = rgbFromHex(cssColor('--cp-code-block-surface'))!;
    for (const value of syntaxVars) {
      expect(contrastRatio(rgbFromHex(value)!, blockSurface)).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
    }
    expect(wrapper.find('.cp-syntax-keyword').text()).toBe('const');
    wrapper.unmount();
  });

  it('keeps neutral Adwaita chrome variables when named themes control polarity', async () => {
    const state = freshState();
    installBridge(state);
    const app = useAppStore();
    app.setColorTheme('monokai');
    expect(document.documentElement.dataset.theme).toBe('monokai');
    expect(document.documentElement.dataset.polarity).toBe('dark');
    expect(document.documentElement.style.getPropertyValue('--cp-chrome-bg')).toBe('');
    expect(document.documentElement.style.getPropertyValue('--cp-chrome-ink')).toBe('');
    expect(styles).toMatch(
      /:root\[data-polarity='dark'\]\s*\{[^}]*--cp-chrome-bg:\s*#242424;[^}]*--cp-chrome-bg-alt:\s*#1e1e1e;[^}]*--cp-chrome-ink:\s*#f6f5f4;/u
    );
    expect(styles).toMatch(
      /:root\[data-polarity='light'\]\s*\{[^}]*--cp-chrome-bg:\s*#f6f5f4;[^}]*--cp-chrome-bg-alt:\s*#ffffff;[^}]*--cp-chrome-ink:\s*#2e3436;/u
    );
    expect(styles).toMatch(/\.cp-app\s*\{[^}]*background:\s*var\(--cp-chrome-bg\)/u);
    expect(styles).toMatch(/\.cp-header\s*\{[^}]*background:\s*var\(--cp-chrome-bg-alt\)/u);
    expect(styles).toMatch(/\.cp-sidebar\s*\{[^}]*background:\s*var\(--cp-chrome-bg\)/u);
    expect(styles).toMatch(
      /\.cp-modal\s*\{[^}]*background:\s*var\(--cp-chrome-bg-alt\);[^}]*color:\s*var\(--cp-chrome-ink\)/u
    );
    expect(editorStyles).toMatch(
      /\.cp-editor-host \.cm-editor\s*\{[^}]*background:\s*transparent;[^}]*color:\s*var\(--cp-chrome-ink\)/u
    );
    app.setColorTheme('github-light');
    expect(document.documentElement.dataset.polarity).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--cp-chrome-bg')).toBe('');
  });

  it('colors the entire Read-view page with a named theme without changing note files', async () => {
    const body = `# Heading

Paragraph with [Other](other.md), \`inline code\`, *emphasis*, and **strong**.

> quote

- [ ] task

---

\`\`\`ts
const answer = 42;
\`\`\`
`;
    const state = freshState(body);
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.setColorTheme('dracula');
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    expect(document.documentElement.dataset.theme).toBe('dracula');
    expect(document.documentElement.dataset.polarity).toBe('dark');
    const dracula = derivePalette(
      rgb(0x20, 0x20, 0x20),
      rgb(255, 255, 255),
      rgb(0x1c, 0x71, 0xd8),
      false,
      'dracula'
    );
    for (const [name, value] of Object.entries(paletteToCssVariables(dracula))) {
      expect(cssColor(name), name).toBe(value);
    }
    const article = wrapper.find('article.cp-read-view');
    expect(article.exists()).toBe(true);
    expect(article.find('h1').text()).toBe('Heading');
    expect(article.find('a.cp-link').exists()).toBe(true);
    expect(article.find('code.cp-inline-code').text()).toBe('inline code');
    expect(article.find('pre.cp-code-block').exists()).toBe(true);
    expect(article.find('.cp-task-marker').exists()).toBe(true);
    expect(article.find('hr.cp-rule').exists()).toBe(true);
    expect(themeStyles).toMatch(
      /\.cp-content:has\(> \.cp-read-view\)\s*\{[^}]*background:\s*var\(--cp-page-bg/u
    );
    expect(styles).toMatch(
      /\.cp-read-view\s*\{[^}]*background:\s*var\(--cp-page-bg[^}]*color:\s*var\(--cp-ink/u
    );
    expect(state.writes).toEqual([]);

    app.setColorTheme('github-light');
    await settle();
    expect(document.documentElement.dataset.theme).toBe('github-light');
    expect(document.documentElement.dataset.polarity).toBe('light');
    expect(cssColor('--cp-page-bg')).toBe('#ffffff');
    expect(cssColor('--cp-ink')).toBe('#1f2328');
    expect(wrapper.find('article.cp-read-view').exists()).toBe(true);
    expect(wrapper.find('h1').text()).toBe('Heading');
    expect(state.writes).toEqual([]);
    wrapper.unmount();
  });

  it('themes pipe tables with the active color theme and high contrast settings', async () => {
    const body = '| Name | Value |\n| --- | --- |\n| [Other](other.md) | `code` |\n';
    const state = freshState(body);
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.setColorTheme('solarized-dark');
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const table = wrapper.find('table.cp-table');
    expect(table.exists()).toBe(true);
    expect(table.find('a.cp-link').exists()).toBe(true);
    expect(table.find('code.cp-inline-code').text()).toBe('code');
    const solarized = derivePalette(
      rgb(0x20, 0x20, 0x20),
      rgb(255, 255, 255),
      rgb(0x1c, 0x71, 0xd8),
      false,
      'solarized-dark'
    );
    expect(cssColor('--cp-rule')).toBe(rgbToHex(solarized.rule));
    expect(cssColor('--cp-link')).toBe(rgbToHex(solarized.link));
    expect(cssColor('--cp-link-broken')).toBe(rgbToHex(solarized.brokenLink));
    expect(cssColor('--cp-code-block-surface')).toBe(rgbToHex(solarized.codeBlockSurface));
    expect(styles).toMatch(
      /\.cp-table th,\s*\.cp-table td\s*\{[^}]*border:\s*1px solid var\(--cp-rule/u
    );

    app.setColorTheme('github-light');
    await settle();
    expect(cssColor('--cp-rule')).not.toBe(rgbToHex(solarized.rule));
    expect(cssColor('--cp-link')).not.toBe(rgbToHex(solarized.link));
    expect(wrapper.find('table.cp-table').exists()).toBe(true);
    expect(wrapper.find('thead th').text()).toBe('Name');

    app.handleAppearanceChanged({ dark: false, highContrast: true, textScale: 1 });
    await settle();
    expect(document.documentElement.dataset.highContrast).toBe('true');
    expect(cssColor('--cp-high-contrast')).toBe('1');
    expect(cssColor('--cp-link')).toBe(cssColor('--cp-ink'));
    expect(cssColor('--cp-link-broken')).toBe(cssColor('--cp-ink'));
    expect(wrapper.find('table.cp-table').exists()).toBe(true);
    expect(wrapper.find('a.cp-link-broken').exists()).toBe(false);
    expect(wrapper.find('a.cp-link').exists()).toBe(true);
    wrapper.unmount();
  });

  it('inherits the themed page background and foreground in math and Mermaid capabilities', async () => {
    const body = `Before $x^2$ after.

$$y^2$$

\`\`\`mermaid
flowchart LR
A[Start] --> B[End]
\`\`\`
`;
    const state = freshState(body);
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.setColorTheme('monokai');
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    await settle();
    expect(document.documentElement.dataset.theme).toBe('monokai');
    expect(cssColor('--cp-page-bg')).toBe('#272822');
    expect(cssColor('--cp-ink')).toBe('#f8f8f2');
    const inlineMath = wrapper.find('.cp-math-inline');
    expect(inlineMath.exists()).toBe(true);
    expect(inlineMath.attributes('data-math-key')).toContain('#f8f8f2');
    expect(wrapper.find('.cp-math-display').exists()).toBe(true);
    const mermaid = wrapper.find('.cp-mermaid');
    expect(mermaid.exists()).toBe(true);
    expect(mermaid.attributes('role')).toBe('img');
    expect(mermaid.attributes('data-mermaid-key')).toContain('#272822');
    expect(mermaid.html()).toContain('#272822');
    expect(mermaid.html()).toContain('#f8f8f2');
    expect(mathStyles).toMatch(/\.cp-math\s*\{[^}]*color:\s*inherit/u);
    expect(mermaidStyles).toMatch(
      /\.cp-mermaid\s*\{[^}]*background:\s*var\(--cp-page-bg, transparent\);[^}]*color:\s*var\(--cp-ink, inherit\)/u
    );
    const previousMathKey = inlineMath.attributes('data-math-key');
    const previousMermaidKey = mermaid.attributes('data-mermaid-key');

    app.setColorTheme('github-light');
    await settle();
    await settle();
    expect(cssColor('--cp-page-bg')).toBe('#ffffff');
    expect(cssColor('--cp-ink')).toBe('#1f2328');
    expect(wrapper.find('.cp-math-inline').attributes('data-math-key')).not.toBe(previousMathKey);
    expect(wrapper.find('.cp-math-inline').attributes('data-math-key')).toContain('#1f2328');
    expect(wrapper.find('.cp-mermaid').attributes('data-mermaid-key')).not.toBe(previousMermaidKey);
    expect(wrapper.find('.cp-mermaid').attributes('data-mermaid-key')).toContain('#ffffff');
    wrapper.unmount();
  });

  it('keeps links tasks and highlighted code distinguishable without relying on color', async () => {
    const body = `[Other](other.md) and [Missing](missing.md)

- [ ] Pending task
- [x] Done task

\`\`\`ts
const answer = 42;
\`\`\`
`;
    const state = freshState(body);
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    for (const theme of COLOR_THEMES) {
      app.setColorTheme(theme);
      await settle();
      const links = wrapper.findAll('a.cp-link');
      const available = links.find((link) => link.text() === 'Other')!;
      const broken = links.find((link) => link.text() === 'Missing')!;
      expect(available.classes(), theme).not.toContain('cp-link-broken');
      expect(broken.classes(), theme).toContain('cp-link-broken');
      expect(wrapper.find('.cp-task-marker--pending').text()).toBe('☒');
      expect(wrapper.find('.cp-task-marker--done').text()).toBe('☑');
      expect(wrapper.find('.cp-syntax-keyword').text()).toBe('const');
      expect(cssColor('--cp-link'), theme).not.toBe(cssColor('--cp-link-broken'));
    }
    expect(styles).toMatch(/\.cp-link\s*\{[^}]*text-decoration:\s*underline/u);
    expect(styles).toMatch(/\.cp-link-broken\s*\{[^}]*text-decoration:\s*underline wavy/u);
    expect(styles).toMatch(/\.cp-task-marker\s*\{[^}]*font-weight:\s*700/u);
    expect(styles).toMatch(/\.cp-syntax-keyword\s*\{[^}]*font-weight:\s*600/u);
    expect(editorStyles).toMatch(
      /\.cp-source-link-broken\s*\{[^}]*text-decoration:\s*underline wavy/u
    );
    wrapper.unmount();
  });

  it('keeps available and broken links contrast-checked in every named theme', async () => {
    const body = '[Other](other.md) and [Missing](missing.md)\n';
    const state = freshState(body);
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    const namedThemes = COLOR_THEMES.filter((theme) => theme !== 'automatic');
    for (const theme of namedThemes) {
      app.setColorTheme(theme);
      await settle();
      const background = rgbFromHex(cssColor('--cp-page-bg'))!;
      const link = rgbFromHex(cssColor('--cp-link'))!;
      const broken = rgbFromHex(cssColor('--cp-link-broken'))!;
      expect(rgbToHex(broken), theme).not.toBe(rgbToHex(link));
      expect(contrastRatio(link, background), theme).toBeGreaterThanOrEqual(BODY_TEXT_MIN_CONTRAST);
      expect(contrastRatio(broken, background), theme).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
      const links = wrapper.findAll('a.cp-link');
      expect(links.find((entry) => entry.text() === 'Missing')!.classes(), theme).toContain(
        'cp-link-broken'
      );
      expect(links.find((entry) => entry.text() === 'Other')!.classes(), theme).not.toContain(
        'cp-link-broken'
      );
    }
    wrapper.unmount();
  });

  it('uses a distinct broken link role in Automatic light and dark styles', async () => {
    const body = '[Other](other.md) and [Missing](missing.md)\n';
    const state = freshState(body);
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    for (const dark of [false, true]) {
      app.handleAppearanceChanged({ dark, highContrast: false, textScale: 1 });
      await settle();
      expect(document.documentElement.dataset.theme, String(dark)).toBe('automatic');
      const background = rgbFromHex(cssColor('--cp-page-bg'))!;
      const link = rgbFromHex(cssColor('--cp-link'))!;
      const broken = rgbFromHex(cssColor('--cp-link-broken'))!;
      expect(rgbToHex(broken), String(dark)).not.toBe(rgbToHex(link));
      expect(contrastRatio(broken, background), String(dark)).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
      expect(
        wrapper
          .findAll('a.cp-link')
          .find((entry) => entry.text() === 'Missing')!
          .classes(),
        String(dark)
      ).toContain('cp-link-broken');
    }
    wrapper.unmount();
  });

  it('preserves the broken link underline cue in high contrast mode', async () => {
    const body = '[Other](other.md) and [Missing](missing.md)\n';
    const state = freshState(body);
    installBridge(state);
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    app.setColorTheme('monokai');
    const wrapper = mount(ReadView, { props: { body, contentPath: 'Current.md' } });
    await settle();
    app.handleAppearanceChanged({ dark: false, highContrast: true, textScale: 1 });
    await settle();
    expect(document.documentElement.dataset.highContrast).toBe('true');
    expect(cssColor('--cp-high-contrast')).toBe('1');
    expect(cssColor('--cp-link')).toBe(cssColor('--cp-ink'));
    expect(cssColor('--cp-link-broken')).toBe(cssColor('--cp-ink'));
    const links = wrapper.findAll('a.cp-link');
    const available = links.find((entry) => entry.text() === 'Other')!;
    const broken = links.find((entry) => entry.text() === 'Missing')!;
    expect(available.classes()).not.toContain('cp-link-broken');
    expect(broken.classes()).toContain('cp-link-broken');
    expect(styles).toMatch(/\.cp-link\s*\{[^}]*text-decoration:\s*underline/u);
    expect(styles).toMatch(/\.cp-link-broken\s*\{[^}]*text-decoration:\s*underline wavy/u);
    wrapper.unmount();
  });
});
