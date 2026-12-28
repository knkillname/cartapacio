// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProductivityView from '../../src/renderer/src/components/productivity/ProductivityView.vue';
import {
  completeReviewSection,
  finishReview,
  formatTaskAnnotations,
  parseProjectMetadata,
  parseTaskText,
  serializeReviewState,
  startOrResumeReview
} from '../../src/core/productivity/index.js';
import type {
  ProductivityAction,
  ProductivityOverview
} from '../../src/core/productivity/views.js';
import { parsePoCatalog } from '../../src/core/i18n/index.js';
import { setLocaleCatalog } from '../../src/renderer/src/i18n/index';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useProductivityStore } from '../../src/renderer/src/stores/productivity';
import type { NotebookSnapshotDto } from '../../src/core/model/app.js';

const completeLayout = {
  inbox: 'Productivity/Inbox.md',
  actions: 'Productivity/Actions.md',
  waiting: 'Productivity/Waiting.md',
  someday: 'Productivity/Someday.md',
  projectsFolder: 'Projects'
};

function makeSnapshot(generation = 1): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-productivity-caps' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation,
    pageCount: 1,
    config: {
      initialPage: null,
      ignoredFolders: [],
      journalFolder: 'Journal',
      pageTemplate: null,
      productivityLayout: { ...completeLayout } as never,
      capabilityOverrides: {},
      pluginOverrides: { productivity: true },
      diagnostics: [],
      activeFeatures: [],
      activePlugins: ['tasks-explorer', 'journal', 'productivity'],
      capabilityOverrideIds: [],
      pluginOverrideIds: ['productivity']
    },
    pages: [
      {
        basePath: 'Productivity/Inbox' as never,
        contentPath: 'Productivity/Inbox.md' as never,
        name: 'Inbox',
        title: 'Inbox',
        pending: false,
        hasContentFile: true,
        subpages: []
      }
    ]
  };
}

function emptyOverview(): ProductivityOverview {
  return {
    inbox: [],
    nextActions: [],
    projects: [],
    waiting: [],
    scheduled: [],
    someday: [],
    diagnostics: []
  };
}

function inboxOverview(text = 'Call Ana'): ProductivityOverview {
  return {
    ...emptyOverview(),
    inbox: [
      {
        notePath: 'Productivity/Inbox.md' as never,
        text,
        lineNumber: 3,
        blockStart: 10,
        blockEnd: 10 + text.length + 2,
        blockText: `- ${text}`
      }
    ]
  };
}

function action(overrides: Partial<ProductivityAction> = {}): ProductivityAction {
  const text = overrides.text ?? 'Call Ana';
  const blockText = overrides.blockText ?? `- [ ] ${text}`;
  return {
    notePath: 'Productivity/Actions.md' as never,
    noteTitle: 'Actions',
    sourceKind: 'actions',
    kind: 'next',
    text,
    lineNumber: 3,
    blockStart: 10,
    blockEnd: 10 + blockText.length,
    blockText,
    markerStart: 12,
    markerEnd: 15,
    contexts: [],
    minutes: null,
    energy: null,
    waiting: false,
    followUp: null,
    scheduled: null,
    diagnostics: [],
    ...overrides
  };
}

