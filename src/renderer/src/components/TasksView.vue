<script setup lang="ts">
import type { PendingTaskDto } from '@core/model/app';
import { useTasksStore } from '../stores/tasks';
import { t, tf } from '../i18n';
import Icon from './Icon.vue';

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
    :aria-label="t('Tasks')"
  >
    <span class="cp-status-symbolic" aria-hidden="true"><Icon name="tasks" :size="48" /></span>
    <h2>{{ t('Loading Tasks') }}</h2>
    <p class="cp-row-description" role="status">{{ t('Collecting pending tasks…') }}</p>
  </section>
  <section
    v-else-if="tasks.tasks.length === 0"
    class="cp-placeholder cp-status-page"
    :aria-label="t('Tasks')"
  >
    <span class="cp-status-symbolic" aria-hidden="true"><Icon name="tasks" :size="48" /></span>
    <h2>{{ t('No Pending Tasks') }}</h2>
    <p class="cp-row-description">{{ t('Add tasks to pages with - [ ]') }}</p>
  </section>
  <ul v-else class="cp-tasks-list" role="list" :aria-label="t('Tasks')">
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
        :aria-label="tf('Complete task: %1$s', [task.text])"
        @click.stop
        @change="onCheckboxChange(task, $event)"
      />
      <button
        type="button"
        class="cp-task-open"
        :aria-label="tf('Open source page: %1$s — %2$s', [task.text, task.noteTitle])"
        @click.stop="tasks.openTask(task)"
      >
        <span class="cp-task-text">{{ task.text }}</span>
        <span class="cp-task-source">{{ task.noteTitle }}</span>
      </button>
    </li>
  </ul>
</template>
