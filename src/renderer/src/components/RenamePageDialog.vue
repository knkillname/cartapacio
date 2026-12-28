<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import { t } from '../i18n';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

const props = defineProps<{
  open: boolean;
  initialTitle: string;
  error?: string | undefined;
}>();

const emit = defineEmits<{ cancel: []; submit: [title: string] }>();
const accessKeys = computed(() => useSurfaceAccessKeys([t('Title'), t('Cancel'), t('Rename')]));
const title = ref(props.initialTitle);

watch(
  () => props.open,
  (open) => {
    if (open) title.value = props.initialTitle;
  },
  { immediate: true }
);

function submit(): void {
  emit('submit', title.value);
}
</script>

<template>
  <ModalDialog :open="open" :title="t('Rename Page')" @close="emit('cancel')">
    <form class="cp-dialog-form" @submit.prevent="submit">
      <label class="cp-field-label" for="rename-page-title">
        <MnemonicLabel :label="t('Title')" :mnemonic="accessKeys[0] ?? null" />
      </label>
      <input
        id="rename-page-title"
        v-model="title"
        class="cp-input"
        type="text"
        data-autofocus
        :data-access-key="accessKeys[0] ?? undefined"
        :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
        @keydown.enter.prevent="submit"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="error ? 'rename-page-error' : undefined"
      />
      <p v-if="error" id="rename-page-error" class="cp-field-error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <button
        type="button"
        class="cp-button"
        :data-access-key="accessKeys[1] ?? undefined"
        :aria-keyshortcuts="accessKeys[1] ? `Alt+${accessKeys[1]}` : undefined"
        @click="emit('cancel')"
      >
        <MnemonicLabel :label="t('Cancel')" :mnemonic="accessKeys[1] ?? null" />
      </button>
      <button
        type="button"
        class="cp-button cp-button--suggested"
        :data-access-key="accessKeys[2] ?? undefined"
        :aria-keyshortcuts="accessKeys[2] ? `Alt+${accessKeys[2]}` : undefined"
        @click="submit"
      >
        <MnemonicLabel :label="t('Rename')" :mnemonic="accessKeys[2] ?? null" />
      </button>
    </template>
  </ModalDialog>
</template>
