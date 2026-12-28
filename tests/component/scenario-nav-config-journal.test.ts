// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useJournalStore } from '../../src/renderer/src/stores/journal';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  OpenPageTarget,
  PageDto,
  PageReadResult,
  SavePageResult
} from '../../src/core/model/app.js';

function page(
  basePath: string,
  title = basePath.split('/').at(-1)!,
  options: { pending?: boolean; subpages?: PageDto[] } = {}
): PageDto {
  const pending = options.pending ?? false;
  return {
    basePath: basePath as never,
    contentPath: `${basePath}.md` as never,
    name: basePath.split('/').at(-1)!,
    title,
    pending,
    hasContentFile: !pending,
    subpages: options.subpages ?? []
  };
}

function countPages(pages: PageDto[]): number {
  return pages.reduce((total, item) => total + 1 + countPages(item.subpages), 0);
}

function makeSnapshot(
  options: {
    pages?: PageDto[];
    generation?: number;
    journalFolder?: string;
    pageTemplate?: string | null;
    diagnostics?: { key: string; kind: string }[];
    activePlugins?: string[];
  } = {}
): NotebookSnapshotDto {
  const pages = options.pages ?? [page('Current'), page('Other')];
  return {
    workspaceId: 'ws-config-journal' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation: options.generation ?? 1,
    pageCount: countPages(pages),
    config: {
      initialPage: null,
      ignoredFolders: [],
      journalFolder: options.journalFolder ?? 'Journal',
      pageTemplate: options.pageTemplate ?? null,
      productivityLayout: {
        inbox: null,
        actions: null,
        waiting: null,
        someday: null,
        projectsFolder: null
      },
      capabilityOverrides: {},
      pluginOverrides: {},
      diagnostics: options.diagnostics ?? [],
      activeFeatures: ['toc', 'tables'],
      activePlugins: options.activePlugins ?? ['tasks-explorer', 'journal'],
      capabilityOverrideIds: [],
      pluginOverrideIds: []
    },
    pages
  };
}

interface PageContent {
  title: string;
  body: string;
}

interface BridgeState {
  snapshot: NotebookSnapshotDto;
  opened: OpenPageTarget | null;
  notices: string[];
  calls: { channel: string; payload: unknown }[];
  pageContents: Record<string, PageContent>;
  handlers: Record<string, (payload: unknown) => unknown>;
  failures: Record<string, unknown>;
}

function freshState(
  snapshot: NotebookSnapshotDto,
  opened: OpenPageTarget | null,
  notices: string[] = []
): BridgeState {
  return {
    snapshot,
    opened,
    notices,
    calls: [],
    pageContents: {},
    handlers: {},
    failures: {}
  };
}

function installBridge(state: BridgeState) {
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    state.calls.push({ channel, payload });
    if (Object.prototype.hasOwnProperty.call(state.failures, channel)) {
      throw state.failures[channel];
    }
    const handler = state.handlers[channel];
    if (handler) return handler(payload);
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'app:get-toc-open') return { open: true };
    if (channel === 'app:set-toc-open') return { open: true };
    if (channel === 'notebook:get-snapshot') {
      return {
        snapshot: state.snapshot,
        opened: state.opened,
        notices: state.notices
      } satisfies NotebookOpenResult;
    }
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'notebook:refresh') return state.snapshot;
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'recovery:capture' || channel === 'recovery:discard') return { ok: true };
    if (channel === 'links:classify') return {};
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'resources:list') return [];
    if (channel === 'journal:calendar') return { days: [] };
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string };
      const basePath = data.contentPath.replace(/\.md$/u, '');
      const content = state.pageContents[data.contentPath];
      const title = content?.title ?? basePath.split('/').at(-1) ?? basePath;
      const body = content?.body ?? `# ${title}\n`;
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: basePath as never,
        title,
        displayTitle: title,
        body,
        created: '2026-12-01T10:00:00+00:00',
        updated: '2026-12-20T12:30:00+00:00',
        baseline: { hash: 'h', size: body.length, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'pages:save') {
      const data = payload as { contentPath: string; title: string; body: string };
      state.pageContents[data.contentPath] = { title: data.title, body: data.body };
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
      } satisfies SavePageResult;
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

