<script setup lang="ts">
import ModalDialog from './ModalDialog.vue';
import { t } from '../i18n';

defineProps<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
}>();

const emit = defineEmits<{ cancel: []; confirm: [] }>();
</script>

<template>
  <ModalDialog :open="open" :title="title" @close="emit('cancel')">
    <p>{{ message }}</p>
    <template #footer>
      <button type="button" class="cp-button" data-autofocus @click="emit('cancel')">
        {{ t('Cancel') }}
      </button>
      <button type="button" class="cp-button cp-button--destructive" @click="emit('confirm')">
        {{ confirmLabel }}
      </button>
    </template>
  </ModalDialog>
</template>
