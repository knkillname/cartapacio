<script setup lang="ts">
import ModalDialog from './ModalDialog.vue';
import { t } from '../i18n';

defineProps<{
  open: boolean;
  entries: { root: string; name: string }[];
}>();

const emit = defineEmits<{ close: []; select: [root: string] }>();
</script>

<template>
  <ModalDialog :open="open" :title="t('Recent Notebooks')" @close="emit('close')">
    <div v-if="entries.length === 0" class="cp-empty-state">{{ t('No Recent Notebooks') }}</div>
    <ul v-else class="cp-recent-list cp-boxed-list">
      <li v-for="entry in entries" :key="entry.root">
        <button
          type="button"
          class="cp-recent-row"
          data-autofocus
          @click="emit('select', entry.root)"
        >
          <span class="cp-recent-text">
            <strong>{{ entry.name }}</strong>
            <span class="cp-row-description">{{ entry.root }}</span>
          </span>
          <span aria-hidden="true">→</span>
        </button>
      </li>
    </ul>
    <template #footer>
      <button type="button" class="cp-button" @click="emit('close')">{{ t('Close') }}</button>
    </template>
  </ModalDialog>
</template>
