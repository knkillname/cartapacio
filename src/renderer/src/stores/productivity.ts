/** Renderer productivity plugin store: views, capture, clarification, review, and layout setup. */

import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import type { NotebookSnapshotDto } from '@core/model/app';
import type { EnergyLevel } from '@core/productivity/metadata';
import {
  appendListBlock,
  findUniqueBlock,
  formatCaptureBlock,
  removeListBlock
} from '@core/productivity/metadata';
import type { ProductivityLayoutInput } from '@core/productivity/layout';
import { completeProductivityLayout, suggestProductivityLayout } from '@core/productivity/layout';
import type { ProductivityReviewState, ReviewSectionId } from '@core/productivity/review';
import {
  completeReviewSection,
  defaultReviewState,
  finishReview,
  startOrResumeReview
} from '@core/productivity/review';
import type { ProductivityAction, ProductivityOverview } from '@core/productivity/views';
import type {
  ActionAnnotationInput,
  ActionDestination,
  CaptureResult,
  ClarifyDecision,
  ClarifyResult,
  ProductivityActionRef,
  ProductivityItemSnapshot,
  SetProjectStatusResult
} from '@core/productivity/workflow';
import type { ProjectStatus } from '@core/productivity/metadata';
import { t } from '../i18n';
import { useAppStore } from './app';
import { useNotebookStore } from './notebook';

export type ProductivitySection =
  'inbox' | 'next' | 'projects' | 'waiting' | 'scheduled' | 'someday' | 'today' | 'review';

export interface ProductivityFilters {
  context: string | null;
  maxMinutes: number | null;
  energy: EnergyLevel | null;
}

interface CaptureUndo {
  capture: CaptureResult;
}

function activeLocale(): string {
  if (typeof document !== 'undefined' && document.documentElement.lang) {
    return document.documentElement.lang;
  }
  if (typeof navigator !== 'undefined' && navigator.language) return navigator.language;
  return 'en';
}

function attachCode(error: unknown): Error & { code?: string } {
  const source = error as { code?: string; message?: string } | null;
  const code = source?.code;
  const messages: Record<string, string> = {
    'invalid-path': t('The productivity layout needs a valid configuration'),
    'invalid-input': t('Check the entered values and try again'),
    'not-found': t('That note or item no longer exists'),
    'not-a-note': t('The configured note is not a valid Cartapacio note'),
    conflict: t('The note changed outside this view. Refresh and try again.'),
    'not-active-project': t('That note is not an active project'),
    'open-tasks': t('This project still has open tasks'),
    'source-removal-failed': t('The item was copied but could not be removed from the inbox'),
    'already-exists': t('A note already exists at that location'),
    io: t('The operation could not be saved. Check the notebook and try again.'),
    unsupported: t('This operation is not supported')
  };
  const message = (code && messages[code]) || (source?.message ?? t('The operation failed'));
  const result = new Error(message) as Error & { code?: string };
  if (code) result.code = code;
  return result;
}

