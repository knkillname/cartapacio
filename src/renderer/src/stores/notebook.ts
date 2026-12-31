/** Notebook workspace store: snapshot, active page, sidebar expansion, open flows. */

import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import type {
  DeletedPageDto,
  NotebookOpenResult,
  NotebookStartupNoticeResult,
  NotebookSnapshotDto,
  OpenPageTarget,
  PageDto,
  PageMutationResult,
  PageReadResult,
  RecoverySnapshotDto,
  SavePageResult
} from '@core/model/app';
import type { FileBaseline, WorkspaceId } from '@core/model/types';
import { pageDisplayTitle, pageEditableTitle } from '@core/notebook/index';
import type { IpcChannel } from '@core/model/ipc';
import { useAppStore } from './app';
import { plainIpcPayload } from './host';
import {
  ancestorsOf,
  createPageMutationApplier,
  createViewActions,
  findPageNode,
  resolveDraftTitleBase
} from './notebook-helpers';
import { createRecoveryActions } from './notebook-recovery';
import { showNotebookNotices } from './notebook-notices';
import { presentError } from '../errors';
import { NavigationHistory, brokenReasonMessage, type LinkResolution } from '@core/links/index';
import { asRelPath, pageBaseFromContent, pageContentPath } from '@core/model/index';

function bridge() {
  const api = window.cartapacio;
  if (!api) throw new Error('Cartapacio host bridge is unavailable');
  return api;
}

