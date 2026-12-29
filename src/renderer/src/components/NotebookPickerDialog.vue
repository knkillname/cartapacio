<script setup lang="ts">
import { computed } from 'vue';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import { t } from '../i18n';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

const props = defineProps<{
  open: boolean;
  mode: 'open' | 'new';
}>();

const emit = defineEmits<{ close: []; choose: [kind: 'folder' | 'zip'] }>();

const labels = computed(() =>
  props.mode === 'open'
    ? [t('Folder…'), t('ZIP Notebook…'), t('Cancel')]
    : [t('New Folder Notebook…'), t('New ZIP Notebook…'), t('Cancel')]
);
const accessKeys = computed(() => useSurfaceAccessKeys(labels.value));
const title = computed(() => (props.mode === 'open' ? t('Open Notebook') : t('New Notebook')));
const description = computed(() =>
  props.mode === 'open'
    ? t('Choose whether the notebook is a folder or a ZIP file')
    : t('Choose whether to create the notebook in a folder or as a ZIP file')
);
</script>

<template>
  <ModalDialog :open="open" :title="title" @close="emit('close')">
    <p class="cp-row-description">{{ description }}</p>
    <ul class="cp-boxed-list cp-notebook-picker-list" role="list">
      <li>
        <button
          type="button"
          class="cp-recent-row"
          data-autofocus
          :data-access-key="accessKeys[0] ?? undefined"
          :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
          @click="emit('choose', 'folder')"
        >
          <span class="cp-recent-text">
            <strong>
              <MnemonicLabel :label="labels[0] ?? ''" :mnemonic="accessKeys[0] ?? null" />
            </strong>
          </span>
          <span aria-hidden="true">→</span>
        </button>
      </li>
      <li>
        <button
          type="button"
          class="cp-recent-row"
          :data-access-key="accessKeys[1] ?? undefined"
          :aria-keyshortcuts="accessKeys[1] ? `Alt+${accessKeys[1]}` : undefined"
          @click="emit('choose', 'zip')"
        >
          <span class="cp-recent-text">
            <strong>
              <MnemonicLabel :label="labels[1] ?? ''" :mnemonic="accessKeys[1] ?? null" />
            </strong>
          </span>
          <span aria-hidden="true">→</span>
        </button>
      </li>
    </ul>
    <template #footer>
      <button
        type="button"
        class="cp-button"
        :data-access-key="accessKeys[2] ?? undefined"
        :aria-keyshortcuts="accessKeys[2] ? `Alt+${accessKeys[2]}` : undefined"
        @click="emit('close')"
      >
        <MnemonicLabel :label="t('Cancel')" :mnemonic="accessKeys[2] ?? null" />
      </button>
    </template>
  </ModalDialog>
</template>
