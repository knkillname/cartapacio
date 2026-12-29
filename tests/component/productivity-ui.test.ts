// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotebookSnapshotDto } from '../../src/core/model/app.js';
import type { ProductivityOverview } from '../../src/core/productivity/views.js';
import MainMenu from '../../src/renderer/src/components/MainMenu.vue';
import QuickCaptureDialog from '../../src/renderer/src/components/productivity/QuickCaptureDialog.vue';
import ProductivityInbox from '../../src/renderer/src/components/productivity/ProductivityInbox.vue';
import ProductivityLayoutDialog from '../../src/renderer/src/components/productivity/ProductivityLayoutDialog.vue';
import ProductivityView from '../../src/renderer/src/components/productivity/ProductivityView.vue';
import { setLocaleCatalog } from '../../src/renderer/src/i18n/index.js';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook.js';
import { useProductivityStore } from '../../src/renderer/src/stores/productivity.js';
import type { ProductivityAction } from '../../src/core/productivity/views.js';
import { parsePoCatalog } from '../../src/core/i18n/index.js';
import { actionForKeyboardEvent } from '../../src/renderer/src/composables/useShortcuts.js';

const completeLayout = {
  inbox: 'Productivity/Inbox.md',
  actions: 'Productivity/Actions.md',
  waiting: 'Productivity/Waiting.md',
  someday: 'Productivity/Someday.md',
  projectsFolder: 'Projects'
};
const emptyLayout = {
  inbox: null,
  actions: null,
  waiting: null,
  someday: null,
  projectsFolder: null
};

function makeSnapshot(
  layout: typeof completeLayout | typeof emptyLayout = completeLayout,
  activePlugins = ['tasks-explorer', 'journal', 'productivity']
): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-productivity' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation: 1,
    pageCount: 1,
    config: {
      initialPage: null,
      ignoredFolders: [],
      journalFolder: 'Journal',
      pageTemplate: null,
      productivityLayout: { ...layout } as never,
      capabilityOverrides: {},
      pluginOverrides: { productivity: true },
      diagnostics: [],
      activeFeatures: [],
      activePlugins,
      capabilityOverrideIds: [],
      pluginOverrideIds: ['productivity']
    },
    pages: []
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

function docButton(label: string): HTMLButtonElement {
  const found = Array.from(document.body.querySelectorAll('button')).find(
    (candidate) => candidate.textContent?.trim() === label
  );
  if (!found) throw new Error(`Document button not found: ${label}`);
  return found;
}

async function clickDocButton(label: string): Promise<void> {
  docButton(label).click();
  await nextTick();
  await flushPromises();
}

