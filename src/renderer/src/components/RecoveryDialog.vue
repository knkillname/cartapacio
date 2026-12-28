<script setup lang="ts">
import { computed } from 'vue';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import type { RecoverySnapshotDto } from '@core/model/app';
import { formatLocaleDateTime } from '@core/i18n/index';
import { i18nState, t } from '../i18n';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

const props = defineProps<{
  open: boolean;
  snapshots: RecoverySnapshotDto[];
}>();

const emit = defineEmits<{
  close: [];
  restore: [snapshot: RecoverySnapshotDto];
  discard: [snapshot: RecoverySnapshotDto];
}>();
const accessKeys = computed(() =>
  useSurfaceAccessKeys([t('Close'), ...props.snapshots.flatMap(() => [t('Restore'), t('Discard')])])
);
</script>

<template>
  <ModalDialog :open="open" :title="t('Unsaved changes recovered')" @close="emit('close')">
    <p v-if="snapshots.length === 0" class="cp-empty-state">
      {{ t('No recovered snapshots remain') }}
    </p>
    <ul v-else class="cp-recovery-list cp-boxed-list">
      <li
        v-for="(snapshot, index) in snapshots"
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
            :data-access-key="accessKeys[1 + index * 2] ?? undefined"
            :aria-keyshortcuts="
              accessKeys[1 + index * 2] ? `Alt+${accessKeys[1 + index * 2]}` : undefined
            "
            @click="emit('restore', snapshot)"
          >
            <MnemonicLabel :label="t('Restore')" :mnemonic="accessKeys[1 + index * 2] ?? null" />
          </button>
          <button
            type="button"
            class="cp-button"
            :data-access-key="accessKeys[2 + index * 2] ?? undefined"
            :aria-keyshortcuts="
              accessKeys[2 + index * 2] ? `Alt+${accessKeys[2 + index * 2]}` : undefined
            "
            @click="emit('discard', snapshot)"
          >
            <MnemonicLabel :label="t('Discard')" :mnemonic="accessKeys[2 + index * 2] ?? null" />
          </button>
        </div>
      </li>
    </ul>
    <template #footer>
      <button
        type="button"
        class="cp-button"
        :data-access-key="accessKeys[0] ?? undefined"
        :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
        @click="emit('close')"
      >
        <MnemonicLabel :label="t('Close')" :mnemonic="accessKeys[0] ?? null" />
      </button>
    </template>
  </ModalDialog>
</template>
