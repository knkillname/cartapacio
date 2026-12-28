<script setup lang="ts">
import { computed } from 'vue';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import { t } from '../i18n';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

const props = defineProps<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
}>();

const emit = defineEmits<{ cancel: []; confirm: [] }>();
const accessKeys = computed(() => useSurfaceAccessKeys([t('Cancel'), props.confirmLabel]));
</script>

<template>
  <ModalDialog :open="open" :title="title" @close="emit('cancel')">
    <p>{{ message }}</p>
    <template #footer>
      <button
        type="button"
        class="cp-button"
        data-autofocus
        :data-access-key="accessKeys[0] ?? undefined"
        :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
        @click="emit('cancel')"
      >
        <MnemonicLabel :label="t('Cancel')" :mnemonic="accessKeys[0] ?? null" />
      </button>
      <button
        type="button"
        class="cp-button cp-button--destructive"
        :data-access-key="accessKeys[1] ?? undefined"
        :aria-keyshortcuts="accessKeys[1] ? `Alt+${accessKeys[1]}` : undefined"
        @click="emit('confirm')"
      >
        <MnemonicLabel :label="confirmLabel" :mnemonic="accessKeys[1] ?? null" />
      </button>
    </template>
  </ModalDialog>
</template>