const wrappers: ReturnType<typeof mount>[] = [];

async function mountApp() {
  const wrapper = mount(App, { attachTo: document.body });
  wrappers.push(wrapper);
  await flushPromises();
  await flushPromises();
  return wrapper;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function isoOf(parts: { year: number; month: number; day: number }): string {
  return `${String(parts.year).padStart(4, '0')}-${pad(parts.month)}-${pad(parts.day)}`;
}

function currentParts(): { year: number; month: number; day: number } {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

function journalPageFor(path: string): PageDto {
  const base = path.replace(/\.md$/u, '');
  return page(base, base.split('/').at(-1)!);
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount();
});

describe('notebook configuration and journal scenarios', () => {
  it('keeps Notebook Settings action-row suffix buttons compact in geometry', async () => {
    const state = freshState(makeSnapshot(), {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    installBridge(state);
    const wrapper = await mountApp();
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    await wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Notebook Settings')!
      .trigger('click');
    await flushPromises();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Notebook Settings"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    const actionRows = Array.from(dialog.querySelectorAll('.cp-settings-action-row'));
    expect(actionRows.length).toBeGreaterThanOrEqual(3);
    for (const row of actionRows) {
      expect(row.querySelectorAll('button.cp-button').length).toBeGreaterThan(0);
    }
    const css = readFileSync(
      join(process.cwd(), 'src/renderer/src/styles/settings.css'),
      'utf8'
    ).replace(/\s+/gu, ' ');
    expect(css).toContain(
      '.cp-settings-action-row .cp-button { flex: none; align-self: center; min-height: 28px; }'
    );
    expect(css).toContain('display: flex; align-items: center;');
  });

  it('shows a configured Diario journal note under its year and month sections and opens it', async () => {
    const journalNote = journalPageFor('Diario/2026/12/2026-12-14.md');
    const month = page('Diario/2026/12', '12', { pending: true, subpages: [journalNote] });
    const year = page('Diario/2026', '2026', { pending: true, subpages: [month] });
    const diario = page('Diario', 'Diario', { pending: true, subpages: [year] });
    const state = freshState(
      makeSnapshot({ pages: [page('Current'), diario], journalFolder: 'Diario' }),
      { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false }
    );
    state.pageContents['Diario/2026/12/2026-12-14.md'] = {
      title: '2026-12-14',
      body: '# 2026-12-14\n\nDiario entry\n'
    };
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    expect(notebook.snapshot?.config.journalFolder).toBe('Diario');
    await notebook.openBasePath(journalNote);
    await flushPromises();
    for (const basePath of [
      'Diario',
      'Diario/2026',
      'Diario/2026/12',
      'Diario/2026/12/2026-12-14'
    ]) {
      expect(wrapper.find(`[data-base-path="${basePath}"]`).exists(), basePath).toBe(true);
    }
    const row = wrapper.find('[data-base-path="Diario/2026/12/2026-12-14"]');
    expect(row.attributes('aria-current')).toBe('page');
    expect(notebook.activeContentPath).toBe('Diario/2026/12/2026-12-14.md');
    expect(wrapper.find('article[aria-label="Page content"]').text()).toContain('Diario entry');
  });

  it('shows a warning toast when a configured page template is unavailable', async () => {
    const state = freshState(
      makeSnapshot({ pageTemplate: 'Templates/Missing.md' }),
      { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
      ['template-unavailable']
    );
    installBridge(state);
    await mountApp();
    const app = useAppStore();
    expect(app.toasts.at(-1)).toMatchObject({
      message: 'Page template was unavailable',
      kind: 'error'
    });
    expect(document.body.querySelector('.cp-toast[role="alert"]')).toBeTruthy();
  });

  it('shows a warning toast when default configuration creation fails and keeps the notebook open', async () => {
    const state = freshState(
      makeSnapshot(),
      { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
      ['default-config-failed']
    );
    installBridge(state);
    await mountApp();
    const app = useAppStore();
    expect(useNotebookStore().hasNotebook).toBe(true);
    expect(app.toasts.at(-1)).toMatchObject({
      message: 'Could not create the default notebook configuration; opening with defaults',
      kind: 'error'
    });
    expect(document.body.querySelector('.cp-toast[role="alert"]')).toBeTruthy();
  });

  it('warns and stores journal notes under the default Journal folder when journal folder is invalid', async () => {
    const state = freshState(
      makeSnapshot({
        diagnostics: [{ key: 'journal.folder', kind: 'invalid-path' }]
      }),
      { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false }
    );
    state.handlers['journal:open'] = (payload) => {
      const date = payload as { year: number; month: number; day: number };
      const relativePath = `Journal/${String(date.year).padStart(4, '0')}/${pad(date.month)}/${isoOf(date)}.md`;
      state.snapshot = makeSnapshot({
        pages: [...state.snapshot.pages, journalPageFor(relativePath)],
        generation: state.snapshot.generation + 1,
        diagnostics: [{ key: 'journal.folder', kind: 'invalid-path' }]
      });
      return { relativePath, created: true, snapshot: state.snapshot };
    };
    state.pageContents['Journal/2026/12/2026-12-14.md'] = {
      title: '2026-12-14',
      body: '# 2026-12-14\n\nDefault entry\n'
    };
    installBridge(state);
    await mountApp();
    const app = useAppStore();
    const notebook = useNotebookStore();
    const journal = useJournalStore();
    expect(await journal.openDate({ year: 2026, month: 12, day: 14 })).toBe(true);
    await flushPromises();
    expect(app.toasts.at(-1)).toMatchObject({
      message: 'Journal folder is invalid; using Journal',
      kind: 'error'
    });
    expect(state.calls.find((call) => call.channel === 'journal:open')?.payload).toEqual({
      year: 2026,
      month: 12,
      day: 14
    });
    expect(notebook.activeContentPath).toBe('Journal/2026/12/2026-12-14.md');
    expect(notebook.openInEdit).toBe(true);
  });

  it('opens an existing journal entry for a picked date in Read view without duplicating it', async () => {
    const today = currentParts();
    const chosen = { ...today, day: 15 };
    const chosenIso = isoOf(chosen);
    const relativePath = `Journal/${String(today.year).padStart(4, '0')}/${pad(today.month)}/${chosenIso}.md`;
    const state = freshState(makeSnapshot(), {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    state.pageContents[relativePath] = {
      title: chosenIso,
      body: '# Existing Entry\n\nUnchanged body\n'
    };
    state.handlers['journal:open'] = () => ({
      relativePath,
      created: false,
      snapshot: state.snapshot
    });
    installBridge(state);
    const wrapper = await mountApp();
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    await wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Journal for Date…')!
      .trigger('click');
    await flushPromises();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Journal for Date"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    const dayButton = dialog.querySelector(
      `[data-calendar-day="${chosenIso}"]`
    ) as HTMLButtonElement;
    expect(dayButton).toBeTruthy();
    dayButton.click();
    await flushPromises();
    const openButton = Array.from(dialog.querySelectorAll('.cp-modal-footer button')).find(
      (button) => button.textContent?.trim() === 'Open'
    ) as HTMLButtonElement;
    openButton.click();
    await flushPromises();
    await flushPromises();
    expect(state.calls.find((call) => call.channel === 'journal:open')?.payload).toEqual(chosen);
    const notebook = useNotebookStore();
    expect(notebook.activeContentPath).toBe(relativePath);
    expect(notebook.openInEdit).toBe(false);
    expect(notebook.activePage?.body).toBe('# Existing Entry\n\nUnchanged body\n');
    expect(state.calls.filter((call) => call.channel === 'journal:open')).toHaveLength(1);
    expect(
      document.body.querySelector('[role="dialog"][aria-label="Journal for Date"]')
    ).toBeNull();
  });

  it('shows a newly created journal note nested in the sidebar where it can be read, edited, and saved', async () => {
    const state = freshState(makeSnapshot(), {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    const date = { year: 2026, month: 12, day: 15 };
    const relativePath = 'Journal/2026/12/2026-12-15.md';
    state.pageContents[relativePath] = {
      title: '2026-12-15',
      body: '# 2026-12-15\n\nNew entry\n'
    };
    state.handlers['journal:open'] = (payload) => {
      const requested = payload as { year: number; month: number; day: number };
      const path = `Journal/${String(requested.year).padStart(4, '0')}/${pad(requested.month)}/${isoOf(requested)}.md`;
      const note = journalPageFor(path);
      const month = page(
        `Journal/${String(requested.year).padStart(4, '0')}/${pad(requested.month)}`,
        pad(requested.month),
        { pending: true, subpages: [note] }
      );
      const year = page(
        `Journal/${String(requested.year).padStart(4, '0')}`,
        String(requested.year),
        { pending: true, subpages: [month] }
      );
      const journal = page('Journal', 'Journal', { pending: true, subpages: [year] });
      state.snapshot = makeSnapshot({
        pages: [page('Current'), journal],
        generation: state.snapshot.generation + 1
      });
      return { relativePath: path, created: true, snapshot: state.snapshot };
    };
    installBridge(state);
    const wrapper = await mountApp();
    const notebook = useNotebookStore();
    const journal = useJournalStore();
    expect(await journal.openDate(date)).toBe(true);
    await flushPromises();
    for (const basePath of [
      'Journal',
      'Journal/2026',
      'Journal/2026/12',
      'Journal/2026/12/2026-12-15'
    ]) {
      expect(wrapper.find(`[data-base-path="${basePath}"]`).exists(), basePath).toBe(true);
    }
    expect(
      wrapper.find('[data-base-path="Journal/2026/12/2026-12-15"]').attributes('aria-current')
    ).toBe('page');
    expect(notebook.activeContentPath).toBe(relativePath);
    expect(notebook.openInEdit).toBe(true);

    await notebook.toggleEditMode();
    await flushPromises();
    expect(notebook.openInEdit).toBe(false);
    expect(notebook.activePage?.body).toContain('New entry');

    await notebook.toggleEditMode();
    await flushPromises();
    notebook.bodyDraft = '# 2026-12-15\n\nEdited journal entry\n';
    await notebook.toggleEditMode();
    await flushPromises();
    const save = state.calls.find((call) => call.channel === 'pages:save');
    expect(save?.payload).toMatchObject({
      contentPath: relativePath,
      body: '# 2026-12-15\n\nEdited journal entry\n'
    });
    expect(notebook.openInEdit).toBe(false);
    expect(notebook.activePage?.body).toBe('# 2026-12-15\n\nEdited journal entry\n');
  });

  it('keeps the current page and day unmarked when a calendar day journal entry cannot be created', async () => {
    const today = currentParts();
    const missingDay = today.day === 15 ? 16 : 15;
    const missingIso = isoOf({ ...today, month: today.month, day: missingDay });
    const state = freshState(makeSnapshot(), {
      basePath: 'Current' as never,
      contentPath: 'Current.md' as never,
      draft: false
    });
    state.pageContents['Current.md'] = { title: 'Current', body: '# Current\n\nStill open\n' };
    state.failures['journal:open'] = new Error('Journal location is read-only');
    installBridge(state);
    const wrapper = await mountApp();
    const app = useAppStore();
    const notebook = useNotebookStore();
    await wrapper.find('button[aria-label="Journal Calendar"]').trigger('click');
    await flushPromises();
    const dayButton = wrapper.find(`[data-calendar-day="${missingIso}"]`);
    expect(dayButton.exists()).toBe(true);
    expect(dayButton.attributes('aria-label')).toBe(`${missingIso}, no entry`);
    await dayButton.trigger('click');
    await flushPromises();
    expect(app.toasts.at(-1)).toMatchObject({
      message: 'Journal location is read-only',
      kind: 'error'
    });
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(notebook.openInEdit).toBe(false);
    expect(wrapper.find('article[aria-label="Page content"]').text()).toContain('Still open');
    const after = wrapper.find(`[data-calendar-day="${missingIso}"]`);
    expect(after.attributes('aria-label')).toBe(`${missingIso}, no entry`);
    expect(after.find('.cp-calendar-mark').exists()).toBe(false);
    expect(wrapper.find('.cp-sidebar-calendar').exists()).toBe(true);
  });
});
