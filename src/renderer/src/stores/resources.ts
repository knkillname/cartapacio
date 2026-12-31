/** Renderer Resource Explorer store: listing, presentation, add/rename/delete/undo. */

import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import type {
  ResourceDeleteResultDto,
  ResourceEntryDto,
  ResourceMutationResultDto
} from '@core/model/app';
import { t } from '../i18n';
import { presentError } from '../errors';
import { useAppStore } from './app';
import { useNotebookStore } from './notebook';

export type ResourcePresentation = 'grid' | 'list';

function errorMessage(error: unknown, fallback: string): string {
  return presentError(error, fallback, { resource: true });
}

function errorCode(error: unknown): string | undefined {
  return error && typeof error === 'object' && 'code' in error
    ? String((error as { code?: unknown }).code)
    : undefined;
}

export const useResourcesStore = defineStore('resources', () => {
  const app = useAppStore();
  const notebook = useNotebookStore();
  const resources = ref<ResourceEntryDto[]>([]);
  const loading = ref(false);
  const presentation = ref<ResourcePresentation>('grid');
  const selectedFilePath = ref<string | null>(null);
  const isZipNotebook = computed(() => {
    const root = notebook.snapshot?.rootDisplayPath ?? '';
    return root.toLowerCase().endsWith('.zip');
  });
  const resourcesDirectoryDisabled = computed(() => isZipNotebook.value);
  const resourcesDirectoryDisabledReason = computed(() =>
    isZipNotebook.value ? t('Resources directory is unavailable in ZIP notebooks') : ''
  );
  let loadSequence = 0;

  async function load(): Promise<void> {
    if (!notebook.snapshot || !notebook.activeBasePath) {
      resources.value = [];
      return;
    }
    loadSequence += 1;
    const token = loadSequence;
    loading.value = true;
    const workspaceId = notebook.snapshot.workspaceId;
    const basePath = notebook.activeBasePath;
    try {
      const result = await notebook.call<ResourceEntryDto[]>(
        'resources:list',
        { basePath },
        workspaceId
      );
      if (token !== loadSequence) return;
      resources.value = result;
      if (
        selectedFilePath.value !== null &&
        !result.some((entry) => String(entry.filePath) === selectedFilePath.value)
      ) {
        selectedFilePath.value = null;
      }
    } catch (error) {
      if (token !== loadSequence) return;
      resources.value = [];
      selectedFilePath.value = null;
      app.showToast(errorMessage(error, t('Could not list resources')), { kind: 'error' });
    } finally {
      if (token === loadSequence) loading.value = false;
    }
  }

  async function open(): Promise<void> {
    if (!notebook.hasNotebook || !notebook.activeBasePath || !notebook.activePage) return;
    notebook.openResourcesView();
    if (notebook.contentView !== 'resources') return;
    await load();
  }

  function close(): void {
    if (notebook.contentView === 'resources') notebook.closeResourcesView();
    loadSequence += 1;
    loading.value = false;
    selectedFilePath.value = null;
  }

  function selectResource(resource: ResourceEntryDto): void {
    selectedFilePath.value = String(resource.filePath);
  }

  async function toggle(): Promise<void> {
    if (notebook.contentView === 'resources') close();
    else await open();
  }

  function setPresentation(next: ResourcePresentation): void {
    presentation.value = next;
  }

  async function add(): Promise<void> {
    if (!notebook.snapshot || !notebook.activeBasePath) return;
    try {
      const result = await notebook.call<ResourceMutationResultDto & { cancelled?: boolean }>(
        'resources:add',
        {
          basePath: notebook.activeBasePath,
          title: notebook.activePage?.displayTitle ?? ''
        },
        notebook.snapshot.workspaceId
      );
      notebook.applySnapshot(result.snapshot);
      resources.value = result.resources;
      if (!result.cancelled && notebook.activePage?.kind === 'draft') {
        await notebook.refreshActivePage();
      }
    } catch (error) {
      app.showToast(errorMessage(error, t('Couldn’t add resources')), { kind: 'error' });
    }
  }

  async function rename(relativePath: string, newName: string): Promise<string | null> {
    if (!notebook.snapshot || !notebook.activeBasePath) return 'No page is open';
    try {
      const result = await notebook.call<ResourceMutationResultDto>(
        'resources:rename',
        {
          basePath: notebook.activeBasePath,
          relativePath,
          newName
        },
        notebook.snapshot.workspaceId
      );
      notebook.applySnapshot(result.snapshot);
      resources.value = result.resources;
      await notebook.refreshActivePage();
      return null;
    } catch (error) {
      const message = errorMessage(error, t('Could not rename resource'));
      const code = errorCode(error);
      if (code !== 'already-exists' && code !== 'invalid-path') {
        app.showToast(message, { kind: 'error' });
      }
      return message;
    }
  }

  async function undoDelete(result: ResourceDeleteResultDto): Promise<void> {
    if (!notebook.snapshot) return;
    try {
      if (result.id !== null) {
        const snapshot = await notebook.call<NonNullable<typeof notebook.snapshot>>(
          'trash:restore',
          { id: result.id },
          notebook.snapshot.workspaceId
        );
        notebook.applySnapshot(snapshot);
      } else {
        const snapshot = await notebook.call<NonNullable<typeof notebook.snapshot>>(
          'resources:restore-deleted',
          { snapshot: result.deleted, trashId: null },
          notebook.snapshot.workspaceId
        );
        notebook.applySnapshot(snapshot);
      }
      if (notebook.contentView === 'resources') await load();
    } catch (error) {
      app.showToast(errorMessage(error, t('Could not restore resource')), { kind: 'error' });
    }
  }

  async function remove(relativePath: string): Promise<void> {
    if (!notebook.snapshot || !notebook.activeBasePath) return;
    try {
      const result = await notebook.call<ResourceDeleteResultDto>(
        'resources:delete',
        {
          basePath: notebook.activeBasePath,
          relativePath
        },
        notebook.snapshot.workspaceId
      );
      notebook.applySnapshot(result.snapshot);
      resources.value = result.resources;
      app.showToast(t('Resource deleted'), {
        kind: 'info',
        actionLabel: t('Undo'),
        onAction: () => {
          void undoDelete(result);
        }
      });
    } catch (error) {
      app.showToast(errorMessage(error, t('Could not delete resource')), { kind: 'error' });
    }
  }

  async function openResource(resource: ResourceEntryDto): Promise<void> {
    if (!notebook.snapshot) return;
    selectResource(resource);
    try {
      await notebook.call(
        'opener:open-asset',
        { path: resource.filePath },
        notebook.snapshot.workspaceId
      );
    } catch (error) {
      app.showToast(errorMessage(error, t('Couldn’t open resource')), { kind: 'error' });
    }
  }

  async function openResourcesFolder(): Promise<void> {
    if (!notebook.snapshot || !notebook.activeBasePath || resourcesDirectoryDisabled.value) return;
    try {
      await notebook.call(
        'opener:open-resources-directory',
        { basePath: notebook.activeBasePath },
        notebook.snapshot.workspaceId
      );
    } catch (error) {
      app.showToast(errorMessage(error, t('Couldn’t open resources directory')), { kind: 'error' });
    }
  }

  watch(
    () => notebook.contentView,
    (view) => {
      if (view !== 'resources') {
        loadSequence += 1;
        loading.value = false;
        selectedFilePath.value = null;
      }
    }
  );
  watch(
    () => [notebook.activeBasePath, notebook.snapshot?.generation],
    () => {
      if (notebook.contentView === 'resources') void load();
    }
  );
  watch(
    () => notebook.snapshot?.workspaceId,
    (workspaceId, previous) => {
      if (workspaceId === previous) return;
      loadSequence += 1;
      resources.value = [];
      loading.value = false;
      selectedFilePath.value = null;
    }
  );

  return {
    resources,
    loading,
    presentation,
    selectedFilePath,
    resourcesDirectoryDisabled,
    resourcesDirectoryDisabledReason,
    load,
    open,
    close,
    toggle,
    setPresentation,
    selectResource,
    add,
    rename,
    remove,
    undoDelete,
    openResource,
    openResourcesFolder
  };
});
