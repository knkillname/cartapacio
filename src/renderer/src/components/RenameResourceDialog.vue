<script setup lang="ts">
import { ref, watch } from 'vue';
import ModalDialog from './ModalDialog.vue';
import { t } from '../i18n';

const props = defineProps<{
  open: boolean;
  initialName: string;
  error?: string | undefined;
}>();

const emit = defineEmits<{ cancel: []; submit: [name: string] }>();
const name = ref(props.initialName);

watch(
  () => props.open,
  (open) => {
    if (open) name.value = props.initialName;
  },
  { immediate: true }
);

function submit(): void {
  emit('submit', name.value);
}
</script>

<template>
  <ModalDialog :open="open" :title="t('Rename Resource')" @close="emit('cancel')">
    <form class="cp-dialog-form" @submit.prevent="submit">
      <label class="cp-field-label" for="rename-resource-name">{{ t('Name') }}</label>
      <input
        id="rename-resource-name"
        v-model="name"
        class="cp-input"
        type="text"
        data-autofocus
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="error ? 'rename-resource-error' : undefined"
        @keydown.enter.prevent="submit"
      />
      <p v-if="error" id="rename-resource-error" class="cp-field-error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <button type="button" class="cp-button" @click="emit('cancel')">{{ t('Cancel') }}</button>
      <button type="button" class="cp-button cp-button--suggested" @click="submit">
        {{ t('Rename') }}
      </button>
    </template>
  </ModalDialog>
</template>
