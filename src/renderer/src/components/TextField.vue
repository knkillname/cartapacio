<script setup lang="ts">
import { computed, ref, useId } from 'vue';

withDefaults(
  defineProps<{
    modelValue: string;
    label?: string;
    placeholder?: string;
    type?: 'text' | 'search';
    error?: string;
    autofocus?: boolean;
    disabled?: boolean;
  }>(),
  { type: 'text', label: '', placeholder: '', error: '', autofocus: false, disabled: false }
);

const emit = defineEmits<{
  'update:modelValue': [value: string];
  enter: [];
  escape: [];
}>();

const generatedId = useId();
const inputId = computed(() => `field-${generatedId}`);
const errorId = computed(() => `field-error-${generatedId}`);
const input = ref<HTMLInputElement | null>(null);

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).value);
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter') emit('enter');
  else if (event.key === 'Escape') emit('escape');
}

function focus(): void {
  input.value?.focus();
}

defineExpose({ focus });
</script>

<template>
  <div class="cp-field">
    <label v-if="label" :for="inputId" class="cp-field-label">{{ label }}</label>
    <input
      :id="inputId"
      ref="input"
      class="cp-input"
      :type="type"
      :value="modelValue"
      :placeholder="placeholder"
      :disabled="disabled"
      :autofocus="autofocus"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="error ? errorId : undefined"
      @input="onInput"
      @keydown="onKeydown"
    />
    <p v-if="error" :id="errorId" class="cp-field-error" role="alert">{{ error }}</p>
  </div>
</template>