export const useProductivityStore = defineStore('productivity', () => {
  const app = useAppStore();
  const notebook = useNotebookStore();

  const available = computed(() =>
    (notebook.snapshot?.config.activePlugins ?? []).includes('productivity')
  );
  const layoutConfig = computed(() => notebook.snapshot?.config.productivityLayout ?? null);
  const configuredLayout = computed(() =>
    layoutConfig.value ? completeProductivityLayout(layoutConfig.value) : null
  );
  const layoutComplete = computed(() => configuredLayout.value !== null);

  const section = ref<ProductivitySection>('inbox');
  const overview = ref<ProductivityOverview | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const filters = ref<ProductivityFilters>({ context: null, maxMinutes: null, energy: null });
  const captureOpen = ref(false);
  const captureError = ref<string | null>(null);
  const pendingCaptureText = ref<string | null>(null);
  const layoutDialogOpen = ref(false);
  const layoutError = ref<string | null>(null);
  const layoutSaving = ref(false);
  const review = ref<ProductivityReviewState>(defaultReviewState());
  const captureUndo = ref<CaptureUndo | null>(null);
  const captureVersion = ref(0);

  let loadSequence = 0;

  function clearState(): void {
    overview.value = null;
    error.value = null;
    loading.value = false;
    review.value = defaultReviewState();
    captureOpen.value = false;
    captureError.value = null;
    pendingCaptureText.value = null;
    layoutDialogOpen.value = false;
    layoutError.value = null;
    captureUndo.value = null;
    loadSequence += 1;
  }

  async function refresh(): Promise<void> {
    if (!notebook.hasNotebook || !available.value) {
      overview.value = null;
      return;
    }
    if (!layoutComplete.value) {
      overview.value = null;
      error.value = null;
      return;
    }
    loadSequence += 1;
    const token = loadSequence;
    loading.value = true;
    error.value = null;
    try {
      const next = await notebook.call<ProductivityOverview>(
        'productivity:overview',
        undefined,
        notebook.snapshot?.workspaceId
      );
      if (token !== loadSequence) return;
      overview.value = next;
    } catch (caught) {
      if (token !== loadSequence) return;
      overview.value = null;
      error.value = attachCode(caught).message;
    } finally {
      if (token === loadSequence) loading.value = false;
    }
  }

  async function loadReviewState(): Promise<void> {
    if (!notebook.hasNotebook || !available.value) {
      review.value = defaultReviewState();
      return;
    }
    try {
      review.value = await notebook.call<ProductivityReviewState>(
        'productivity:review-load',
        undefined,
        notebook.snapshot?.workspaceId
      );
    } catch {
      review.value = defaultReviewState();
    }
  }

  async function open(nextSection?: ProductivitySection): Promise<void> {
    if (!notebook.hasNotebook || !available.value) return;
    if (!(await notebook.flushPending())) return;
    notebook.openProductivityView();
    if (nextSection) section.value = nextSection;
    if (!layoutComplete.value) {
      layoutError.value = null;
      layoutDialogOpen.value = true;
    }
    await Promise.all([refresh(), loadReviewState()]);
  }

  function close(): void {
    notebook.closeProductivityView();
  }

  async function toggle(): Promise<void> {
    if (notebook.contentView === 'productivity') close();
    else await open();
  }

  function openCapture(): void {
    if (!notebook.hasNotebook || !available.value) return;
    captureError.value = null;
    captureOpen.value = true;
  }

  function closeCapture(): void {
    captureOpen.value = false;
    captureError.value = null;
    pendingCaptureText.value = null;
  }

  function openLayoutSettings(): void {
    if (!notebook.hasNotebook || !available.value) return;
    pendingCaptureText.value = null;
    layoutError.value = null;
    layoutDialogOpen.value = true;
  }

  function closeLayoutSettings(): void {
    layoutDialogOpen.value = false;
    layoutError.value = null;
    pendingCaptureText.value = null;
  }

  function suggestedLayout(): ProductivityLayoutInput {
    const layout = suggestProductivityLayout(activeLocale());
    return {
      inbox: layout.inbox,
      actions: layout.actions,
      waiting: layout.waiting,
      someday: layout.someday,
      projectsFolder: layout.projectsFolder
    };
  }

  function layoutInputFromConfig(): ProductivityLayoutInput | null {
    const config = layoutConfig.value;
    if (!config) return null;
    const fields = [
      config.inbox,
      config.actions,
      config.waiting,
      config.someday,
      config.projectsFolder
    ];
    if (fields.some((field) => field === null)) return null;
    return {
      inbox: config.inbox ?? '',
      actions: config.actions ?? '',
      waiting: config.waiting ?? '',
      someday: config.someday ?? '',
      projectsFolder: config.projectsFolder ?? ''
    };
  }

  async function saveLayout(input: ProductivityLayoutInput): Promise<boolean> {
    if (!notebook.snapshot) return false;
    layoutSaving.value = true;
    layoutError.value = null;
    try {
      const result = await notebook.call<NotebookSnapshotDto & { changed: boolean }>(
        'productivity:save-layout',
        { layout: input },
        notebook.snapshot.workspaceId
      );
      notebook.applySnapshot(result);
      layoutDialogOpen.value = false;
      await refresh();
      await loadReviewState();
      const pending = pendingCaptureText.value;
      pendingCaptureText.value = null;
      if (pending !== null) await submitCapture(pending);
      return true;
    } catch (caught) {
      layoutError.value = attachCode(caught).message;
      return false;
    } finally {
      layoutSaving.value = false;
    }
  }

  async function submitCapture(text: string): Promise<boolean> {
    if (text.trim() === '') {
      captureError.value = t('Type something to capture');
      return false;
    }
    if (!layoutComplete.value || !configuredLayout.value) {
      pendingCaptureText.value = text;
      captureError.value = null;
      layoutError.value = null;
      layoutDialogOpen.value = true;
      return false;
    }
    captureError.value = null;
    const layout = configuredLayout.value;
    try {
      if (
        notebook.activeContentPath === layout.inbox &&
        notebook.activePage !== null &&
        notebook.snapshot
      ) {
        const blockText = formatCaptureBlock(text);
        const previousBody = notebook.bodyDraft;
        const appended = appendListBlock(previousBody, blockText);
        notebook.bodyDraft = appended.body;
        const saved = await notebook.savePage();
        if (!saved) {
          notebook.bodyDraft = previousBody;
          captureError.value =
            notebook.saveError ?? t('The captured item could not be saved. Try again.');
          return false;
        }
        const capture: CaptureResult = {
          path: layout.inbox,
          blockStart: appended.start,
          blockEnd: appended.end,
          blockText,
          baseline: notebook.baseline ?? {
            hash: '',
            size: 0,
            mtimeMs: 0,
            exists: true
          },
          createdNote: false
        };
        captureUndo.value = { capture };
        captureOpen.value = false;
        await refresh();
        captureVersion.value += 1;
        app.showToast(t('Idea captured'), {
          kind: 'info',
          actionLabel: t('Undo'),
          onAction: () => void undoCapture()
        });
        return true;
      }
      const result = await notebook.call<{
        capture: CaptureResult;
        snapshot: NotebookSnapshotDto;
      }>('productivity:capture', { text }, notebook.snapshot?.workspaceId);
      notebook.applySnapshot(result.snapshot);
      captureUndo.value = { capture: result.capture };
      captureOpen.value = false;
      await refresh();
      captureVersion.value += 1;
      app.showToast(t('Idea captured'), {
        kind: 'info',
        actionLabel: t('Undo'),
        onAction: () => void undoCapture()
      });
      return true;
    } catch (caught) {
      captureError.value = attachCode(caught).message;
      return false;
    }
  }

  async function undoCapture(): Promise<void> {
    const pending = captureUndo.value;
    if (!pending) return;
    try {
      const layout = configuredLayout.value;
      const capture = pending.capture;
      if (
        layout &&
        capture.path === layout.inbox &&
        notebook.activeContentPath === capture.path &&
        notebook.activePage !== null
      ) {
        const located = findUniqueBlock(notebook.bodyDraft, capture.blockText);
        if (!located) throw new Error(t('The captured item changed and cannot be undone'));
        const previousBody = notebook.bodyDraft;
        notebook.bodyDraft = removeListBlock(notebook.bodyDraft, {
          blockStart: located.start,
          blockEnd: located.end
        });
        const saved = await notebook.savePage();
        if (!saved) {
          notebook.bodyDraft = previousBody;
          throw new Error(notebook.saveError ?? t('The capture could not be undone'));
        }
      } else {
        const result = await notebook.call<{ snapshot: NotebookSnapshotDto }>(
          'productivity:undo-capture',
          { capture },
          notebook.snapshot?.workspaceId
        );
        notebook.applySnapshot(result.snapshot);
      }
      captureUndo.value = null;
      await refresh();
    } catch (caught) {
      app.showToast(attachCode(caught).message, { kind: 'error' });
    }
  }

  async function clarify(
    snapshot: ProductivityItemSnapshot,
    decision: ClarifyDecision
  ): Promise<ClarifyResult> {
    try {
      const result = await notebook.call<{
        result: ClarifyResult;
        snapshot: NotebookSnapshotDto;
      }>('productivity:clarify', { snapshot, decision }, notebook.snapshot?.workspaceId);
      notebook.applySnapshot(result.snapshot);
      await refresh();
      if ((decision.kind === 'discard' || decision.kind === 'do-now') && result.result.undo) {
        const undo = result.result.undo;
        app.showToast(t('Item removed from the inbox'), {
          kind: 'info',
          actionLabel: t('Undo'),
          onAction: () => void undoRemove(undo)
        });
      }
      return result.result;
    } catch (caught) {
      throw attachCode(caught);
    }
  }

  async function undoRemove(undo: {
    path: string;
    blockStart: number;
    blockEnd: number;
    blockText: string;
  }): Promise<void> {
    try {
      const result = await notebook.call<{ snapshot: NotebookSnapshotDto }>(
        'productivity:undo-remove',
        { undo },
        notebook.snapshot?.workspaceId
      );
      notebook.applySnapshot(result.snapshot);
      await refresh();
      app.showToast(t('Item restored to the inbox'), { kind: 'info' });
    } catch (caught) {
      app.showToast(attachCode(caught).message, { kind: 'error' });
    }
  }

  async function completeAction(action: ProductivityAction): Promise<void> {
    try {
      const result = await notebook.call<{ snapshot: NotebookSnapshotDto }>(
        'productivity:complete-action',
        {
          action: {
            notePath: action.notePath,
            blockStart: action.blockStart,
            blockEnd: action.blockEnd,
            blockText: action.blockText,
            text: action.text,
            markerStart: action.markerStart,
            markerEnd: action.markerEnd
          } satisfies ProductivityActionRef
        },
        notebook.snapshot?.workspaceId
      );
      notebook.applySnapshot(result.snapshot);
      await refresh();
    } catch (caught) {
      throw attachCode(caught);
    }
  }

  async function setProjectStatus(
    path: string,
    status: ProjectStatus,
    confirmOpenTasks = false
  ): Promise<SetProjectStatusResult> {
    try {
      const result = await notebook.call<{
        result: SetProjectStatusResult;
        snapshot: NotebookSnapshotDto;
      }>(
        'productivity:set-project-status',
        { path, status, confirmOpenTasks },
        notebook.snapshot?.workspaceId
      );
      notebook.applySnapshot(result.snapshot);
      await refresh();
      return result.result;
    } catch (caught) {
      throw attachCode(caught);
    }
  }

  async function addAction(
    destination: ActionDestination,
    text: string,
    annotations?: ActionAnnotationInput
  ): Promise<void> {
    try {
      const result = await notebook.call<{
        destinationPath: string;
        snapshot: NotebookSnapshotDto;
      }>(
        'productivity:add-action',
        { destination, text, ...(annotations ? { annotations } : {}) },
        notebook.snapshot?.workspaceId
      );
      notebook.applySnapshot(result.snapshot);
      await refresh();
    } catch (caught) {
      throw attachCode(caught);
    }
  }

  async function persistReview(next: ProductivityReviewState): Promise<void> {
    try {
      review.value = await notebook.call<ProductivityReviewState>(
        'productivity:review-save',
        { state: next },
        notebook.snapshot?.workspaceId
      );
    } catch (caught) {
      app.showToast(attachCode(caught).message, { kind: 'error' });
    }
  }

  async function startReview(): Promise<void> {
    const next = startOrResumeReview(review.value);
    review.value = next;
    await persistReview(next);
  }

  async function completeSection(sectionId: ReviewSectionId): Promise<void> {
    const next = completeReviewSection(review.value, sectionId);
    review.value = next;
    await persistReview(next);
  }

  async function finishCurrentReview(): Promise<void> {
    const next = finishReview(review.value, new Date().toISOString());
    review.value = next;
    await persistReview(next);
  }

  watch(
    () => notebook.snapshot?.workspaceId,
    () => {
      clearState();
      if (available.value && notebook.hasNotebook) void loadReviewState();
    }
  );
  watch(available, (enabled) => {
    if (!enabled) clearState();
  });
  watch(
    () => notebook.snapshot?.generation,
    (current, previous) => {
      if (
        current === previous ||
        current === undefined ||
        notebook.contentView !== 'productivity' ||
        !available.value
      ) {
        return;
      }
      void refresh();
    }
  );

  return {
    available,
    layoutConfig,
    configuredLayout,
    layoutComplete,
    section,
    overview,
    loading,
    error,
    filters,
    captureOpen,
    captureError,
    pendingCaptureText,
    layoutDialogOpen,
    layoutError,
    layoutSaving,
    review,
    captureVersion,
    refresh,
    loadReviewState,
    open,
    close,
    toggle,
    openCapture,
    closeCapture,
    openLayoutSettings,
    closeLayoutSettings,
    suggestedLayout,
    layoutInputFromConfig,
    saveLayout,
    submitCapture,
    undoCapture,
    clarify,
    undoRemove,
    completeAction,
    setProjectStatus,
    addAction,
    startReview,
    completeSection,
    finishCurrentReview
  };
});
