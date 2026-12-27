/** Renderer tasks store: pending task collection, completion, and refresh. */

import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import type { PendingTaskDto, PendingTasksDto } from '@core/model/app';
import { useAppStore } from './app';
import { useNotebookStore } from './notebook';

function taskKey(task: PendingTaskDto): string {
  return `${task.noteRelativePath}|${task.markerStart}|${task.markerEnd}`;
}

export const useTasksStore = defineStore('tasks', () => {
  const app = useAppStore();
  const notebook = useNotebookStore();
  const tasks = ref<PendingTaskDto[]>([]);
  const skippedNotes = ref<string[]>([]);
  const loading = ref(false);
  const completing = ref<Set<string>>(new Set());

  let loadSequence = 0;

  const available = computed(() =>
    (notebook.snapshot?.config.activePlugins ?? []).includes('tasks-explorer')
  );

  async function load(): Promise<void> {
    if (!notebook.snapshot) {
      tasks.value = [];
      skippedNotes.value = [];
      return;
    }
    loadSequence += 1;
    const token = loadSequence;
    loading.value = true;
    const workspaceId = notebook.snapshot.workspaceId;
    try {
      const result = await notebook.call<PendingTasksDto>('tasks:collect', undefined, workspaceId);
      if (token !== loadSequence) return;
      tasks.value = result.tasks;
      skippedNotes.value = result.skippedNotes;
    } catch (error) {
      if (token !== loadSequence) return;
      tasks.value = [];
      app.showToast(error instanceof Error ? error.message : 'Could not collect tasks', {
        kind: 'error'
      });
    } finally {
      if (token === loadSequence) loading.value = false;
    }
  }

  async function open(): Promise<void> {
    if (!notebook.hasNotebook || !available.value) return;
    notebook.openTasksView();
    await load();
  }

  function close(): void {
    if (notebook.contentView === 'tasks') notebook.closeTasksView();
    loadSequence += 1;
    loading.value = false;
  }

  async function toggle(): Promise<void> {
    if (notebook.contentView === 'tasks') close();
    else await open();
  }

  async function complete(task: PendingTaskDto): Promise<void> {
    if (!notebook.snapshot) return;
    const key = taskKey(task);
    if (completing.value.has(key)) return;
    completing.value = new Set(completing.value).add(key);
    try {
      await notebook.call(
        'tasks:complete',
        {
          notePath: task.noteRelativePath,
          markerStart: task.markerStart,
          markerEnd: task.markerEnd
        },
        notebook.snapshot.workspaceId
      );
      tasks.value = tasks.value.filter((candidate) => taskKey(candidate) !== key);
    } catch (error) {
      app.showToast(error instanceof Error ? error.message : 'Could not complete task', {
        kind: 'error'
      });
    } finally {
      const next = new Set(completing.value);
      next.delete(key);
      completing.value = next;
    }
  }

  async function openTask(task: PendingTaskDto): Promise<void> {
    await notebook.openTaskPage(String(task.noteRelativePath));
  }

  watch(
    () => notebook.contentView,
    (view) => {
      if (view !== 'tasks') {
        loadSequence += 1;
        loading.value = false;
      }
    }
  );
  watch(
    () => notebook.snapshot?.generation,
    (current, previous) => {
      if (current === previous || current === undefined) return;
      if (notebook.contentView === 'tasks' && available.value) void load();
    }
  );
  watch(
    () => notebook.snapshot?.workspaceId,
    (workspaceId, previous) => {
      if (workspaceId === previous) return;
      loadSequence += 1;
      tasks.value = [];
      skippedNotes.value = [];
      loading.value = false;
    }
  );
  watch(available, (enabled) => {
    if (!enabled) {
      if (notebook.contentView === 'tasks') close();
      loadSequence += 1;
      loading.value = false;
    }
  });

  return {
    tasks,
    skippedNotes,
    loading,
    completing,
    available,
    load,
    open,
    close,
    toggle,
    complete,
    openTask
  };
});
