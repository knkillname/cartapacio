/** Pure notebook tree lookups and draft-title target resolution for the notebook store. */

import type { Ref } from 'vue';
import type { PageDto, PageMutationResult, PageReadResult } from '@core/model/app';
import type { IpcChannel } from '@core/model/ipc';
import type { WorkspaceId } from '@core/model/types';
import {
  asRelPath,
  joinRelPath,
  pageContentPath,
  parentPath,
  remapPath,
  type RelPath
} from '@core/model/index';
import { slugifyTitle } from '@core/notebook/index';

/** Find one page node recursively by its base path. */
export function findPageNode(nodes: readonly PageDto[], basePath: string | null): PageDto | null {
  if (!basePath) return null;
  for (const node of nodes) {
    if (node.basePath === basePath) return node;
    const found = findPageNode(node.subpages, basePath);
    if (found) return found;
  }
  return null;
}

/** Return ancestor base paths for a page node, or null when absent. */
export function ancestorsOf(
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

/** Flatten every page base path in the tree for collision checks. */
export function collectPageBases(nodes: readonly PageDto[], output: string[] = []): string[] {
  for (const node of nodes) {
    output.push(node.basePath);
    collectPageBases(node.subpages, output);
  }
  return output;
}

function nextUnnamedBaseFor(parentBase: RelPath | null, occupied: readonly string[]): RelPath {
  for (let number = 1; number < 1_000_000; number += 1) {
    const candidate = joinRelPath(parentBase, asRelPath(`unnamed-page-${number}`));
    if (!occupied.includes(candidate)) return candidate;
  }
  return asRelPath('unnamed-page-1');
}

/** Resolve the escaped filename base for a missing-link draft title commit. */
export function resolveDraftTitleBase(
  pages: readonly PageDto[],
  currentBasePath: string,
  newTitle: string
): { basePath: RelPath } | { error: string } {
  const parent = parentPath(asRelPath(currentBasePath));
  const occupied = collectPageBases(pages);
  const nextBase =
    newTitle.trim() === ''
      ? nextUnnamedBaseFor(parent, occupied)
      : joinRelPath(parent, asRelPath(slugifyTitle(newTitle)));
  if (occupied.includes(nextBase)) return { error: 'A page with that name already exists' };
  return { basePath: nextBase };
}

/** Create the page mutation applier that remaps active paths and refreshes the open page. */
export function createPageMutationApplier(deps: {
  call: <T>(channel: IpcChannel, payload?: unknown, workspaceId?: WorkspaceId | null) => Promise<T>;
  snapshot: Ref<{ workspaceId: WorkspaceId } | null>;
  activeBasePath: Ref<string | null>;
  activeContentPath: Ref<string | null>;
  activePage: Ref<PageReadResult | null>;
  expandAncestors: (basePath: string) => void;
  loadEditorFromPage: (result: PageReadResult) => void;
  remapHistory: (oldBase: RelPath, newBase: RelPath) => void;
  syncHistory: () => void;
}) {
  return async function applyPageMutation(result: PageMutationResult): Promise<void> {
    if (!result.change) return;
    const { oldBase, newBase } = result.change;
    deps.remapHistory(oldBase, newBase);
    if (!deps.activeBasePath.value) {
      deps.syncHistory();
      return;
    }
    try {
      const mapped = remapPath(asRelPath(deps.activeBasePath.value), oldBase, newBase);
      if (mapped) {
        deps.activeBasePath.value = mapped;
        deps.activeContentPath.value = pageContentPath(mapped);
        deps.expandAncestors(mapped);
        if (deps.activePage.value && deps.activeContentPath.value) {
          try {
            const fresh = await deps.call<PageReadResult>(
              'pages:read',
              { contentPath: deps.activeContentPath.value },
              deps.snapshot.value?.workspaceId
            );
            deps.activePage.value = fresh;
            deps.loadEditorFromPage(fresh);
          } catch {
            deps.activePage.value = {
              ...deps.activePage.value,
              basePath: mapped,
              contentPath: pageContentPath(mapped)
            };
          }
        }
      }
    } catch {
      // non-remappable active path
    }
    deps.syncHistory();
  };
}

/** Create content-view switching actions bound to the notebook store refs. */
export function createViewActions(deps: {
  contentView: Ref<'content' | 'search' | 'tasks' | 'resources' | 'productivity'>;
  searchReturnView: Ref<'content' | 'tasks' | 'resources' | 'productivity'>;
}) {
  const openSearchView = (): void => {
    if (deps.contentView.value !== 'search') {
      deps.searchReturnView.value =
        deps.contentView.value === 'tasks' ||
        deps.contentView.value === 'resources' ||
        deps.contentView.value === 'productivity'
          ? deps.contentView.value
          : 'content';
      deps.contentView.value = 'search';
    }
  };
  const closeSearchView = (): void => {
    if (deps.contentView.value === 'search') deps.contentView.value = deps.searchReturnView.value;
  };
  const openTasksView = (): void => {
    if (deps.contentView.value === 'search') deps.searchReturnView.value = 'content';
    deps.contentView.value = 'tasks';
  };
  const openProductivityView = (): void => {
    if (deps.contentView.value === 'search') deps.searchReturnView.value = 'productivity';
    deps.contentView.value = 'productivity';
  };
  const closeProductivityView = (): void => {
    if (deps.contentView.value === 'productivity') deps.contentView.value = 'content';
  };
  const closeTasksView = (): void => {
    if (deps.contentView.value === 'tasks') deps.contentView.value = 'content';
  };
  const openResourcesView = (): void => {
    if (deps.contentView.value === 'search' || deps.contentView.value === 'tasks') return;
    deps.contentView.value = 'resources';
  };
  const closeResourcesView = (): void => {
    if (deps.contentView.value === 'resources') deps.contentView.value = 'content';
  };
  return {
    openSearchView,
    closeSearchView,
    openTasksView,
    openProductivityView,
    closeProductivityView,
    closeTasksView,
    openResourcesView,
    closeResourcesView
  };
}
