<script setup lang="ts">
import ModalDialog from './ModalDialog.vue';
import type { RecoverySnapshotDto } from '@core/model/app';
import { formatLocaleDateTime } from '@core/i18n/index';
import { i18nState, t } from '../i18n';

defineProps<{
  open: boolean;
  snapshots: RecoverySnapshotDto[];
}>();

const emit = defineEmits<{
  close: [];
  restore: [snapshot: RecoverySnapshotDto];
  discard: [snapshot: RecoverySnapshotDto];
}>();
</script>

<template>
  <ModalDialog :open="open" :title="t('Unsaved changes recovered')" @close="emit('close')">
    <p v-if="snapshots.length === 0" class="cp-empty-state">
      {{ t('No recovered snapshots remain.') }}
    </p>
    <ul v-else class="cp-recovery-list cp-boxed-list">
      <li
        v-for="snapshot in snapshots"
        :key="`${snapshot.notebookRoot}|${snapshot.relativePath}`"
        class="cp-recovery-row"
      >
        <div class="cp-recovery-text">
          <strong>{{ snapshot.title || snapshot.relativePath }}</strong>
          <span class="cp-row-description">{{ snapshot.relativePath }}</span>
          <span class="cp-row-description">{{
            formatLocaleDateTime(snapshot.capturedAt, i18nState.locale)
          }}</span>
        </div>
        <div class="cp-recovery-actions">
          <button
            type="button"
            class="cp-button cp-button--suggested"
            data-autofocus
            @click="emit('restore', snapshot)"
          >
            {{ t('Restore') }}
          </button>
          <button type="button" class="cp-button" @click="emit('discard', snapshot)">
            {{ t('Discard') }}
          </button>
        </div>
      </li>
    </ul>
    <template #footer>
      <button type="button" class="cp-button" @click="emit('close')">Close</button>
    </template>
  </ModalDialog>
</template>
