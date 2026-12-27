<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { monthGrid, type DateParts } from '@core/notebook/index';
import { i18nState, t } from '../i18n';

const props = defineProps<{
  year: number;
  month: number;
  entries: readonly string[];
  selectedDate?: string | null;
  autoFocus?: boolean;
}>();

const emit = defineEmits<{
  select: [date: DateParts];
  prevMonth: [];
  nextMonth: [];
  'update:selectedDate': [iso: string];
}>();

const grid = computed(() => monthGrid(props.year, props.month));
const entrySet = computed(() => new Set(props.entries));
const localeTag = computed(() => {
  const locale = i18nState.value.locale;
  return locale === 'en' ? 'en' : locale.replace(/_/gu, '-');
});
const monthLabel = computed(() => {
  try {
    return new Intl.DateTimeFormat(localeTag.value, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(new Date(Date.UTC(props.year, props.month - 1, 1)));
  } catch {
    return `${props.year}-${String(props.month).padStart(2, '0')}`;
  }
});
const weekdayLabels = computed(() => {
  const formatter = new Intl.DateTimeFormat(localeTag.value, {
    weekday: 'short',
    timeZone: 'UTC'
  });
  return Array.from({ length: 7 }, (_, index) =>
    formatter.format(new Date(Date.UTC(2024, 0, 1 + index)))
  );
});
const days = computed(() => grid.value.filter((cell): cell is DateParts => cell !== null));

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function isoOf(parts: DateParts): string {
  return `${String(parts.year).padStart(4, '0')}-${pad(parts.month)}-${pad(parts.day)}`;
}

function hasEntry(parts: DateParts): boolean {
  return entrySet.value.has(isoOf(parts));
}

function isSelected(parts: DateParts): boolean {
  return props.selectedDate === isoOf(parts);
}

function select(parts: DateParts): void {
  emit('select', parts);
  emit('update:selectedDate', isoOf(parts));
}

const dayButtons = ref<HTMLElement[]>([]);

function focusDay(parts: DateParts): void {
  const iso = isoOf(parts);
  emit('update:selectedDate', iso);
  void nextTick(() => {
    const match = dayButtons.value.find((button) => button?.dataset.calendarDay === iso);
    match?.focus();
  });
}

function onDayKeydown(event: KeyboardEvent, parts: DateParts): void {
  let delta: number | null = null;
  if (event.key === 'ArrowLeft') delta = -1;
  else if (event.key === 'ArrowRight') delta = 1;
  else if (event.key === 'ArrowUp') delta = -7;
  else if (event.key === 'ArrowDown') delta = 7;
  else if (event.key === 'Home') delta = 1 - parts.day;
  else if (event.key === 'End') delta = days.value.length - parts.day;
  if (delta === null) return;
  event.preventDefault();
  const target = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + delta));
  if (target.getUTCFullYear() !== props.year || target.getUTCMonth() + 1 !== props.month) return;
  focusDay({
    year: target.getUTCFullYear(),
    month: target.getUTCMonth() + 1,
    day: target.getUTCDate()
  });
}
</script>

<template>
  <section class="cp-calendar" :aria-label="t('Journal Calendar')">
    <header class="cp-calendar-header">
      <button
        type="button"
        class="cp-icon-button"
        :aria-label="t('Previous Month')"
        :title="t('Previous Month')"
        @click="emit('prevMonth')"
      >
        <span aria-hidden="true">‹</span>
      </button>
      <h3 class="cp-calendar-title">{{ monthLabel }}</h3>
      <button
        type="button"
        class="cp-icon-button"
        :aria-label="t('Next Month')"
        :title="t('Next Month')"
        @click="emit('nextMonth')"
      >
        <span aria-hidden="true">›</span>
      </button>
    </header>
    <div class="cp-calendar-weekdays" aria-hidden="true">
      <span v-for="(label, index) in weekdayLabels" :key="index" class="cp-calendar-weekday">
        {{ label }}
      </span>
    </div>
    <div class="cp-calendar-grid" role="grid" :aria-label="monthLabel">
      <template v-for="(cell, index) in grid" :key="index">
        <span v-if="cell === null" class="cp-calendar-blank" aria-hidden="true"></span>
        <button
          v-else
          :ref="
            (element) => {
              if (element) dayButtons[index] = element as HTMLElement;
            }
          "
          type="button"
          class="cp-calendar-day"
          :class="{
            'cp-calendar-day--selected': isSelected(cell),
            'cp-calendar-day--entry': hasEntry(cell)
          }"
          :data-calendar-day="isoOf(cell)"
          :data-autofocus="autoFocus && isSelected(cell) ? '' : undefined"
          :aria-label="`${isoOf(cell)}, ${hasEntry(cell) ? t('has entry') : t('no entry')}`"
          :aria-pressed="isSelected(cell) ? 'true' : 'false'"
          @click="select(cell)"
          @keydown="onDayKeydown($event, cell)"
        >
          <span class="cp-calendar-day-number">{{ cell.day }}</span>
          <span v-if="hasEntry(cell)" class="cp-calendar-mark" aria-hidden="true">●</span>
        </button>
      </template>
    </div>
  </section>
</template>
