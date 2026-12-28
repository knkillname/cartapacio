<script setup lang="ts">
import { t, tf } from '../i18n';
import { computed } from 'vue';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';
import appIcon from '../assets/app-icon.svg';

defineProps<{
  open: boolean;
  name: string;
  version: string;
}>();

const emit = defineEmits<{ close: [] }>();
const accessKeys = computed(() => useSurfaceAccessKeys([t('Close')]));
</script>

<template>
  <ModalDialog :open="open" :title="t('About Cartapacio')" @close="emit('close')">
    <div class="cp-about-dialog">
      <img :src="appIcon" alt="" class="cp-about-icon" width="64" height="64" aria-hidden="true" />
      <h3 class="cp-about-name">{{ name }}</h3>
      <p v-if="version" class="cp-row-description">{{ tf('Version %1$s', [version]) }}</p>
    </div>
    <template #footer>
      <button
        type="button"
        class="cp-button"
        data-autofocus
        :data-access-key="accessKeys[0] ?? undefined"
        :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
        @click="emit('close')"
      >
        <MnemonicLabel :label="t('Close')" :mnemonic="accessKeys[0] ?? null" />
      </button>
    </template>
  </ModalDialog>
</template>
