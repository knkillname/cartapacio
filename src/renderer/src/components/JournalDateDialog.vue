<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { parseDateParts, type DateParts } from '@core/notebook/index';
import { t } from '../i18n';
import { useNotebookStore } from '../stores/notebook';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import MonthCalendar from './MonthCalendar.vue';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ cancel: []; open: [date: DateParts] }>();
const notebook = useNotebookStore();

function todayParts(): DateParts {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

function isoOf(parts: DateParts): string {
  const date = parseDateParts(parts);
  return date;
}

const initial = todayParts();
const year = ref(initial.year);
const month = ref(initial.month);
const selectedDate = ref(isoOf(initial));
const entries = ref<string[]>([]);
let loadSequence = 0;

async function loadEntries(): Promise<void> {
  if (!notebook.snapshot) {
    entries.value = [];
    return;
  }
  loadSequence += 1;
  const token = loadSequence;
  try {
    const result = await notebook.call<{ days: string[] }>(
      'journal:calendar',
      { year: year.value, month: month.value },
      notebook.snapshot.workspaceId
    );
    if (token !== loadSequence) return;
    entries.value = result.days;
  } catch {
    if (token === loadSequence) entries.value = [];
  }
}

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    const now = todayParts();
    year.value = now.year;
    month.value = now.month;
    selectedDate.value = isoOf(now);
    void loadEntries();
  },
  { immediate: true }
);

watch([year, month], () => {
  if (props.open) void loadEntries();
});

function changeMonth(delta: number): void {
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
  selectedDate.value = `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-01`;
}

function selectedParts(): DateParts {
  const [y, m, d] = selectedDate.value.split('-').map(Number);
  return { year: y ?? year.value, month: m ?? month.value, day: d ?? 1 };
}

const selectedSummary = computed(() => selectedDate.value);
const accessKeys = computed(() => useSurfaceAccessKeys([t('Cancel'), t('Open')]));

function submit(): void {
  emit('open', selectedParts());
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter') return;
  const target = event.target as HTMLElement | null;
  if (target?.matches('[data-calendar-day]')) {
    event.preventDefault();
    submit();
  }
}
</script>

<template>
  <ModalDialog :open="open" :title="t('Journal for Date')" @close="emit('cancel')">
    <div class="cp-journal-date-dialog" @keydown="onKeydown">
      <p class="cp-row-description">
        {{ t('Journal Date') }}: <strong>{{ selectedSummary }}</strong>
      </p>
      <MonthCalendar
        v-model:selected-date="selectedDate"
        :year="year"
        :month="month"
        :entries="entries"
        auto-focus
        @prev-month="changeMonth(-1)"
        @next-month="changeMonth(1)"
      />
    </div>
    <template #footer>
      <button
        type="button"
        class="cp-button"
        :data-access-key="accessKeys[0] ?? undefined"
        :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
        @click="emit('cancel')"
      >
        <MnemonicLabel :label="t('Cancel')" :mnemonic="accessKeys[0] ?? null" />
      </button>
      <button
        type="button"
        class="cp-button cp-button--suggested"
        :data-access-key="accessKeys[1] ?? undefined"
        :aria-keyshortcuts="accessKeys[1] ? `Alt+${accessKeys[1]}` : undefined"
        @click="submit"
      >
        <MnemonicLabel :label="t('Open')" :mnemonic="accessKeys[1] ?? null" />
      </button>
    </template>
  </ModalDialog>
</template>