function setDocumentValue(selector: string, value: string): void {
  const element = document.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement | null;
  if (!element) throw new Error(`Field not found: ${selector}`);
  element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  setActivePinia(createPinia());
  setLocaleCatalog(null);
  document.documentElement.lang = 'en';
  document.body.innerHTML = '';
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('productivity layout dialog', () => {
  it('suggests localized paths and resets without saving until confirmed', async () => {
    document.documentElement.lang = 'es';
    const saved: unknown[] = [];
    const request = installBridge((channel, payload) => {
      if (channel === 'productivity:save-layout') {
        saved.push(payload);
        return { ...makeSnapshot(), changed: true };
      }
      if (channel === 'productivity:overview') return emptyOverview();
      if (channel === 'productivity:review-load')
        return { lastCompletedAt: null, inProgress: null };
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot(emptyLayout));
    const productivity = useProductivityStore();
    mount(ProductivityLayoutDialog, { attachTo: document.body });
    productivity.openLayoutSettings();
    await nextTick();
    await flushPromises();
    const inbox = document.querySelector('#productivity-layout-inbox') as HTMLInputElement;
    const projects = document.querySelector('#productivity-layout-projects') as HTMLInputElement;
    expect(inbox.value).toBe('Productividad/Bandeja de entrada.md');
    expect(projects.value).toBe('Proyectos');
    expect(document.activeElement?.id).toBe('productivity-layout-inbox');

    document.documentElement.lang = 'fr';
    await clickDocButton('Use Language Suggestions');
    expect((document.querySelector('#productivity-layout-inbox') as HTMLInputElement).value).toBe(
      'Productivité/Boîte de réception.md'
    );
    expect(saved).toHaveLength(0);
    expect(request).not.toHaveBeenCalledWith('productivity:save-layout', expect.anything());

    await clickDocButton('Save Layout');
    expect(saved).toEqual([
      {
        layout: {
          ...completeLayout,
          inbox: 'Productivité/Boîte de réception.md',
          actions: 'Productivité/Actions.md',
          waiting: 'Productivité/En attente.md',
          someday: 'Productivité/Plus tard.md',
          projectsFolder: 'Projets'
        }
      }
    ]);
  });

  it('keeps configured paths when language changes and reports save failures', async () => {
    document.documentElement.lang = 'es';
    const request = installBridge((channel) => {
      if (channel === 'productivity:save-layout') {
        const error = new Error('bad path') as Error & { code?: string };
        error.code = 'invalid-path';
        return Promise.reject(error);
      }
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    mount(ProductivityLayoutDialog, { attachTo: document.body });
    productivity.openLayoutSettings();
    await nextTick();
    await flushPromises();
    expect((document.querySelector('#productivity-layout-inbox') as HTMLInputElement).value).toBe(
      'Productivity/Inbox.md'
    );
    document.documentElement.lang = 'en';
    productivity.closeLayoutSettings();
    await nextTick();
    productivity.openLayoutSettings();
    await nextTick();
    await flushPromises();
    expect((document.querySelector('#productivity-layout-inbox') as HTMLInputElement).value).toBe(
      'Productivity/Inbox.md'
    );
    await clickDocButton('Save Layout');
    expect(request).toHaveBeenCalledWith(
      'productivity:save-layout',
      expect.anything(),
      'ws-productivity'
    );
    expect(document.body.textContent).toContain('valid configuration');
    expect(productivity.layoutDialogOpen).toBe(true);
  });
});

describe('quick capture dialog', () => {
  it('focuses the field, captures with Enter, and keeps input after failure', async () => {
    let fail = false;
    const payloads: unknown[] = [];
    installBridge((channel, payload) => {
      if (channel === 'productivity:capture') {
        if (fail) {
          const error = new Error('conflict') as Error & { code?: string };
          error.code = 'conflict';
          return Promise.reject(error);
        }
        payloads.push(payload);
        return {
          capture: {
            path: 'Productivity/Inbox.md',
            blockStart: 0,
            blockEnd: 5,
            blockText: '- Idea',
            baseline: { hash: 'h', size: 5, mtimeMs: 1, exists: true },
            createdNote: false
          },
          snapshot: makeSnapshot()
        };
      }
      if (channel === 'productivity:overview') return emptyOverview();
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    mount(QuickCaptureDialog, { attachTo: document.body });
    productivity.openCapture();
    await nextTick();
    await flushPromises();
    const textarea = document.querySelector('#productivity-quick-capture') as HTMLTextAreaElement;
    expect(document.activeElement).toBe(textarea);
    setDocumentValue('#productivity-quick-capture', 'Idea');
    await nextTick();
    textarea.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    );
    await flushPromises();
    expect(payloads).toEqual([{ text: 'Idea' }]);
    expect(productivity.captureOpen).toBe(false);

    fail = true;
    productivity.openCapture();
    await nextTick();
    await flushPromises();
    const failing = document.querySelector('#productivity-quick-capture') as HTMLTextAreaElement;
    setDocumentValue('#productivity-quick-capture', 'Keep this text');
    await nextTick();
    await clickDocButton('Capture');
    expect(productivity.captureOpen).toBe(true);
    expect(failing.value).toBe('Keep this text');
    expect(document.body.textContent).toContain('changed outside');
  });
});

describe('inbox clarification', () => {
  async function mountInbox(handler: (payload: unknown) => unknown) {
    const calls: unknown[] = [];
    installBridge((channel, payload) => {
      if (channel === 'productivity:clarify') {
        calls.push(payload);
        return handler(payload);
      }
      if (channel === 'productivity:overview') return emptyOverview();
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    productivity.overview = inboxOverview();
    const wrapper = mount(ProductivityInbox);
    return { wrapper, calls, productivity };
  }

  function clarifyResult(decision: { kind: string }) {
    return {
      result: {
        decision: decision.kind,
        destinationPath: null,
        projectPath: null,
        sourceBaseline: null,
        undo:
          decision.kind === 'discard' || decision.kind === 'do-now'
            ? {
                path: 'Productivity/Inbox.md',
                blockStart: 10,
                blockEnd: 20,
                blockText: '- Call Ana'
              }
            : null
      },
      snapshot: makeSnapshot()
    };
  }

  it('clarifies to a next action with annotations and edited text', async () => {
    const { wrapper, calls } = await mountInbox((payload) =>
      clarifyResult((payload as { decision: { kind: string } }).decision)
    );
    const textarea = wrapper.find('#productivity-clarify-text');
    expect((textarea.element as HTMLTextAreaElement).value).toBe('Call Ana');
    await textarea.setValue('Call Ana about budget');
    await button(wrapper, 'Next Action').trigger('click');
    await wrapper.find('#productivity-contexts').setValue('phone, desk');
    await wrapper.find('#productivity-minutes').setValue('15');
    await wrapper.find('#productivity-energy').setValue('high');
    await button(wrapper, 'Save Next Action').trigger('click');
    await flushPromises();
    expect(calls[0]).toMatchObject({
      decision: {
        kind: 'next-action',
        text: 'Call Ana about budget',
        destination: { kind: 'actions' },
        annotations: { contexts: ['phone', 'desk'], minutes: 15, energy: 'high' }
      }
    });
    expect(wrapper.text()).toContain('Inbox Is Empty');
  });

  it('supports reference, someday, project, scheduled, waiting, discard, and do-now decisions', async () => {
    // Reference new note
    let ctx = await mountInbox((payload) =>
      clarifyResult((payload as { decision: { kind: string } }).decision)
    );
    await button(ctx.wrapper, 'Reference').trigger('click');
    await ctx.wrapper.find('#productivity-reference-title').setValue('Link note');
    await ctx.wrapper.find('#productivity-reference-path').setValue('Notes/Link.md');
    await button(ctx.wrapper, 'Save Reference').trigger('click');
    await flushPromises();
    expect(ctx.calls[0]).toMatchObject({
      decision: {
        kind: 'reference',
        target: { kind: 'new', path: 'Notes/Link.md', title: 'Link note' }
      }
    });

    // Someday
    setActivePinia(createPinia());
    ctx = await mountInbox((payload) =>
      clarifyResult((payload as { decision: { kind: string } }).decision)
    );
    await button(ctx.wrapper, 'Someday').trigger('click');
    await button(ctx.wrapper, 'Move to Someday').trigger('click');
    await flushPromises();
    expect(ctx.calls[0]).toMatchObject({ decision: { kind: 'someday', text: 'Call Ana' } });

    // Project
    setActivePinia(createPinia());
    ctx = await mountInbox((payload) =>
      clarifyResult((payload as { decision: { kind: string } }).decision)
    );
    await button(ctx.wrapper, 'Project').trigger('click');
    await ctx.wrapper.find('#productivity-project-title').setValue('Launch');
    await ctx.wrapper.find('#productivity-project-outcome').setValue('Live');
    await button(ctx.wrapper, 'Create Project').trigger('click');
    await flushPromises();
    expect(ctx.calls[0]).toMatchObject({
      decision: { kind: 'project', title: 'Launch', outcome: 'Live', text: 'Call Ana' }
    });

    // Scheduled
    setActivePinia(createPinia());
    ctx = await mountInbox((payload) =>
      clarifyResult((payload as { decision: { kind: string } }).decision)
    );
    await button(ctx.wrapper, 'Scheduled').trigger('click');
    await ctx.wrapper.find('#productivity-scheduled-date').setValue('2026-12-30T10:00');
    await button(ctx.wrapper, 'Schedule Action').trigger('click');
    await flushPromises();
    expect(ctx.calls[0]).toMatchObject({
      decision: { kind: 'scheduled', scheduled: '2026-12-30T10:00' }
    });

    // Waiting
    setActivePinia(createPinia());
    ctx = await mountInbox((payload) =>
      clarifyResult((payload as { decision: { kind: string } }).decision)
    );
    await button(ctx.wrapper, 'Waiting For').trigger('click');
    await ctx.wrapper.find('#productivity-follow-date').setValue('2026-12-30');
    await button(ctx.wrapper, 'Save Waiting Item').trigger('click');
    await flushPromises();
    expect(ctx.calls[0]).toMatchObject({
      decision: { kind: 'waiting', followUp: '2026-12-30', destination: { kind: 'waiting' } }
    });

    // Discard immediate
    setActivePinia(createPinia());
    ctx = await mountInbox((payload) =>
      clarifyResult((payload as { decision: { kind: string } }).decision)
    );
    await button(ctx.wrapper, 'Discard').trigger('click');
    await flushPromises();
    expect(ctx.calls[0]).toMatchObject({ decision: { kind: 'discard' } });

    // Do now keeps item until done
    setActivePinia(createPinia());
    ctx = await mountInbox((payload) =>
      clarifyResult((payload as { decision: { kind: string } }).decision)
    );
    await button(ctx.wrapper, 'Do Now').trigger('click');
    expect(ctx.calls).toHaveLength(0);
    await button(ctx.wrapper, 'Mark Done').trigger('click');
    await flushPromises();
    expect(ctx.calls[0]).toMatchObject({ decision: { kind: 'do-now' } });
  });

  it('retains the item and shows a localized failure when clarification fails', async () => {
    installBridge((channel) => {
      if (channel === 'productivity:clarify') {
        const error = new Error('conflict') as Error & { code?: string };
        error.code = 'conflict';
        return Promise.reject(error);
      }
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    productivity.overview = inboxOverview();
    const wrapper = mount(ProductivityInbox);
    await wrapper.find('#productivity-clarify-text').setValue('Edited');
    await button(wrapper, 'Discard').trigger('click');
    await flushPromises();
    expect(wrapper.find('#productivity-clarify-text').element).toBeTruthy();
    expect(wrapper.text()).toContain('changed outside');
  });
});

describe('productivity views and review', () => {
  function richOverview(): ProductivityOverview {
    const today = (() => {
      const now = new Date();
      return `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    })();
    return {
      ...emptyOverview(),
      nextActions: [
        action({ text: 'Call Ana', contexts: ['phone'], minutes: 15, energy: 'high' }),
        action({
          text: 'Unannotated',
          blockText: '- [ ] Unannotated',
          markerStart: 12,
          markerEnd: 15,
          blockStart: 20,
          blockEnd: 36,
          lineNumber: 4
        })
      ],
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
          followUp: '2026-12-26',
          blockText: '- [ ] Wait quote #waiting #follow/2026-12-26'
        })
      ],
      scheduled: [
        action({ text: 'Ship', kind: 'scheduled', scheduled: today }),
        action({
          text: 'Overdue',
          kind: 'scheduled',
          scheduled: '2026-01-01',
          blockText: '- [ ] Overdue #scheduled/2026-01-01'
        })
      ],
      someday: [
        {
          notePath: 'Productivity/Someday.md' as never,
          text: 'Learn piano',
          lineNumber: 3,
          blockStart: 0,
          blockEnd: 13,
          blockText: '- Learn piano'
        }
      ]
    };
  }

  it('filters next actions without hiding unannotated items and shows stalled/Today cues', async () => {
    const request = installBridge((channel) => {
      if (channel === 'productivity:overview') return richOverview();
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    productivity.overview = richOverview();
    const wrapper = mount(ProductivityView);
    await button(wrapper, 'Next Actions').trigger('click');
    expect(wrapper.text()).toContain('Call Ana');
    expect(wrapper.text()).toContain('Unannotated');
    await wrapper.find('#productivity-filter-context').trigger('click');
    await wrapper.find('#productivity-filter-time').setValue('30');
    await wrapper.find('#productivity-filter-energy').setValue('high');
    await nextTick();
    expect(wrapper.text()).toContain('Other Actions, Including Unclassified or Unestimated');
    await button(wrapper, 'Projects').trigger('click');
    expect(wrapper.text()).toContain('Stalled: No Next Step');
    await button(wrapper, 'Today').trigger('click');
    expect(wrapper.text()).toContain('Ship');
    expect(wrapper.text()).toContain('Overdue');
    expect(wrapper.text()).toContain('Wait quote');
    await button(wrapper, 'Waiting For').trigger('click');
    expect(wrapper.text()).toContain('Follow Up');
    expect(request).not.toHaveBeenCalledWith('productivity:overview', undefined);
  });

  it('runs a resumable review and records only local review state', async () => {
    let stored = { lastCompletedAt: null as string | null, inProgress: null as unknown };
    const calls: string[] = [];
    installBridge((channel, payload) => {
      calls.push(channel);
      if (channel === 'productivity:overview') return richOverview();
      if (channel === 'productivity:review-load') return stored;
      if (channel === 'productivity:review-save') {
        stored = (payload as { state: typeof stored }).state;
        return stored;
      }
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    productivity.overview = richOverview();
    const wrapper = mount(ProductivityView);
    await button(wrapper, 'Review').trigger('click');
    await button(wrapper, 'Start Review').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('0 of 6 sections reviewed');
    for (let step = 0; step < 6; step += 1) {
      await button(wrapper, 'Mark Section Reviewed').trigger('click');
      await flushPromises();
    }
    expect(wrapper.text()).toContain('6 of 6 sections reviewed');
    await button(wrapper, 'Finish Review').trigger('click');
    await flushPromises();
    expect(stored.lastCompletedAt).not.toBeNull();
    expect(stored.inProgress).toBeNull();
    expect(calls.every((channel) => channel.startsWith('productivity:review'))).toBe(true);
    expect(wrapper.text()).toContain('Last Review:');

    // Reopen with saved progress and resume.
    stored = {
      lastCompletedAt: '2026-12-27T00:00:00Z',
      inProgress: { currentSection: 'calendar', completedSections: ['inbox'] }
    };
    setActivePinia(createPinia());
    notebook.applySnapshot(makeSnapshot());
    const resumed = useProductivityStore();
    resumed.overview = richOverview();
    await resumed.loadReviewState();
    const second = mount(ProductivityView);
    await button(second, 'Review').trigger('click');
    expect(second.text()).toContain('1 of 6 sections reviewed');
    expect(second.text()).toContain('Calendar');
  });

  it('confirms completion of a project that still has open tasks', async () => {
    const payloads: unknown[] = [];
    let failDone = true;
    const request = installBridge((channel, payload) => {
      if (channel === 'productivity:set-project-status') {
        payloads.push(payload);
        if (failDone) {
          failDone = false;
          const error = new Error('open tasks') as Error & { code?: string };
          error.code = 'open-tasks';
          return Promise.reject(error);
        }
        return {
          result: {
            path: 'Projects/Idle.md',
            status: 'done',
            openTaskCount: 0,
            baseline: { hash: 'h', size: 1, mtimeMs: 1, exists: true }
          },
          snapshot: makeSnapshot()
        };
      }
      if (channel === 'productivity:overview') return richOverview();
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    productivity.overview = richOverview();
    const wrapper = mount(ProductivityView, { attachTo: document.body });
    await button(wrapper, 'Projects').trigger('click');
    await wrapper.find('button[aria-label="Project Actions"]').trigger('click');
    await button(wrapper, 'Mark Done').trigger('click');
    await flushPromises();
    expect(document.body.textContent).toContain('still has open tasks');
    const confirm = document.querySelector(
      '.cp-modal-footer .cp-button--destructive'
    ) as HTMLButtonElement;
    expect(confirm).not.toBeNull();
    confirm.click();
    await flushPromises();
    expect(payloads).toEqual([
      { path: 'Projects/Idle.md', status: 'done', confirmOpenTasks: false },
      { path: 'Projects/Idle.md', status: 'done', confirmOpenTasks: true }
    ]);
    expect(request).toHaveBeenCalledWith(
      'productivity:set-project-status',
      expect.anything(),
      'ws-productivity'
    );
  });

  it('translates labels on a language switch without changing configured paths', async () => {
    installBridge(() => ({}));
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    productivity.overview = emptyOverview();
    const wrapper = mount(ProductivityView);
    expect(wrapper.text()).toContain('Inbox');
    expect(productivity.configuredLayout?.inbox).toBe('Productivity/Inbox.md');
    const es = parsePoCatalog(readFileSync('po/es/LC_MESSAGES/cartapacio.po', 'utf8'), 'es');
    setLocaleCatalog(es);
    await nextTick();
    expect(wrapper.text()).toContain('Bandeja de entrada');
    expect(wrapper.text()).toContain('Próximas acciones');
    expect(productivity.configuredLayout?.inbox).toBe('Productivity/Inbox.md');
    expect(notebook.snapshot?.config.productivityLayout.inbox).toBe('Productivity/Inbox.md');
  });

  it('shows and focuses inline quick capture when the view opens and uses a gear settings button', async () => {
    const payloads: unknown[] = [];
    let resolveCapture: ((value: unknown) => void) | null = null;
    installBridge((channel, payload) => {
      if (channel === 'productivity:capture') {
        payloads.push(payload);
        return new Promise((resolve) => {
          resolveCapture = resolve;
        });
      }
      if (channel === 'productivity:overview') return emptyOverview();
      return {};
    });
    const notebook = useNotebookStore();
    notebook.applySnapshot(makeSnapshot());
    const productivity = useProductivityStore();
    productivity.overview = emptyOverview();
    const wrapper = mount(ProductivityView, { attachTo: document.body });
    await nextTick();
    await flushPromises();
    const input = wrapper.find('input[aria-label="Quick Capture"]');
    expect(input.exists()).toBe(true);
    expect(document.activeElement).toBe(input.element);
    expect(button(wrapper, 'Capture').exists()).toBe(true);
    const gear = wrapper.find('button[aria-label="Layout Settings"]');
    expect(gear.exists()).toBe(true);
    await input.setValue('Inline idea');
    await input.trigger('keydown', { key: 'Enter' });
    await nextTick();
    expect(payloads).toEqual([{ text: 'Inline idea' }]);
    expect((input.element as HTMLInputElement).disabled).toBe(true);
    expect(resolveCapture).not.toBeNull();
    resolveCapture!({
      capture: {
        path: 'Productivity/Inbox.md',
        blockStart: 0,
        blockEnd: 10,
        blockText: '- Inline idea',
        baseline: { hash: 'h', size: 10, mtimeMs: 1, exists: true },
        createdNote: false
      },
      snapshot: makeSnapshot()
    });
    await flushPromises();
    await nextTick();
    expect((input.element as HTMLInputElement).disabled).toBe(false);
    expect((input.element as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(input.element);
  });

  it('maps the quick-capture accelerator through the shortcut table', () => {
    expect(actionForKeyboardEvent({ key: 'I', ctrlKey: true, shiftKey: true })).toBe(
      'productivity-capture'
    );
  });

  it('gates MainMenu entries behind plugin activation', async () => {
    const hidden = mount(MainMenu, {
      props: { hasNotebook: true, journalActive: false, productivityActive: false }
    });
    await hidden.find('button').trigger('click');
    expect(hidden.text()).not.toContain('Productivity');
    expect(hidden.text()).not.toContain('Quick Capture');
    const shown = mount(MainMenu, {
      props: { hasNotebook: true, journalActive: false, productivityActive: true }
    });
    await shown.find('button').trigger('click');
    expect(shown.text()).toContain('Productivity');
    expect(shown.text()).toContain('Quick Capture');
  });
});
