<script setup lang="ts">
import { computed, useId } from 'vue';

const props = defineProps<{
  modelValue: boolean;
  label: string;
  description?: string;
  disabled?: boolean;
}>();

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();
const generatedId = useId();
const inputId = computed(() => `switch-${generatedId}`);
const descriptionId = computed(() => `switch-desc-${generatedId}`);

function onChange(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).checked);
}
</script>

<template>
  <div class="cp-row cp-switch-row">
    <div class="cp-row-text">
      <label :for="inputId" class="cp-row-label">{{ label }}</label>
      <p v-if="description" :id="descriptionId" class="cp-row-description">{{ description }}</p>
    </div>
    <input
      :id="inputId"
      class="cp-switch"
      type="checkbox"
      role="switch"
      :checked="props.modelValue"
      :disabled="disabled"
      :aria-describedby="description ? descriptionId : undefined"
      @change="onChange"
    />
  </div>
</template>
