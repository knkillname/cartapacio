<script setup lang="ts">
import { computed, useId } from 'vue';
import MnemonicLabel from './MnemonicLabel.vue';

const props = defineProps<{
  modelValue: boolean;
  label: string;
  description?: string;
  disabled?: boolean;
  mnemonic?: string | null;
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
      <label :for="inputId" class="cp-row-label">
        <MnemonicLabel :label="label" :mnemonic="mnemonic ?? null" />
      </label>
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
      :data-access-key="mnemonic ?? undefined"
      :aria-keyshortcuts="mnemonic ? `Alt+${mnemonic}` : undefined"
      @change="onChange"
    />
  </div>
</template>
