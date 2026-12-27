<script setup lang="ts">
import { ref, watch } from 'vue';
import ModalDialog from './ModalDialog.vue';
import { t } from '../i18n';

const props = defineProps<{
  open: boolean;
  initialTitle: string;
  error?: string | undefined;
}>();

const emit = defineEmits<{ cancel: []; submit: [title: string] }>();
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
      <label class="cp-field-label" for="rename-page-title">{{ t('Title') }}</label>
      <input
        id="rename-page-title"
        v-model="title"
        class="cp-input"
        type="text"
        data-autofocus
        @keydown.enter.prevent="submit"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="error ? 'rename-page-error' : undefined"
      />
      <p v-if="error" id="rename-page-error" class="cp-field-error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <button type="button" class="cp-button" @click="emit('cancel')">{{ t('Cancel') }}</button>
      <button type="button" class="cp-button cp-button--suggested" @click="submit">
        {{ t('Rename') }}
      </button>
    </template>
  </ModalDialog>
</template>
