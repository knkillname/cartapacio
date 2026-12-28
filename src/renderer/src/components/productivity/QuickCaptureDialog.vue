<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { t } from '../../i18n';
import { useProductivityStore } from '../../stores/productivity';
import ModalDialog from '../ModalDialog.vue';

const productivity = useProductivityStore();
const text = ref('');
const field = ref<HTMLTextAreaElement | null>(null);

watch(
  () => productivity.captureOpen,
  (open) => {
    if (!open) return;
    if (productivity.pendingCaptureText !== null) text.value = productivity.pendingCaptureText;
    void nextTick(() => field.value?.focus());
  },
  { immediate: true }
);

async function submit(): Promise<void> {
  if (await productivity.submitCapture(text.value)) text.value = '';
}
</script>

<template>
  <ModalDialog
    :open="productivity.captureOpen"
    :title="t('Quick Capture')"
    :description="t('Add an idea to the productivity inbox without classifying it now')"
    @close="productivity.closeCapture()"
  >
    <label class="cp-field-label" for="productivity-quick-capture">{{ t('Idea') }}</label>
    <textarea
      id="productivity-quick-capture"
      ref="field"
      v-model="text"
      class="cp-textarea cp-productivity-capture-field"
      rows="4"
      data-autofocus
      :aria-describedby="productivity.captureError ? 'productivity-capture-error' : undefined"
      :aria-invalid="productivity.captureError ? 'true' : undefined"
      @keydown.enter.exact.prevent="submit"
    ></textarea>
    <p
      v-if="productivity.captureError"
      id="productivity-capture-error"
      class="cp-field-error"
      role="alert"
    >
      {{ productivity.captureError }}
    </p>
    <p class="cp-row-description">
      {{ t('Enter captures and closes; Shift+Enter adds a line') }}
    </p>
    <template #footer>
      <button type="button" class="cp-button" @click="productivity.closeCapture()">
        {{ t('Cancel') }}
      </button>
      <button type="button" class="cp-button cp-button--suggested" @click="submit">
        {{ t('Capture') }}
      </button>
    </template>
  </ModalDialog>
</template>
