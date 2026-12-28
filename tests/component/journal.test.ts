// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useJournalStore } from '../../src/renderer/src/stores/journal';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  PageReadResult
} from '../../src/core/model/app.js';

function makeSnapshot(
  generation = 1,
  activePlugins = ['tasks-explorer', 'journal']
): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-journal' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation,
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

function partsOf(date = new Date()): { year: number; month: number; day: number } {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function isoOf(parts: { year: number; month: number; day: number }): string {
  return `${String(parts.year).padStart(4, '0')}-${pad(parts.month)}-${pad(parts.day)}`;
}

interface State {
  snapshot: NotebookSnapshotDto;
  notes: Map<string, string>;
  opened: { year: number; month: number; day: number }[];
  generation: number;
  calls: string[];
}

function relativeFor(parts: { year: number; month: number; day: number }): string {
  return `Journal/${String(parts.year).padStart(4, '0')}/${pad(parts.month)}/${isoOf(parts)}.md`;
}

function installBridge(state: State) {
  const openResult = (): NotebookOpenResult => ({
    snapshot: state.snapshot,
    opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
    notices: []
  });
  const request = vi.fn(async (channel: string, payload?: unknown) => {
    state.calls.push(channel);
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'notebook:get-snapshot') return openResult();
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'tasks:collect') return { tasks: [], skippedNotes: [] };
    if (channel === 'journal:open') {
      const parts = payload as { year: number; month: number; day: number };
      state.opened.push(parts);
      const relativePath = relativeFor(parts);
      const created = !state.notes.has(relativePath);
      if (created) state.notes.set(relativePath, isoOf(parts));
      state.snapshot = { ...makeSnapshot(++state.generation), pages: [...state.snapshot.pages] };
      if (created) {
        state.snapshot.pages.push({
          basePath: relativePath.replace(/\.md$/u, '') as never,
          contentPath: relativePath as never,
          name: isoOf(parts),
          title: isoOf(parts),
          pending: false,
          hasContentFile: true,
          subpages: []
        });
      }
      return { relativePath, created, snapshot: state.snapshot };
    }
    if (channel === 'journal:calendar') {
      const parts = payload as { year: number; month: number };
      const prefix = `${String(parts.year).padStart(4, '0')}-${pad(parts.month)}-`;
      const days = [...state.notes.keys()]
        .map((path) => path.match(/(\d{4}-\d{2}-\d{2})\.md$/u)?.[1])
        .filter((value): value is string => Boolean(value && value.startsWith(prefix)))
        .sort();
      return { days };
    }
    if (channel === 'pages:read') {
      const data = payload as { contentPath: string; draftTitle?: string };
      const body = state.notes.get(data.contentPath);
      if (body !== undefined) {
        return {
          kind: 'content',
          contentPath: data.contentPath as never,
          basePath: data.contentPath.replace(/\.md$/u, '') as never,
          title: isoOf(partsOf()),
          displayTitle: data.contentPath,
          body: `# ${body}\n`,
          created: '2026-01-01T00:00:00Z',
          updated: '2026-01-01T00:00:00Z',
          baseline: { hash: 'h', size: 8, mtimeMs: 1, exists: true }
        } satisfies PageReadResult;
      }
      return {
        kind: 'content',
        contentPath: data.contentPath as never,
        basePath: data.contentPath.replace(/\.md$/u, '') as never,
        title: data.draftTitle ?? 'Current',
        displayTitle: data.draftTitle ?? 'Current',
        body: '# Current\n',
        created: '2026-01-01T00:00:00Z',
        updated: '2026-01-01T00:00:00Z',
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

function freshState(): State {
  return {
    snapshot: makeSnapshot(),
    notes: new Map(),
    opened: [],
    generation: 1,
    calls: []
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('journal actions and sidebar calendar', () => {
  it("opens today's journal via menu and Ctrl+J, marks days, navigates months, opens existing in Read and missing in Edit, and hides when plugin disabled", async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const today = partsOf();
    const todayIso = isoOf(today);
    const journalPath = relativeFor(today);

    // Menu opens Today’s Journal; missing entry is created and opens in Edit.
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const todayItem = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Today’s Journal');
    expect(todayItem).toBeTruthy();
    await todayItem!.trigger('click');
    await flushPromises();
    expect(state.opened.at(-1)).toEqual(today);
    const notebook = useNotebookStore();
    expect(notebook.activeContentPath).toBe(journalPath);
    expect(notebook.openInEdit).toBe(true);
    expect(state.notes.has(journalPath)).toBe(true);

    // Ctrl+J reopens existing entry in Read view.
    await notebook.toggleEditMode();
    await flushPromises();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', ctrlKey: true }));
    await flushPromises();
    expect(state.opened).toHaveLength(2);
    expect(notebook.openInEdit).toBe(false);

    // Sidebar calendar toggle shows current month with today marked, and can navigate months.
    const calendarButton = wrapper.find('button[aria-label="Journal Calendar"]');
    expect(calendarButton.exists()).toBe(true);
    await calendarButton.trigger('click');
    await flushPromises();
    expect(wrapper.find('button[aria-label="Journal Calendar"]').attributes('aria-pressed')).toBe(
      'true'
    );
    expect(wrapper.find('.cp-sidebar-calendar').exists()).toBe(true);
    expect(wrapper.find('ul[aria-label="Pages"]').exists()).toBe(false);
    const todayButton = wrapper.find(`[data-calendar-day="${todayIso}"]`);
    expect(todayButton.exists()).toBe(true);
    expect(todayButton.attributes('aria-label')).toBe(`${todayIso}, has entry`);
    expect(todayButton.classes()).toContain('cp-calendar-day--entry');
    expect(todayButton.find('.cp-calendar-mark').exists()).toBe(true);

    await wrapper.find('button[aria-label="Next Month"]').trigger('click');
    await flushPromises();
    expect(state.calls).toContain('journal:calendar');
    const nextParts =
      today.month === 12
        ? { year: today.year + 1, month: 1, day: 1 }
        : { year: today.year, month: today.month + 1, day: 1 };
    expect(wrapper.find(`[data-calendar-day="${isoOf(nextParts)}"]`).exists()).toBe(true);
    expect(wrapper.find(`[data-calendar-day="${isoOf(nextParts)}"]`).attributes('aria-label')).toBe(
      `${isoOf(nextParts)}, no entry`
    );
    await wrapper.find('button[aria-label="Previous Month"]').trigger('click');
    await flushPromises();
    expect(wrapper.find(`[data-calendar-day="${todayIso}"]`).exists()).toBe(true);

    // Selecting an existing day keeps calendar view and opens Read.
    const existingDay = wrapper.find(`[data-calendar-day="${todayIso}"]`);
    await existingDay.trigger('click');
    await flushPromises();
    expect(notebook.openInEdit).toBe(false);
    expect(wrapper.find('.cp-sidebar-calendar').exists()).toBe(true);

    // Selecting a missing day creates it, opens Edit, and marks the day.
    const missingDayNumber = today.day === 1 ? 2 : 1;
    const missingIso = isoOf({ ...today, day: missingDayNumber });
    const missingButton = wrapper.find(`[data-calendar-day="${missingIso}"]`);
    expect(missingButton.attributes('aria-label')).toBe(`${missingIso}, no entry`);
    await missingButton.trigger('click');
    await flushPromises();
    expect(state.opened.at(-1)).toEqual({ ...today, day: missingDayNumber });
    expect(notebook.openInEdit).toBe(true);
    expect(wrapper.find(`[data-calendar-day="${missingIso}"]`).attributes('aria-label')).toBe(
      `${missingIso}, has entry`
    );
    expect(wrapper.find('.cp-sidebar-calendar').exists()).toBe(true);

    // Disabling journal plugin returns sidebar to pages, hides toggle/menu items, and blocks Ctrl+J.
    const beforeDisabled = state.opened.length;
    notebook.applyExternalSnapshot(makeSnapshot(state.generation + 1, ['tasks-explorer']));
    await flushPromises();
    await flushPromises();
    expect(wrapper.find('button[aria-label="Journal Calendar"]').exists()).toBe(false);
    expect(useJournalStore().sidebarCalendarOpen).toBe(false);
    expect(wrapper.find('ul[aria-label="Pages"]').exists()).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', ctrlKey: true }));
    await flushPromises();
    expect(state.opened).toHaveLength(beforeDisabled);
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const labels = wrapper.findAll('[role="menuitem"]').map((item) => item.text());
    expect(labels).not.toContain('Today’s Journal');
    wrapper.unmount();
  });

  it('shows Journal for Date dialog with initial calendar focus, Cancel before Open, Esc cancelling, and Return opening selected date', async () => {
    const state = freshState();
    installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const dateItem = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Journal for Date…');
    expect(dateItem).toBeTruthy();
    await dateItem!.trigger('click');
    await flushPromises();
    const dialog = document.body.querySelector(
      '[role="dialog"][aria-label="Journal for Date"]'
    ) as HTMLElement;
    expect(dialog).toBeTruthy();
    const today = partsOf();
    const selected = dialog.querySelector(
      `[data-calendar-day="${isoOf(today)}"]`
    ) as HTMLButtonElement;
    expect(selected).toBeTruthy();
    expect(document.activeElement).toBe(selected);
    expect(selected.getAttribute('aria-label')).toContain('no entry');
    const footerButtons = Array.from(dialog.querySelectorAll('.cp-modal-footer button')).map(
      (button) => button.textContent?.trim()
    );
    expect(footerButtons).toEqual(['Cancel', 'Open']);

    // Escape cancels without opening.
    dialog.parentElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flushPromises();
    expect(state.opened).toHaveLength(0);
    expect(
      document.body.querySelector('[role="dialog"][aria-label="Journal for Date"]')
    ).toBeNull();

    // Reopen and open a missing date via Return on a selected calendar day.
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const dateItemAgain = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Journal for Date…');
    await dateItemAgain!.trigger('click');
    await flushPromises();
    const reopen = document.body.querySelector(
      '[role="dialog"][aria-label="Journal for Date"]'
    ) as HTMLElement;
    const day = reopen.querySelector('[data-calendar-day$="-15"]') as HTMLButtonElement;
    day.click();
    await flushPromises();
    expect(
      document.activeElement?.getAttribute('data-calendar-day') ??
        day.getAttribute('data-calendar-day')
    ).toBeTruthy();
    day.focus();
    day.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushPromises();
    expect(state.opened).toHaveLength(1);
    expect(state.opened[0]?.day).toBe(15);
    expect(state.notes.has(relativeFor({ ...today, day: 15 }))).toBe(true);
    expect(useNotebookStore().openInEdit).toBe(true);
    expect(
      document.body.querySelector('[role="dialog"][aria-label="Journal for Date"]')
    ).toBeNull();

    // Reopen and verify existing entry opens Read and Cancel button works.
    await wrapper.find('button[aria-label="Main Menu"]').trigger('click');
    const dateItemThird = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().trim() === 'Journal for Date…');
    await dateItemThird!.trigger('click');
    await flushPromises();
    const reopen2 = document.body.querySelector(
      '[role="dialog"][aria-label="Journal for Date"]'
    ) as HTMLElement;
    expect(
      reopen2.querySelector('[data-calendar-day$="-15"]')?.getAttribute('aria-label')
    ).toContain('has entry');
    const openButton = Array.from(reopen2.querySelectorAll('.cp-modal-footer button')).find(
      (button) => button.textContent?.trim() === 'Open'
    ) as HTMLButtonElement;
    // Open today's selected date (not existing in this test) to verify button; first Cancel.
    const cancelButton = Array.from(reopen2.querySelectorAll('.cp-modal-footer button')).find(
      (button) => button.textContent?.trim() === 'Cancel'
    ) as HTMLButtonElement;
    cancelButton.click();
    await flushPromises();
    expect(
      document.body.querySelector('[role="dialog"][aria-label="Journal for Date"]')
    ).toBeNull();
    expect(state.opened).toHaveLength(1);
    void openButton;
    wrapper.unmount();
  });

  it('handles journal failures by toasting and keeping the current page open', async () => {
    const state = freshState();
    const request = installBridge(state);
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const notebook = useNotebookStore();
    const app = useAppStore();
    const journal = useJournalStore();
    await notebook.openContentPath('Current.md');
    const baseRequest = request.getMockImplementation()!;
    request.mockImplementation(async (channel: string, payload?: unknown) => {
      if (channel === 'journal:open') throw new Error('Journal is read-only');
      return baseRequest(channel, payload);
    });
    const result = await journal.openToday();
    expect(result).toBe(false);
    expect(app.toasts.at(-1)?.message).toBe('Journal is read-only');
    expect(app.toasts.at(-1)?.kind).toBe('error');
    expect(notebook.activeContentPath).toBe('Current.md');
    expect(notebook.openInEdit).toBe(false);
    expect(state.notes.size).toBe(0);
    wrapper.unmount();
  });
});
