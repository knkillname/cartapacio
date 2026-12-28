<script setup lang="ts">
import { computed } from 'vue';
import type { ProductivityAction } from '@core/productivity/views';
import { t, tf } from '../../i18n';

const props = withDefaults(
  defineProps<{
    action: ProductivityAction;
    completeLabel?: string | undefined;
    showCheckbox?: boolean;
    extraTag?: string | undefined;
    warning?: string | undefined;
  }>(),
  { showCheckbox: true, completeLabel: '', extraTag: '', warning: '' }
);

const emit = defineEmits<{
  complete: [action: ProductivityAction, event: Event];
  open: [path: string];
}>();

const energy = computed(() => {
  const value = props.action.energy;
  if (value === 'low') return t('Low');
  if (value === 'medium') return t('Medium');
  if (value === 'high') return t('High');
  return '';
});

const metadata = computed(() => {
  const parts: string[] = [];
  if (props.action.contexts.length > 0) parts.push(props.action.contexts.join(', '));
  if (props.action.minutes) parts.push(tf('%1$s min', [props.action.minutes]));
  if (energy.value) parts.push(energy.value);
  return parts.join(' · ');
});
</script>

<template>
  <li class="cp-productivity-row">
    <input
      v-if="showCheckbox"
      type="checkbox"
      :checked="false"
      :aria-label="completeLabel"
      @change="emit('complete', action, $event)"
    />
    <button
      type="button"
      class="cp-productivity-row-main"
      @click="emit('open', String(action.notePath))"
    >
      <span>{{ action.text }}</span>
      <span class="cp-productivity-caption">{{ action.noteTitle }}</span>
    </button>
    <span v-if="metadata" class="cp-productivity-tag">{{ metadata }}</span>
    <span v-if="extraTag" class="cp-productivity-tag">{{ extraTag }}</span>
    <span v-if="warning" class="cp-productivity-warning">{{ warning }}</span>
    <slot />
  </li>
</template>
