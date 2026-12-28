/** Renderer journal store: sidebar calendar state, entry marks, and open-or-create actions. */

import { presentError } from '../errors';
import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { formatDateParts, type DateParts } from '@core/notebook/index';
import type { NotebookSnapshotDto } from '@core/model/app';
import { t } from '../i18n';
import { useAppStore } from './app';
import { useNotebookStore } from './notebook';

function errorMessage(error: unknown, fallback: string): string {
  return presentError(error, fallback);
}

function currentLocalDate(): DateParts {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

export const useJournalStore = defineStore('journal', () => {
  const app = useAppStore();
  const notebook = useNotebookStore();
  const sidebarCalendarOpen = ref(false);
  const today = currentLocalDate();
  const year = ref(today.year);
  const month = ref(today.month);
  const entryDays = ref<string[]>([]);
  const loading = ref(false);
  let loadSequence = 0;

  const available = computed(() =>
    (notebook.snapshot?.config.activePlugins ?? []).includes('journal')
  );

  async function loadCalendar(): Promise<void> {
    if (!notebook.snapshot || !available.value) {
      entryDays.value = [];
      return;
    }
    loadSequence += 1;
    const token = loadSequence;
    loading.value = true;
    try {
      const result = await notebook.call<{ days: string[] }>(
        'journal:calendar',
        { year: year.value, month: month.value },
        notebook.snapshot.workspaceId
      );
      if (token !== loadSequence) return;
      entryDays.value = result.days;
    } catch (error) {
      if (token !== loadSequence) return;
      entryDays.value = [];
      app.showToast(errorMessage(error, t('Couldn’t open journal')), { kind: 'error' });
    } finally {
      if (token === loadSequence) loading.value = false;
    }
  }

  async function toggleCalendar(): Promise<void> {
    if (!available.value || !notebook.hasNotebook) return;
    if (sidebarCalendarOpen.value) {
      sidebarCalendarOpen.value = false;
      return;
    }
    const now = currentLocalDate();
    year.value = now.year;
    month.value = now.month;
    sidebarCalendarOpen.value = true;
    await loadCalendar();
  }

  function closeCalendar(): void {
    sidebarCalendarOpen.value = false;
    loadSequence += 1;
    loading.value = false;
  }

  async function changeMonth(delta: number): Promise<void> {
    let nextYear = year.value;
    let nextMonth = month.value + delta;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    year.value = nextYear;
    month.value = nextMonth;
    await loadCalendar();
  }

  async function openDate(parts: DateParts): Promise<boolean> {
    if (!notebook.snapshot || !available.value) return false;
    if (!(await notebook.flushPending())) return false;
    if (notebook.snapshot.config.diagnostics.some((item) => item.key === 'journal.folder')) {
      app.showToast('Journal folder is invalid; using Journal', { kind: 'error' });
    }
    try {
      const result = await notebook.call<{
        relativePath: string;
        created: boolean;
        snapshot: NotebookSnapshotDto;
      }>(
        'journal:open',
        { year: parts.year, month: parts.month, day: parts.day },
        notebook.snapshot.workspaceId
      );
      notebook.applySnapshot(result.snapshot);
      const opened = await notebook.openContentPath(
        String(result.relativePath),
        undefined,
        result.created
      );
      if (sidebarCalendarOpen.value && year.value === parts.year && month.value === parts.month) {
        await loadCalendar();
      }
      return opened;
    } catch (error) {
      app.showToast(errorMessage(error, t('Couldn’t open journal')), { kind: 'error' });
      return false;
    }
  }

  async function openToday(): Promise<boolean> {
    return openDate(currentLocalDate());
  }

  function isoDate(parts: DateParts): string {
    return formatDateParts(parts);
  }

  watch(available, (enabled) => {
    if (!enabled) closeCalendar();
  });
  watch(
    () => notebook.snapshot?.workspaceId,
    (workspaceId, previous) => {
      if (workspaceId !== previous) closeCalendar();
    }
  );
  watch(
    () => notebook.snapshot?.generation,
    (generation, previous) => {
      if (generation !== previous && sidebarCalendarOpen.value && available.value) {
        void loadCalendar();
      }
    }
  );

  return {
    sidebarCalendarOpen,
    year,
    month,
    entryDays,
    loading,
    available,
    loadCalendar,
    toggleCalendar,
    closeCalendar,
    changeMonth,
    openDate,
    openToday,
    isoDate
  };
});
