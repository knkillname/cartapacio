<script setup lang="ts">
import { t } from '../i18n';
import { useJournalStore } from '../stores/journal';
import MonthCalendar from './MonthCalendar.vue';

const journal = useJournalStore();
</script>

<template>
  <section class="cp-sidebar-calendar" :aria-label="t('Journal Calendar')">
    <p v-if="journal.loading" class="cp-row-description cp-calendar-status" role="status">
      {{ t('Journal Calendar') }}…
    </p>
    <MonthCalendar
      :year="journal.year"
      :month="journal.month"
      :entries="journal.entryDays"
      :selected-date="null"
      @select="(date) => journal.openDate(date)"
      @prev-month="journal.changeMonth(-1)"
      @next-month="journal.changeMonth(1)"
    />
  </section>
</template>
