<script setup lang="ts">
import type { PendingTaskDto } from '@core/model/app';
import { useTasksStore } from '../stores/tasks';

const tasks = useTasksStore();

function taskKey(task: PendingTaskDto): string {
  return `${task.noteRelativePath}|${task.markerStart}|${task.markerEnd}`;
}

function onCheckboxChange(task: PendingTaskDto, event: Event): void {
  const input = event.target as HTMLInputElement;
  if (!input.checked) return;
  void tasks.complete(task).finally(() => {
    input.checked = false;
  });
}

function onRowClick(task: PendingTaskDto, event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  if (target?.closest('input[type="checkbox"]') || target?.closest('button')) return;
  void tasks.openTask(task);
}
</script>

<template>
  <section
    v-if="tasks.loading && tasks.tasks.length === 0"
    class="cp-placeholder cp-status-page"
    aria-label="Tasks"
  >
    <span class="cp-status-symbolic" aria-hidden="true">☑</span>
    <h2>Loading Tasks</h2>
    <p class="cp-row-description" role="status">Collecting pending tasks…</p>
  </section>
  <section
    v-else-if="tasks.tasks.length === 0"
    class="cp-placeholder cp-status-page"
    aria-label="Tasks"
  >
    <span class="cp-status-symbolic" aria-hidden="true">☑</span>
    <h2>No Pending Tasks</h2>
    <p class="cp-row-description">
      There are no unchecked task list items in the visible pages of this notebook.
    </p>
  </section>
  <ul v-else class="cp-tasks-list" role="list" aria-label="Pending tasks">
    <li
      v-for="task in tasks.tasks"
      :key="taskKey(task)"
      class="cp-task-row"
      @click="onRowClick(task, $event)"
    >
      <input
        type="checkbox"
        class="cp-task-checkbox"
        :checked="false"
        :disabled="tasks.completing.has(taskKey(task))"
        :aria-label="`Complete task: ${task.text}`"
        @click.stop
        @change="onCheckboxChange(task, $event)"
      />
      <button
        type="button"
        class="cp-task-open"
        :aria-label="`Open source note: ${task.text} — ${task.noteTitle}`"
        @click.stop="tasks.openTask(task)"
      >
        <span class="cp-task-text">{{ task.text }}</span>
        <span class="cp-task-source">{{ task.noteTitle }}</span>
      </button>
    </li>
  </ul>
</template>