export const useNotebookStore = defineStore('notebook', () => {
  const app = useAppStore();
  const snapshot = ref<NotebookSnapshotDto | null>(null);
  const activeBasePath = ref<string | null>(null);
  const activeContentPath = ref<string | null>(null);
  const activePage = ref<PageReadResult | null>(null);
  const openInEdit = ref(false);
  const contentView = ref<'content' | 'search' | 'tasks' | 'resources' | 'productivity'>('content');
  const searchReturnView = ref<'content' | 'tasks' | 'resources' | 'productivity'>('content');
  const expanded = ref<Set<string>>(new Set());
  const recent = ref<{ root: string; name: string }[]>([]);
  const notebookChooserMode = ref<'open' | 'new' | null>(null);
  const loading = ref(false);
  const savedTitle = ref('');
  const savedBody = ref('');
  const titleDraft = ref('');
  const bodyDraft = ref('');
  const baseline = ref<FileBaseline | null>(null);
  const saveError = ref<string | null>(null);
  const conflict = ref<'modified-note' | 'missing' | 'non-note' | null>(null);
  const conflictModalOpen = ref(false);
  const titleError = ref<string | null>(null);
  const saving = ref(false);
  const recoverySnapshots = ref<RecoverySnapshotDto[]>([]);
  const recoveryDialogOpen = ref(false);
  const focusTitleRequest = ref(0);
  const editorResetToken = ref(0);
  const dirty = computed(
    () => titleDraft.value !== savedTitle.value || bodyDraft.value !== savedBody.value
  );
  const titlePlaceholder = computed(
    () =>
      activePage.value?.displayTitle ?? pageDisplayTitle((activeBasePath.value ?? 'page') as never)
  );
  const canGoBack = ref(false);
  const canGoForward = ref(false);
  const history = new NavigationHistory();
  const activeNode = computed(() =>
    findPageNode(snapshot.value?.pages ?? [], activeBasePath.value)
  );
  const activeTitle = computed(
    () => activeNode.value?.title ?? snapshot.value?.rootName ?? 'Cartapacio'
  );
  const hasNotebook = computed(() => snapshot.value !== null);
  const hasPages = computed(() => (snapshot.value?.pageCount ?? 0) > 0);
  const activeWorkspaceId = computed<WorkspaceId | null>(() => snapshot.value?.workspaceId ?? null);

  async function call<T>(
    channel: IpcChannel,
    payload?: unknown,
    workspaceId?: WorkspaceId | null
  ): Promise<T> {
    const id = workspaceId === undefined ? snapshot.value?.workspaceId : (workspaceId ?? undefined);
    return bridge().request<T>(channel, plainIpcPayload(payload), id);
  }

  function expandAncestors(basePath: string): void {
    if (!snapshot.value) return;
    const trail = ancestorsOf(snapshot.value.pages, basePath) ?? [];
    const next = new Set(expanded.value);
    for (const ancestor of trail) next.add(ancestor);
    expanded.value = next;
  }

  function isExpanded(basePath: string): boolean {
    return expanded.value.has(basePath);
  }

  function collapseAll(): void {
    expanded.value = new Set();
  }

  function loadEditorFromPage(result: PageReadResult): void {
    editorResetToken.value += 1;
    savedTitle.value = result.kind === 'content' ? result.title : result.displayTitle;
    savedBody.value = result.body;
    titleDraft.value = savedTitle.value;
    bodyDraft.value = result.body;
    baseline.value = result.kind === 'content' ? result.baseline : null;
    saveError.value = null;
    conflict.value = null;
    conflictModalOpen.value = false;
    titleError.value = null;
  }

  async function flushPending(): Promise<boolean> {
    if (!openInEdit.value || !dirty.value || !activeContentPath.value || !activePage.value) {
      return true;
    }
    return savePage();
  }

  async function savePage(force = false): Promise<boolean> {
    if (!snapshot.value || !activeContentPath.value || !activePage.value) return false;
    if (!dirty.value && !force) return true;
    if (titleDraft.value !== savedTitle.value && !force) {
      const renamed = await commitTitle();
      if (!renamed) return false;
      if (!dirty.value) return true;
    }
    saving.value = true;
    saveError.value = null;
    try {
      const result = await call<SavePageResult>(
        'pages:save',
        {
          contentPath: activeContentPath.value,
          title: titleDraft.value,
          body: bodyDraft.value,
          baseline: baseline.value,
          force
        },
        snapshot.value.workspaceId
      );
      if (result.status === 'conflict') {
        conflict.value = result.conflict;
        conflictModalOpen.value = true;
        return false;
      }
      savedTitle.value = result.title;
      savedBody.value = result.body;
      titleDraft.value = result.title;
      bodyDraft.value = result.body;
      baseline.value = result.baseline;
      activePage.value = {
        kind: 'content',
        contentPath: result.contentPath,
        basePath: result.basePath,
        title: result.title,
        displayTitle: result.displayTitle,
        body: result.body,
        created: result.createdTimestamp,
        updated: result.updatedTimestamp,
        baseline: result.baseline
      };
      conflict.value = null;
      conflictModalOpen.value = false;
      titleError.value = null;
      await discardRecoveryFor(String(result.contentPath));
      return true;
    } catch (error) {
      saveError.value = presentError(error, 'Could not save page');
      return false;
    } finally {
      saving.value = false;
    }
  }

  async function toggleEditMode(): Promise<void> {
    if (openInEdit.value) {
      if (await flushPending()) openInEdit.value = false;
    } else if (activePage.value) {
      contentView.value = 'content';
      openInEdit.value = true;
    }
  }

  function revertTitle(): void {
    titleDraft.value = savedTitle.value;
    titleError.value = null;
  }

  async function commitTitle(): Promise<boolean> {
    if (!activePage.value || !activeBasePath.value || !activeContentPath.value) return false;
    titleError.value = null;
    if (titleDraft.value === savedTitle.value) return true;
    const newTitle = titleDraft.value;
    if (baseline.value === null) {
      if (activePage.value.kind === 'draft' && activePage.value.pending) {
        try {
          const result = await call<PageMutationResult>(
            'pages:rename',
            { basePath: activeBasePath.value, newTitle },
            snapshot.value!.workspaceId
          );
          applySnapshot(result.snapshot);
          if (result.change) {
            history.remapForPageMove(result.change.oldBase, result.change.newBase);
            activeBasePath.value = result.change.newBase;
            activeContentPath.value = `${result.change.newBase}.md`;
            expandAncestors(result.change.newBase);
          }
          const fresh = await call<PageReadResult>(
            'pages:read',
            { contentPath: activeContentPath.value },
            snapshot.value!.workspaceId
          );
          activePage.value = fresh;
          savedTitle.value = fresh.kind === 'content' ? fresh.title : fresh.displayTitle;
          titleDraft.value = savedTitle.value;
          return true;
        } catch (error) {
          titleError.value = presentError(error, 'Could not rename page');
          return false;
        }
      }
      const target = resolveDraftTitleBase(
        snapshot.value?.pages ?? [],
        activeBasePath.value,
        newTitle
      );
      if ('error' in target) {
        titleError.value = target.error;
        return false;
      }
      const nextBase = target.basePath;
      const nextContentPath = pageContentPath(nextBase);
      activeBasePath.value = nextBase;
      activeContentPath.value = nextContentPath;
      const editableTitle = pageEditableTitle(nextBase);
      const displayTitle = pageDisplayTitle(nextBase);
      savedTitle.value = editableTitle;
      titleDraft.value = editableTitle;
      activePage.value = {
        ...activePage.value,
        basePath: nextBase,
        contentPath: nextContentPath,
        title: editableTitle,
        displayTitle
      };
      return true;
    }
    try {
      if (bodyDraft.value !== savedBody.value) {
        const bodySave = await call<SavePageResult>(
          'pages:save',
          {
            contentPath: activeContentPath.value,
            title: savedTitle.value,
            body: bodyDraft.value,
            baseline: baseline.value
          },
          snapshot.value!.workspaceId
        );
        if (bodySave.status === 'conflict') {
          conflict.value = bodySave.conflict;
          conflictModalOpen.value = true;
          return false;
        }
        savedBody.value = bodySave.body;
        baseline.value = bodySave.baseline;
      }
      const oldContentPath = activeContentPath.value;
      const result = await call<PageMutationResult>(
        'pages:rename',
        { basePath: activeBasePath.value, newTitle },
        snapshot.value!.workspaceId
      );
      applySnapshot(result.snapshot);
      if (result.change) {
        history.remapForPageMove(result.change.oldBase, result.change.newBase);
        activeBasePath.value = result.change.newBase;
        activeContentPath.value = `${result.change.newBase}.md`;
        expandAncestors(result.change.newBase);
      }
      const fresh = await call<PageReadResult>(
        'pages:read',
        { contentPath: activeContentPath.value },
        snapshot.value!.workspaceId
      );
      loadEditorFromPage(fresh);
      activePage.value = fresh;
      openInEdit.value = true;
      await discardRecoveryFor(oldContentPath);
      await discardRecoveryFor(activeContentPath.value);
      syncHistory();
      return true;
    } catch (error) {
      titleError.value = presentError(error, 'Could not rename page');
      return false;
    }
  }

  async function reloadFromDisk(): Promise<void> {
    if (!activeContentPath.value) return;
    try {
      const result = await call<PageReadResult>(
        'pages:read',
        { contentPath: activeContentPath.value },
        snapshot.value?.workspaceId
      );
      activePage.value = result;
      loadEditorFromPage(result);
      openInEdit.value = true;
    } catch (error) {
      saveError.value = presentError(error, 'Could not reload page');
    }
  }

  async function resolveConflictOverwrite(): Promise<void> {
    if (conflict.value === 'non-note') return;
    await savePage(true);
  }

  function cancelConflict(): void {
    conflictModalOpen.value = false;
  }

  function openConflictDialog(): void {
    if (conflict.value) conflictModalOpen.value = true;
  }

  let recoveryRevision = 0;
  let lastRecoveryCapture: { key: string; revision: number } | null = null;
  let pendingRecoveryCapture: { key: string; revision: number } | null = null;

  async function discardRecoveryFor(relativePath: string): Promise<void> {
    if (!snapshot.value) return;
    const key = `${snapshot.value.rootDisplayPath}\0${relativePath}`;
    if (lastRecoveryCapture?.key === key) lastRecoveryCapture = null;
    if (pendingRecoveryCapture?.key === key) pendingRecoveryCapture = null;
    try {
      await call(
        'recovery:discard',
        { notebookRoot: snapshot.value.rootDisplayPath, relativePath },
        null
      );
      recoverySnapshots.value = recoverySnapshots.value.filter(
        (item) => item.relativePath !== relativePath
      );
    } catch {
      // recovery cleanup is best effort
    }
  }

  async function captureRecoverySnapshot(): Promise<void> {
    if (!snapshot.value || !activeContentPath.value || !dirty.value || !openInEdit.value) return;
    const key = `${snapshot.value.rootDisplayPath}\0${activeContentPath.value}`;
    const revision = recoveryRevision;
    if (
      (lastRecoveryCapture?.key === key && lastRecoveryCapture.revision === revision) ||
      (pendingRecoveryCapture?.key === key && pendingRecoveryCapture.revision === revision)
    ) {
      return;
    }
    pendingRecoveryCapture = { key, revision };
    try {
      await call(
        'recovery:capture',
        {
          notebookRoot: snapshot.value.rootDisplayPath,
          relativePath: activeContentPath.value,
          draft: activePage.value?.kind === 'draft',
          title: titleDraft.value,
          body: bodyDraft.value,
          capturedAt: new Date().toISOString(),
          revision
        },
        null
      );
      if (
        !lastRecoveryCapture ||
        lastRecoveryCapture.key !== key ||
        revision >= lastRecoveryCapture.revision
      ) {
        lastRecoveryCapture = { key, revision };
      }
    } catch {
      // best effort
    } finally {
      if (pendingRecoveryCapture?.key === key && pendingRecoveryCapture.revision === revision) {
        pendingRecoveryCapture = null;
      }
    }
  }

  const { loadRecovery, restoreRecovery, discardRecovery } = createRecoveryActions({
    call,
    snapshot,
    titleDraft,
    bodyDraft,
    recoverySnapshots,
    recoveryDialogOpen,
    openContentPath: (contentPath, draftTitle, edit, recordHistory) =>
      openContentPath(contentPath, draftTitle, edit, recordHistory)
  });

  let recoveryTimer: ReturnType<typeof setTimeout> | null = null;
  watch([titleDraft, bodyDraft, openInEdit, activeContentPath], (values, previous) => {
    const draftChanged =
      values[0] !== previous[0] || values[1] !== previous[1] || values[3] !== previous[3];
    if (draftChanged) recoveryRevision += 1;
    if (recoveryTimer) clearTimeout(recoveryTimer);
    recoveryTimer = setTimeout(() => {
      void captureRecoverySnapshot();
    }, 350);
  });

  const mutatePage = createPageMutationApplier({
    call,
    snapshot,
    activeBasePath,
    activeContentPath,
    activePage,
    expandAncestors,
    loadEditorFromPage,
    remapHistory: (oldBase, newBase) => history.remapForPageMove(oldBase, newBase),
    syncHistory: () => syncHistory()
  });

  async function applyPageMutation(result: PageMutationResult): Promise<void> {
    applySnapshot(result.snapshot, { preserveMissingPage: true });
    await mutatePage(result);
  }

  async function renamePage(basePath: string, newTitle: string): Promise<string | null> {
    if (!snapshot.value) return 'No notebook is open';
    try {
      const result = await call<PageMutationResult>(
        'pages:rename',
        { basePath, newTitle },
        snapshot.value.workspaceId
      );
      await applyPageMutation(result);
      return null;
    } catch (error) {
      return presentError(error, 'Could not rename page');
    }
  }

  async function movePage(basePath: string, newParentBase: string | null): Promise<string | null> {
    if (!snapshot.value) return 'No notebook is open';
    try {
      const result = await call<PageMutationResult>(
        'pages:move',
        { basePath, newParentBase },
        snapshot.value.workspaceId
      );
      await applyPageMutation(result);
      return null;
    } catch (error) {
      return presentError(error, 'Could not move page');
    }
  }

  async function deletePage(
    basePath: string
  ): Promise<{ deleted: DeletedPageDto; trashId: string | null } | null> {
    if (!snapshot.value) return null;
    try {
      const result = await call<
        PageMutationResult & { deleted: DeletedPageDto; trashId: string | null }
      >('pages:delete', { basePath }, snapshot.value.workspaceId);
      applySnapshot(result.snapshot, { preserveMissingPage: true });
      if (
        activeBasePath.value &&
        (activeBasePath.value === basePath || activeBasePath.value.startsWith(`${basePath}/`))
      ) {
        activeBasePath.value = null;
        activeContentPath.value = null;
        activePage.value = null;
        openInEdit.value = false;
        savedTitle.value = '';
        savedBody.value = '';
        titleDraft.value = '';
        bodyDraft.value = '';
        baseline.value = null;
      }
      return { deleted: result.deleted, trashId: result.trashId };
    } catch (error) {
      app.showToast(presentError(error, 'Could not delete page'), {
        kind: 'error'
      });
      return null;
    }
  }

  async function restoreDeleted(deleted: DeletedPageDto, trashId: string | null): Promise<void> {
    if (!snapshot.value) return;
    try {
      const next = await call<NotebookSnapshotDto>(
        'pages:restore-deleted',
        { snapshot: deleted, trashId },
        snapshot.value.workspaceId
      );
      applySnapshot(next);
    } catch (error) {
      app.showToast(presentError(error, 'Could not restore page'), {
        kind: 'error'
      });
    }
  }

  const {
    openSearchView,
    closeSearchView,
    openTasksView,
    openProductivityView,
    closeProductivityView,
    closeTasksView,
    openResourcesView,
    closeResourcesView
  } = createViewActions({ contentView, searchReturnView });

  async function refreshActivePage(): Promise<void> {
    if (!activeContentPath.value) return;
    try {
      const result = await call<PageReadResult>(
        'pages:read',
        { contentPath: activeContentPath.value },
        snapshot.value?.workspaceId
      );
      activePage.value = result;
      loadEditorFromPage(result);
    } catch {
      // resource operations can continue even if the page cannot be reloaded
    }
  }

  function toggleBranch(basePath: string): void {
    if (contentView.value !== 'content') contentView.value = 'content';
    const next = new Set(expanded.value);
    if (next.has(basePath)) next.delete(basePath);
    else next.add(basePath);
    expanded.value = next;
  }

  function openTaskPage(noteRelativePath: string): Promise<boolean> {
    closeTasksView();
    closeProductivityView();
    closeSearchView();
    return openContentPath(noteRelativePath);
  }

  function applySnapshot(
    next: NotebookSnapshotDto,
    options: { preserveMissingPage?: boolean } = {}
  ): void {
    const workspaceChanged = snapshot.value?.workspaceId !== next.workspaceId;
    snapshot.value = next;
    if (workspaceChanged) {
      contentView.value = 'content';
      searchReturnView.value = 'content';
      activeBasePath.value = null;
      activeContentPath.value = null;
      activePage.value = null;
      openInEdit.value = false;
      expanded.value = new Set();
      canGoBack.value = false;
      canGoForward.value = false;
      return;
    }
    if (
      !options.preserveMissingPage &&
      activeBasePath.value &&
      findPageNode(next.pages, activeBasePath.value) === null
    ) {
      activeBasePath.value = null;
      activeContentPath.value = null;
      activePage.value = null;
      openInEdit.value = false;
      savedTitle.value = '';
      savedBody.value = '';
      titleDraft.value = '';
      bodyDraft.value = '';
      baseline.value = null;
      if (contentView.value === 'resources') contentView.value = 'content';
    }
  }

  function syncHistory(): void {
    canGoBack.value = history.canGoBack();
    canGoForward.value = history.canGoForward();
  }

  async function openPage(
    target: OpenPageTarget,
    edit = target.draft,
    options: { recordHistory?: boolean; draftTitle?: string; skipFlush?: boolean } = {}
  ): Promise<boolean> {
    if (!snapshot.value) return false;
    if (options.skipFlush !== true && !(await flushPending())) return false;
    const payload: { contentPath: string; draftTitle?: string } = {
      contentPath: target.contentPath
    };
    if (options.draftTitle) payload.draftTitle = options.draftTitle;
    const result = await call<PageReadResult>('pages:read', payload);
    activeBasePath.value = target.basePath;
    activeContentPath.value = target.contentPath;
    activePage.value = result;
    loadEditorFromPage(result);
    contentView.value = 'content';
    const editMode = edit || result.kind === 'draft';
    openInEdit.value = editMode;
    if (editMode && result.displayTitle !== '') focusTitleRequest.value += 1;
    expandAncestors(target.basePath);
    if (options.recordHistory !== false) {
      history.push(target.contentPath);
      syncHistory();
    }
    return true;
  }

  async function openContentPath(
    contentPath: string,
    draftTitle?: string,
    edit?: boolean,
    recordHistory = true
  ): Promise<boolean> {
    try {
      const rel = asRelPath(contentPath);
      const base = pageBaseFromContent(rel);
      if (!base) throw new Error('Invalid page path');
      const options: { recordHistory?: boolean; draftTitle?: string } = { recordHistory };
      if (draftTitle) options.draftTitle = draftTitle;
      return await openPage(
        { basePath: base, contentPath: rel, draft: edit === true },
        edit,
        options
      );
    } catch (error) {
      app.showToast(presentError(error, 'Could not open page'), {
        kind: 'error'
      });
      return false;
    }
  }

  async function goBack(): Promise<void> {
    if (!(await flushPending())) return;
    const path = history.back();
    syncHistory();
    if (path) await openContentPath(String(path), undefined, undefined, false);
  }

  async function goForward(): Promise<void> {
    if (!(await flushPending())) return;
    const path = history.forward();
    syncHistory();
    if (path) await openContentPath(String(path), undefined, undefined, false);
  }

  function assetUrl(relativePath: string): string {
    const workspaceId = snapshot.value?.workspaceId ?? '';
    const encoded = relativePath
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    return `cartapacio-asset://${workspaceId}/${encoded}`;
  }

  async function activateLink(
    destination: string,
    label: string,
    knownState?: LinkResolution
  ): Promise<void> {
    if (!snapshot.value) return;
    let state = knownState;
    if (!state && activeContentPath.value) {
      try {
        const map = await call<Record<string, LinkResolution>>('links:classify', {
          pagePath: activeContentPath.value,
          destinations: [destination]
        });
        state = map[destination];
      } catch {
        state = undefined;
      }
    }
    if (!state) {
      app.showToast('Link target not found', { kind: 'error' });
      return;
    }
    try {
      switch (state.action.kind) {
        case 'open-page':
          await openContentPath(String(state.action.relativePath));
          break;
        case 'open-pending-page':
        case 'open-missing-page':
          await openContentPath(String(state.action.contentPath), label || undefined, true);
          break;
        case 'open-asset':
          await call('opener:open-asset', { path: String(state.action.relativePath) });
          break;
        case 'open-external':
          await call('opener:open-external', { url: state.action.url }, null);
          break;
        case 'show-error': {
          const reason =
            state.presentation.kind === 'broken' ? state.presentation.reason : 'unsupported';
          app.showToast(brokenReasonMessage(reason), { kind: 'error' });
          break;
        }
      }
    } catch (error) {
      app.showToast(presentError(error, 'Could not open link'), {
        kind: 'error'
      });
    }
  }

  async function openBasePath(node: PageDto): Promise<void> {
    await openPage(
      { basePath: node.basePath, contentPath: node.contentPath, draft: node.pending },
      node.pending
    );
  }

  async function createUntitled(parentBase: string | null = null): Promise<string | null> {
    if (!snapshot.value) return null;
    if (!(await flushPending())) return null;
    try {
      const result = await call<{ contentPath: string; snapshot: NotebookSnapshotDto }>(
        'pages:create-untitled',
        { parentBase },
        snapshot.value.workspaceId
      );
      applySnapshot(result.snapshot);
      const findBase = (nodes: PageDto[]): string | null => {
        for (const node of nodes) {
          if (node.contentPath === result.contentPath) return node.basePath;
          const found = findBase(node.subpages);
          if (found) return found;
        }
        return null;
      };
      const base = findBase(result.snapshot.pages);
      if (base) {
        await openPage(
          {
            basePath: base as PageDto['basePath'],
            contentPath: result.contentPath as PageDto['contentPath'],
            draft: true
          },
          true
        );
      }
      return result.contentPath;
    } catch (error) {
      app.showToast(presentError(error, 'Could not create page'), {
        kind: 'error'
      });
      return null;
    }
  }

  async function applyOpenResult(
    result: NotebookOpenResult | NotebookStartupNoticeResult | null
  ): Promise<void> {
    if (!result) return;
    if (result.snapshot === null) {
      showNotebookNotices(result.notices, (message, options) => app.showToast(message, options));
      return;
    }
    applySnapshot(result.snapshot);
    if (result.opened) await openPage(result.opened);
    showNotebookNotices(result.notices, (message, options) => app.showToast(message, options));
  }

  async function loadRecent(): Promise<void> {
    try {
      const result = await call<{ entries: { root: string; name: string }[] }>(
        'notebook:list-recent',
        undefined,
        null
      );
      recent.value = result.entries;
    } catch {
      recent.value = [];
    }
  }

  async function initialize(): Promise<void> {
    loading.value = true;
    try {
      const result = await call<NotebookOpenResult | NotebookStartupNoticeResult | null>(
        'notebook:get-snapshot',
        undefined,
        null
      );
      await applyOpenResult(result);
      await loadRecent();
      await loadRecovery();
    } catch (error) {
      app.showToast(presentError(error, 'Could not restore notebook'), {
        kind: 'error'
      });
    } finally {
      loading.value = false;
    }
  }

  function requestNotebookDialog(mode: 'open' | 'new'): void {
    notebookChooserMode.value = mode;
  }

  function closeNotebookChooser(): void {
    notebookChooserMode.value = null;
  }

  async function chooseNotebookKind(kind: 'folder' | 'zip'): Promise<void> {
    const mode = notebookChooserMode.value;
    notebookChooserMode.value = null;
    if (!mode) return;
    await openNotebookDialog(mode, kind);
  }

  async function openNotebookDialog(
    mode: 'open' | 'new',
    kind: 'folder' | 'zip' = 'folder'
  ): Promise<void> {
    try {
      const result = await call<NotebookOpenResult | null>(
        mode === 'open' ? 'notebook:open-dialog' : 'notebook:open-new-dialog',
        kind === 'zip' ? { kind: 'zip' } : undefined,
        null
      );
      await applyOpenResult(result);
      await loadRecent();
      await loadRecovery();
    } catch (error) {
      app.showToast(presentError(error, 'Could not open notebook'), {
        kind: 'error'
      });
    }
  }

  async function openPath(path: string): Promise<void> {
    try {
      const result = await call<NotebookOpenResult>('notebook:open-path', { path }, null);
      await applyOpenResult(result);
      await loadRecent();
      await loadRecovery();
    } catch (error) {
      app.showToast(presentError(error, 'Could not open notebook'), {
        kind: 'error'
      });
    }
  }

  async function refresh(): Promise<void> {
    if (!snapshot.value) return;
    try {
      const next = await call<NotebookSnapshotDto>(
        'notebook:refresh',
        undefined,
        snapshot.value.workspaceId
      );
      applySnapshot(next);
    } catch (error) {
      app.showToast(presentError(error, 'Could not refresh notebook'), {
        kind: 'error'
      });
    }
  }

  function applyExternalSnapshot(next: NotebookSnapshotDto): void {
    if (snapshot.value?.workspaceId !== next.workspaceId) return;
    applySnapshot(next);
  }

  watch(
    () => snapshot.value?.config.activePlugins,
    (plugins) => {
      if (contentView.value === 'tasks' && !(plugins ?? []).includes('tasks-explorer')) {
        contentView.value = 'content';
      }
      if (contentView.value === 'productivity' && !(plugins ?? []).includes('productivity')) {
        contentView.value = 'content';
      }
    }
  );

  return {
    snapshot,
    activeBasePath,
    activeContentPath,
    activePage,
    openInEdit,
    contentView,
    expanded,
    recent,
    notebookChooserMode,
    loading,
    activeNode,
    activeTitle,
    hasNotebook,
    hasPages,
    activeWorkspaceId,
    canGoBack,
    canGoForward,
    savedTitle,
    savedBody,
    titleDraft,
    bodyDraft,
    baseline,
    saveError,
    conflict,
    conflictModalOpen,
    titleError,
    saving,
    recoverySnapshots,
    recoveryDialogOpen,
    focusTitleRequest,
    editorResetToken,
    dirty,
    titlePlaceholder,
    call,
    initialize,
    loadRecent,
    openNotebookDialog,
    requestNotebookDialog,
    closeNotebookChooser,
    chooseNotebookKind,
    openPath,
    openSearchView,
    closeSearchView,
    openTasksView,
    closeTasksView,
    openProductivityView,
    closeProductivityView,
    openResourcesView,
    closeResourcesView,
    refreshActivePage,
    openTaskPage,
    openPage,
    openBasePath,
    openContentPath,
    goBack,
    goForward,
    assetUrl,
    activateLink,
    createUntitled,
    applySnapshot,
    applyOpenResult,
    applyExternalSnapshot,
    refresh,
    renamePage,
    movePage,
    deletePage,
    restoreDeleted,
    applyPageMutation,
    savePage,
    flushPending,
    toggleEditMode,
    commitTitle,
    revertTitle,
    reloadFromDisk,
    resolveConflictOverwrite,
    cancelConflict,
    openConflictDialog,
    loadRecovery,
    restoreRecovery,
    discardRecovery,
    captureRecoverySnapshot,
    toggleBranch,
    isExpanded,
    expandAncestors,
    collapseAll
  };
});
