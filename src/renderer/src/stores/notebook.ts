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
import { pageDisplayTitle } from '@core/notebook/index';
import type { IpcChannel } from '@core/model/ipc';
import { useAppStore } from './app';
import { t } from '../i18n';
import { presentError } from '../errors';
import { NavigationHistory, brokenReasonMessage, type LinkResolution } from '@core/links/index';
import { asRelPath, pageBaseFromContent, pageContentPath, remapPath } from '@core/model/index';

function bridge() {
  const api = window.cartapacio;
  if (!api) throw new Error('Cartapacio host bridge is unavailable');
  return api;
}

function findPageNode(nodes: readonly PageDto[], basePath: string | null): PageDto | null {
  if (!basePath) return null;
  for (const node of nodes) {
    if (node.basePath === basePath) return node;
    const found = findPageNode(node.subpages, basePath);
    if (found) return found;
  }
  return null;
}

function ancestorsOf(
  nodes: readonly PageDto[],
  basePath: string,
  trail: string[] = []
): string[] | null {
  for (const node of nodes) {
    if (node.basePath === basePath) return trail;
    const found = ancestorsOf(node.subpages, basePath, [...trail, node.basePath]);
    if (found) return found;
  }
  return null;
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
      activePage.value?.displayTitle ??
      pageDisplayTitle('', (activeBasePath.value ?? 'page') as never)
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
    return bridge().request<T>(channel, payload, id);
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
      savedTitle.value = newTitle;
      titleDraft.value = newTitle;
      const displayTitle = pageDisplayTitle(newTitle, activeBasePath.value as never);
      activePage.value = { ...activePage.value, title: newTitle, displayTitle };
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

  async function discardRecoveryFor(relativePath: string): Promise<void> {
    if (!snapshot.value) return;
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
    try {
      await call(
        'recovery:capture',
        {
          notebookRoot: snapshot.value.rootDisplayPath,
          relativePath: activeContentPath.value,
          draft: activePage.value?.kind === 'draft',
          title: titleDraft.value,
          body: bodyDraft.value,
          capturedAt: new Date().toISOString()
        },
        null
      );
    } catch {
      // best effort
    }
  }

  async function loadRecovery(): Promise<void> {
    try {
      const result = await call<{ snapshots: RecoverySnapshotDto[] }>(
        'recovery:list',
        undefined,
        null
      );
      recoverySnapshots.value = result.snapshots;
    } catch {
      recoverySnapshots.value = [];
    }
  }

  async function restoreRecovery(snap: RecoverySnapshotDto): Promise<void> {
    recoveryDialogOpen.value = false;
    const opened = await openContentPath(snap.relativePath, undefined, true);
    if (!opened) return;
    titleDraft.value = snap.title;
    bodyDraft.value = snap.body;
  }

  async function discardRecovery(snap: RecoverySnapshotDto): Promise<void> {
    try {
      await call(
        'recovery:discard',
        { notebookRoot: snap.notebookRoot, relativePath: snap.relativePath },
        null
      );
    } finally {
      await loadRecovery();
    }
  }

  let recoveryTimer: ReturnType<typeof setTimeout> | null = null;
  watch([titleDraft, bodyDraft, openInEdit, activeContentPath], () => {
    if (recoveryTimer) clearTimeout(recoveryTimer);
    recoveryTimer = setTimeout(() => {
      void captureRecoverySnapshot();
    }, 350);
  });

  async function applyPageMutation(result: PageMutationResult): Promise<void> {
    applySnapshot(result.snapshot, { preserveMissingPage: true });
    if (!result.change) return;
    const { oldBase, newBase } = result.change;
    history.remapForPageMove(oldBase, newBase);
    if (activeBasePath.value) {
      try {
        const mapped = remapPath(asRelPath(activeBasePath.value), oldBase, newBase);
        if (mapped) {
          activeBasePath.value = mapped;
          activeContentPath.value = pageContentPath(mapped);
          expandAncestors(mapped);
          if (activePage.value && activeContentPath.value) {
            try {
              const fresh = await call<PageReadResult>(
                'pages:read',
                { contentPath: activeContentPath.value },
                snapshot.value?.workspaceId
              );
              activePage.value = fresh;
              loadEditorFromPage(fresh);
            } catch {
              activePage.value = {
                ...activePage.value,
                basePath: mapped,
                contentPath: pageContentPath(mapped)
              };
            }
          }
        }
      } catch {
        // non-remappable active path
      }
    }
    syncHistory();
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

  function openSearchView(): void {
    if (contentView.value !== 'search') {
      searchReturnView.value =
        contentView.value === 'tasks' ||
        contentView.value === 'resources' ||
        contentView.value === 'productivity'
          ? contentView.value
          : 'content';
      contentView.value = 'search';
    }
  }

  function closeSearchView(): void {
    if (contentView.value === 'search') contentView.value = searchReturnView.value;
  }

  function openTasksView(): void {
    if (contentView.value === 'search') searchReturnView.value = 'content';
    contentView.value = 'tasks';
  }

  function openProductivityView(): void {
    if (contentView.value === 'search') searchReturnView.value = 'productivity';
    contentView.value = 'productivity';
  }

  function closeProductivityView(): void {
    if (contentView.value === 'productivity') contentView.value = 'content';
  }

  function closeTasksView(): void {
    if (contentView.value === 'tasks') contentView.value = 'content';
  }

  function openResourcesView(): void {
    if (contentView.value === 'search' || contentView.value === 'tasks') return;
    contentView.value = 'resources';
  }

  function closeResourcesView(): void {
    if (contentView.value === 'resources') contentView.value = 'content';
  }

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
    const showNotices = (notices: string[]): void => {
      for (const notice of notices) {
        if (notice === 'configured-page-unavailable')
          app.showToast('Configured initial page was unavailable', { kind: 'error' });
        else if (notice === 'template-unavailable')
          app.showToast('Page template was unavailable', { kind: 'error' });
        else if (notice === 'create-failed')
          app.showToast('Could not create the initial page', { kind: 'error' });
        else if (notice === 'configuration-warning')
          app.showToast('Some notebook settings were ignored', { kind: 'error' });
        else if (notice === 'default-config-failed')
          app.showToast(
            t('Could not create the default notebook configuration; opening with defaults'),
            { kind: 'error' }
          );
        else if (notice === 'trash-migration-failed')
          app.showToast(t('Could not migrate some stored Trash entries'), { kind: 'error' });
        else if (notice === 'last-notebook-unavailable')
          app.showToast(t('Last notebook is unavailable; choose a notebook to continue'), {
            kind: 'error'
          });
      }
    };
    if (result.snapshot === null) {
      showNotices(result.notices);
      return;
    }
    applySnapshot(result.snapshot);
    if (result.opened) await openPage(result.opened);
    showNotices(result.notices);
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

  async function openNotebookDialog(mode: 'open' | 'new'): Promise<void> {
    try {
      const result = await call<NotebookOpenResult | null>(
        mode === 'open' ? 'notebook:open-dialog' : 'notebook:open-new-dialog',
        undefined,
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
