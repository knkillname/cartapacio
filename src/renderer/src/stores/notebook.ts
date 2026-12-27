/** Notebook workspace store: snapshot, active page, sidebar expansion, open flows. */

import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type {
  NotebookOpenResult,
  NotebookSnapshotDto,
  OpenPageTarget,
  PageDto,
  PageReadResult
} from '@core/model/app';
import type { WorkspaceId } from '@core/model/types';
import type { IpcChannel } from '@core/model/ipc';
import { useAppStore } from './app';
import { NavigationHistory, brokenReasonMessage, type LinkResolution } from '@core/links/index';
import { asRelPath, pageBaseFromContent } from '@core/model/index';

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
  const expanded = ref<Set<string>>(new Set());
  const recent = ref<{ root: string; name: string }[]>([]);
  const loading = ref(false);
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

  function toggleBranch(basePath: string): void {
    const next = new Set(expanded.value);
    if (next.has(basePath)) next.delete(basePath);
    else next.add(basePath);
    expanded.value = next;
  }

  function collapseAll(): void {
    expanded.value = new Set();
  }

  function applySnapshot(next: NotebookSnapshotDto): void {
    const workspaceChanged = snapshot.value?.workspaceId !== next.workspaceId;
    snapshot.value = next;
    if (workspaceChanged) {
      activeBasePath.value = null;
      activeContentPath.value = null;
      activePage.value = null;
      openInEdit.value = false;
      expanded.value = new Set();
      canGoBack.value = false;
      canGoForward.value = false;
    }
  }

  function syncHistory(): void {
    canGoBack.value = history.canGoBack();
    canGoForward.value = history.canGoForward();
  }

  async function openPage(
    target: OpenPageTarget,
    edit = target.draft,
    options: { recordHistory?: boolean; draftTitle?: string } = {}
  ): Promise<boolean> {
    if (!snapshot.value) return false;
    const payload: { contentPath: string; draftTitle?: string } = {
      contentPath: target.contentPath
    };
    if (options.draftTitle) payload.draftTitle = options.draftTitle;
    const result = await call<PageReadResult>('pages:read', payload);
    activeBasePath.value = target.basePath;
    activeContentPath.value = target.contentPath;
    activePage.value = result;
    openInEdit.value = edit || result.kind === 'draft';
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
      app.showToast(error instanceof Error ? error.message : 'Could not open page', {
        kind: 'error'
      });
      return false;
    }
  }

  async function goBack(): Promise<void> {
    const path = history.back();
    syncHistory();
    if (path) await openContentPath(String(path), undefined, undefined, false);
  }

  async function goForward(): Promise<void> {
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
      app.showToast(error instanceof Error ? error.message : 'Could not open link', {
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
      app.showToast(error instanceof Error ? error.message : 'Could not create page', {
        kind: 'error'
      });
      return null;
    }
  }

  async function applyOpenResult(result: NotebookOpenResult | null): Promise<void> {
    if (!result) return;
    applySnapshot(result.snapshot);
    if (result.opened) await openPage(result.opened);
    for (const notice of result.notices) {
      if (notice === 'configured-page-unavailable')
        app.showToast('Configured initial page was unavailable', { kind: 'error' });
      else if (notice === 'template-unavailable')
        app.showToast('Page template was unavailable', { kind: 'error' });
      else if (notice === 'create-failed')
        app.showToast('Could not create the initial page', { kind: 'error' });
      else if (notice === 'configuration-warning')
        app.showToast('Some notebook settings were ignored', { kind: 'error' });
    }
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
      const result = await call<NotebookOpenResult | null>(
        'notebook:get-snapshot',
        undefined,
        null
      );
      await applyOpenResult(result);
      await loadRecent();
    } catch (error) {
      app.showToast(error instanceof Error ? error.message : 'Could not restore notebook', {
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
    } catch (error) {
      app.showToast(error instanceof Error ? error.message : 'Could not open notebook', {
        kind: 'error'
      });
    }
  }

  async function openPath(path: string): Promise<void> {
    try {
      const result = await call<NotebookOpenResult>('notebook:open-path', { path }, null);
      await applyOpenResult(result);
      await loadRecent();
    } catch (error) {
      app.showToast(error instanceof Error ? error.message : 'Could not open notebook', {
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
      app.showToast(error instanceof Error ? error.message : 'Could not refresh notebook', {
        kind: 'error'
      });
    }
  }

  function applyExternalSnapshot(next: NotebookSnapshotDto): void {
    if (snapshot.value?.workspaceId !== next.workspaceId) return;
    applySnapshot(next);
  }

  return {
    snapshot,
    activeBasePath,
    activeContentPath,
    activePage,
    openInEdit,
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
    call,
    initialize,
    loadRecent,
    openNotebookDialog,
    openPath,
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
    toggleBranch,
    isExpanded,
    expandAncestors,
    collapseAll
  };
});