function todayKey(): string {
  const now = new Date();
  return `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function installBridge(handler: (channel: string, payload: unknown) => unknown | Promise<unknown>) {
  const request = vi.fn(async (channel: string, payload?: unknown) => handler(channel, payload));
  window.cartapacio = {
    platform: 'linux',
    appReady: vi.fn(),
    request: request as never,
    cancel: vi.fn(async () => true) as never,
    onEvent: vi.fn(() => () => undefined),
    resolveClose: vi.fn(),
    onBeforeClose: vi.fn(() => () => undefined),
    onOpenPath: vi.fn(() => () => undefined),
    onOpenPathError: vi.fn(() => () => undefined)
  };
  return request;
}

function button(wrapper: ReturnType<typeof mount>, label: string) {
  const found = wrapper.findAll('button').find((candidate) => candidate.text().trim() === label);
  if (!found) throw new Error(`Button not found: ${label}`);
  return found;
}

beforeEach(() => {
  setActivePinia(createPinia());
  setLocaleCatalog(null);
  document.documentElement.lang = 'en';
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-high-contrast');
});
afterEach(() => {
  vi.restoreAllMocks();
  setLocaleCatalog(null);
});

describe('portable productivity metadata scenarios', () => {
  it('keeps stored statuses, dates, durations, energy, and annotation tokens locale-neutral', async () => {
    const line = 'Call Ana #ctx/phone #time/15m #energy/high #waiting #follow/2026-12-30';
    const scheduled = 'Ship #scheduled/2026-12-31';
    const locales = ['en', 'es', 'fr', 'de', 'pt_BR', 'it'] as const;
    for (const locale of locales) {
      if (locale === 'en') setLocaleCatalog(null);
      else {
        setLocaleCatalog(
          parsePoCatalog(readFileSync(`po/${locale}/LC_MESSAGES/cartapacio.po`, 'utf8'), locale)
        );
      }
      const parsed = parseTaskText(line);
      expect(parsed.metadata).toMatchObject({
        contexts: ['phone'],
        minutes: 15,
        energy: 'high',
        waiting: true,
        followUp: '2026-12-30'
      });
      expect(formatTaskAnnotations(parsed.metadata)).toBe(
        '#ctx/phone #time/15m #energy/high #waiting #follow/2026-12-30'
      );
      expect(parseTaskText(scheduled).metadata.scheduled).toBe('2026-12-31');
      expect(
        parseProjectMetadata({ productivity: { outcome: 'Publish 1.0', status: 'active' } }).project
      ).toEqual({ outcome: 'Publish 1.0', status: 'active' });
    }

    setLocaleCatalog(null);
    installBridge(() => emptyOverview());
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    const blockText = `- [ ] Call Ana #ctx/phone #time/15m #energy/high`;
    productivity.overview = {
      ...emptyOverview(),
      nextActions: [action({ text: 'Call Ana', blockText })]
    };
    const wrapper = mount(ProductivityView);
    await button(wrapper, 'Next Actions').trigger('click');
    expect(wrapper.text()).toContain('Call Ana');
    setLocaleCatalog(parsePoCatalog(readFileSync('po/es/LC_MESSAGES/cartapacio.po', 'utf8'), 'es'));
    await nextTick();
    expect(wrapper.text()).toContain('Próximas acciones');
    expect(productivity.overview.nextActions[0]?.blockText).toBe(blockText);
    wrapper.unmount();
  });
});

