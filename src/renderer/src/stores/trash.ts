/** Renderer Trash store: retained entries, restore collisions, permanent delete, and empty. */

import { presentError } from '../errors';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { NotebookSnapshotDto, TrashEntryDto } from '@core/model/app';
import { t } from '../i18n';
import { useAppStore } from './app';
import { useNotebookStore } from './notebook';

function errorMessage(error: unknown, fallback: string): string {
  return presentError(error, fallback);
}

function sortNewestFirst(entries: readonly TrashEntryDto[]): TrashEntryDto[] {
  return [...entries].sort((left, right) => {
    const time = Date.parse(right.deletedAt) - Date.parse(left.deletedAt);
    if (time !== 0) return time;
    return right.id.localeCompare(left.id);
  });
}

export const useTrashStore = defineStore('trash', () => {
  const app = useAppStore();
  const notebook = useNotebookStore();
  const entries = ref<TrashEntryDto[]>([]);
  const loading = ref(false);
  const dialogOpen = ref(false);
  const error = ref<string | null>(null);
  let loadSequence = 0;

  function trashPluginActive(): boolean {
    return (
      notebook.snapshot !== null && (notebook.snapshot.config.activePlugins ?? []).includes('trash')
    );
  }

  async function load(): Promise<void> {
    loadSequence += 1;
    const token = loadSequence;
    if (!notebook.snapshot || !trashPluginActive()) {
      entries.value = [];
      loading.value = false;
      error.value = null;
      return;
    }
    loading.value = true;
    try {
      const result = await notebook.call<{ entries: TrashEntryDto[] }>(
        'trash:list',
        undefined,
        notebook.snapshot.workspaceId
      );
      if (token !== loadSequence) return;
      entries.value = sortNewestFirst(result.entries);
    } catch (err) {
      if (token !== loadSequence) return;
      entries.value = [];
      const message = errorMessage(err, t('Couldn’t load Trash'));
      error.value = message;
      app.showToast(message, { kind: 'error' });
    } finally {
      if (token === loadSequence) loading.value = false;
    }
  }

  async function open(): Promise<void> {
    if (!notebook.snapshot || !trashPluginActive()) return;
    dialogOpen.value = true;
    error.value = null;
    await load();
  }

  function close(): void {
    dialogOpen.value = false;
    error.value = null;
  }

  async function restore(entry: TrashEntryDto): Promise<void> {
    error.value = null;
    if (!notebook.snapshot) {
      const message = t('Couldn’t restore page');
      error.value = message;
      app.showToast(message, { kind: 'error' });
      return;
    }
    try {
      const snapshot = await notebook.call<NotebookSnapshotDto>(
        'trash:restore',
        { id: entry.id },
        notebook.snapshot.workspaceId
      );
      notebook.applySnapshot(snapshot);
      await load();
    } catch (err) {
      const message = errorMessage(err, t('Couldn’t restore page'));
      error.value = message;
      app.showToast(message, { kind: 'error' });
    }
  }

  async function removeEntry(entry: TrashEntryDto): Promise<void> {
    error.value = null;
    if (!notebook.snapshot) return;
    try {
      await notebook.call('trash:delete', { id: entry.id }, notebook.snapshot.workspaceId);
      await load();
    } catch (err) {
      const message = errorMessage(err, 'Could not delete Trash entry');
      error.value = message;
      app.showToast(message, { kind: 'error' });
    }
  }

  async function emptyTrash(): Promise<void> {
    error.value = null;
    if (!notebook.snapshot) return;
    try {
      await notebook.call('trash:empty', undefined, notebook.snapshot.workspaceId);
      await load();
    } catch (err) {
      const message = errorMessage(err, 'Could not empty Trash');
      error.value = message;
      app.showToast(message, { kind: 'error' });
    }
  }

  return {
    entries,
    loading,
    dialogOpen,
    error,
    load,
    open,
    close,
    restore,
    removeEntry,
    emptyTrash
  };
});
