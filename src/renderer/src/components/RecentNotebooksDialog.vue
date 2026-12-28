<script setup lang="ts">
import { computed } from 'vue';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import { t } from '../i18n';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

const props = defineProps<{
  open: boolean;
  entries: { root: string; name: string }[];
}>();

const emit = defineEmits<{ close: []; select: [root: string] }>();
const accessKeys = computed(() =>
  useSurfaceAccessKeys([t('Close'), ...props.entries.map((entry) => entry.name)])
);
</script>

<template>
  <ModalDialog :open="open" :title="t('Recent Notebooks')" @close="emit('close')">
    <div v-if="entries.length === 0" class="cp-empty-state">{{ t('No Recent Notebooks') }}</div>
    <ul v-else class="cp-recent-list cp-boxed-list">
      <li v-for="(entry, index) in entries" :key="entry.root">
        <button
          type="button"
          class="cp-recent-row"
          data-autofocus
          :data-access-key="accessKeys[index + 1] ?? undefined"
          :aria-keyshortcuts="accessKeys[index + 1] ? `Alt+${accessKeys[index + 1]}` : undefined"
          @click="emit('select', entry.root)"
        >
          <span class="cp-recent-text">
            <strong>
              <MnemonicLabel :label="entry.name" :mnemonic="accessKeys[index + 1] ?? null" />
            </strong>
            <span class="cp-row-description">{{ entry.root }}</span>
          </span>
          <span aria-hidden="true">→</span>
        </button>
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