describe('productivity external refresh scenarios', () => {
  it('refreshes the open productivity view when notebook snapshot changes after external note changes', async () => {
    let overviewCalls = 0;
    const request = installBridge((channel) => {
      if (channel === 'productivity:overview') {
        overviewCalls += 1;
        return overviewCalls === 1
          ? inboxOverview('Old external item')
          : inboxOverview('New external item');
      }
      if (channel === 'productivity:review-load') {
        return { lastCompletedAt: null, inProgress: null };
      }
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot(1));
    const productivity = useProductivityStore();
    await productivity.open();
    expect(productivity.overview?.inbox.map((item) => item.text)).toEqual(['Old external item']);
    expect(overviewCalls).toBe(1);

    notebook.applyExternalSnapshot(makeSnapshot(2));
    await flushPromises();
    await nextTick();
    await flushPromises();
    expect(overviewCalls).toBeGreaterThanOrEqual(2);
    expect(productivity.overview?.inbox.map((item) => item.text)).toEqual(['New external item']);
    expect(request).toHaveBeenCalledWith(
      'productivity:overview',
      undefined,
      'ws-productivity-caps'
    );
  });
});

describe('resumable review action scenarios', () => {
  it('uses the same validated workflow operations during review and preserves progress on failure', async () => {
    let failClarify = true;
    const calls: { channel: string; payload: unknown }[] = [];
    const persistentOverview: ProductivityOverview = {
      ...inboxOverview(),
      nextActions: [action({ text: 'Call Ana' })],
      projects: [
        {
          path: 'Projects/Idle.md' as never,
          title: 'Idle',
          outcome: 'Later',
          status: 'active',
          openTaskCount: 0,
          nextActionCount: 0,
          waitingCount: 0,
          scheduledCount: 0,
          stalled: true
        }
      ]
    };
    installBridge((channel, payload) => {
      calls.push({ channel, payload });
      if (channel === 'productivity:clarify') {
        if (failClarify) {
          const error = new Error('Inbox item changed externally') as Error & { code?: string };
          error.code = 'conflict';
          return Promise.reject(error);
        }
        return {
          result: {
            decision: 'discard',
            destinationPath: null,
            projectPath: null,
            sourceBaseline: null,
            undo: {
              path: 'Productivity/Inbox.md',
              blockStart: 10,
              blockEnd: 20,
              blockText: '- Call Ana'
            }
          },
          snapshot: makeSnapshot(2)
        };
      }
      if (channel === 'productivity:complete-action') return { snapshot: makeSnapshot(3) };
      if (channel === 'productivity:set-project-status') {
        return {
          result: {
            path: 'Projects/Idle.md',
            status: 'someday',
            openTaskCount: 0,
            baseline: { hash: 'h', size: 1, mtimeMs: 1, exists: true }
          },
          snapshot: makeSnapshot(4)
        };
      }
      if (channel === 'productivity:add-action') {
        return { destinationPath: 'Productivity/Actions.md', snapshot: makeSnapshot(5) };
      }
      if (channel === 'productivity:overview') return persistentOverview;
      if (channel === 'productivity:review-save') {
        return (payload as { state: unknown }).state;
      }
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    productivity.overview = persistentOverview;
    productivity.review = {
      lastCompletedAt: null,
      inProgress: { currentSection: 'inbox', completedSections: [] }
    };
    const inboxItem = productivity.overview.inbox[0]!;
    const itemSnapshot = {
      notePath: inboxItem.notePath,
      blockStart: inboxItem.blockStart,
      blockEnd: inboxItem.blockEnd,
      blockText: inboxItem.blockText,
      text: inboxItem.text
    };

    await expect(productivity.clarify(itemSnapshot, { kind: 'discard' })).rejects.toMatchObject({
      code: 'conflict'
    });
    expect(productivity.overview.inbox).toHaveLength(1);
    expect(productivity.review.inProgress).toEqual({
      currentSection: 'inbox',
      completedSections: []
    });

    failClarify = false;
    await productivity.clarify(itemSnapshot, { kind: 'discard' });
    expect(calls.find((call) => call.channel === 'productivity:clarify')?.payload).toMatchObject({
      snapshot: itemSnapshot,
      decision: { kind: 'discard' }
    });
    await productivity.completeAction(productivity.overview.nextActions[0]!);
    await productivity.setProjectStatus('Projects/Idle.md', 'someday');
    await productivity.addAction({ kind: 'actions' }, 'New step', { contexts: ['desk'] });
    expect(
      calls.find((call) => call.channel === 'productivity:complete-action')?.payload
    ).toMatchObject({
      action: {
        notePath: 'Productivity/Actions.md',
        blockText: '- [ ] Call Ana',
        markerStart: 12,
        markerEnd: 15
      }
    });
    expect(
      calls.find((call) => call.channel === 'productivity:set-project-status')?.payload
    ).toEqual({ path: 'Projects/Idle.md', status: 'someday', confirmOpenTasks: false });
    expect(calls.find((call) => call.channel === 'productivity:add-action')?.payload).toEqual({
      destination: { kind: 'actions' },
      text: 'New step',
      annotations: { contexts: ['desk'] }
    });
    expect(productivity.review.inProgress).toEqual({
      currentSection: 'inbox',
      completedSections: []
    });
  });

  it('computes and persists no completion score, streak, percentage, or compliance metric', async () => {
    const started = startOrResumeReview({ lastCompletedAt: null, inProgress: null });
    const partial = completeReviewSection(started, 'inbox');
    const partialText = serializeReviewState(partial);
    expect(
      partialText
        .trim()
        .split('\n')
        .map((line) => line.split('=')[0])
    ).toEqual(['version', 'last_review', 'in_progress', 'section', 'completed']);
    const finished = finishReview(partial, '2026-12-27T12:00:00Z');
    const finishedText = serializeReviewState(finished);
    expect(
      finishedText
        .trim()
        .split('\n')
        .map((line) => line.split('=')[0])
    ).toEqual(['version', 'last_review', 'in_progress']);
    expect(finishedText).not.toMatch(/score|streak|percent|compliance/iu);

    installBridge(() => emptyOverview());
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    productivity.overview = inboxOverview();
    productivity.review = {
      lastCompletedAt: '2026-12-27T11:00:00Z',
      inProgress: { currentSection: 'inbox', completedSections: ['inbox'] }
    };
    const wrapper = mount(ProductivityView);
    await button(wrapper, 'Review').trigger('click');
    expect(wrapper.text()).toContain('1 of 6 sections reviewed');
    expect(wrapper.text()).toContain('Last Review:');
    expect(wrapper.text()).not.toMatch(/\bscore\b|\bstreak\b|\bcompliance\b|\bpercentage\b/iu);
    expect(wrapper.text()).not.toMatch(/\d+%/u);
    expect(Object.keys(productivity.review).sort()).toEqual(['inProgress', 'lastCompletedAt']);
    wrapper.unmount();
  });
});

describe('productivity status accessibility scenarios', () => {
  it('uses shape and text cues for stalled, waiting, scheduled, overdue, and selected states', async () => {
    installBridge(() => emptyOverview());
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const app = useAppStore();
    app.handleAppearanceChanged({ dark: false, highContrast: true, textScale: 1 });
    expect(document.documentElement.dataset.highContrast).toBe('true');
    const today = todayKey();
    const rich: ProductivityOverview = {
      ...emptyOverview(),
      projects: [
        {
          path: 'Projects/Idle.md' as never,
          title: 'Idle',
          outcome: 'Later',
          status: 'active',
          openTaskCount: 0,
          nextActionCount: 0,
          waitingCount: 0,
          scheduledCount: 0,
          stalled: true
        }
      ],
      waiting: [
        action({
          text: 'Wait quote',
          kind: 'waiting',
          waiting: true,
          followUp: '2020-01-01',
          blockText: '- [ ] Wait quote #waiting #follow/2020-01-01'
        })
      ],
      scheduled: [
        action({
          text: 'Ship',
          kind: 'scheduled',
          scheduled: today,
          blockText: `- [ ] Ship #scheduled/${today}`
        }),
        action({
          text: 'Overdue',
          kind: 'scheduled',
          scheduled: '2020-01-01',
          blockText: '- [ ] Overdue #scheduled/2020-01-01'
        })
      ]
    };
    const productivity = useProductivityStore();
    productivity.overview = rich;
    const wrapper = mount(ProductivityView);
    await button(wrapper, 'Projects').trigger('click');
    const stalled = wrapper.find('.cp-productivity-card .cp-productivity-warning');
    expect(stalled.text()).toContain('●');
    expect(stalled.text()).toContain('Stalled: No Next Step');
    expect(wrapper.find('.cp-productivity-nav-button[aria-current="page"]').text().trim()).toBe(
      'Projects'
    );

    await button(wrapper, 'Waiting For').trigger('click');
    const waitingTag = wrapper.find('.cp-productivity-row .cp-productivity-tag');
    expect(waitingTag.text()).toContain('●');
    expect(waitingTag.text()).toContain('Follow Up');
    expect(wrapper.find('.cp-productivity-nav-button[aria-current="page"]').text().trim()).toBe(
      'Waiting For'
    );

    await button(wrapper, 'Scheduled').trigger('click');
    expect(wrapper.text()).toContain('Ship');
    expect(wrapper.text()).toContain('Overdue');
    expect(wrapper.find('.cp-productivity-row .cp-productivity-tag').text().trim()).not.toBe('');

    await button(wrapper, 'Today').trigger('click');
    const overdueWarning = wrapper.find('.cp-productivity-warning');
    expect(overdueWarning.text()).toContain('●');
    expect(overdueWarning.text()).toContain('Overdue');
    const tags = wrapper.findAll('.cp-productivity-tag').map((tag) => tag.text());
    expect(tags.some((text) => text.includes('Follow-Up'))).toBe(true);
    expect(tags.some((text) => text.length > 0)).toBe(true);
    expect(wrapper.find('.cp-productivity-nav-button[aria-current="page"]').text().trim()).toBe(
      'Today'
    );
    wrapper.unmount();
  });
});
