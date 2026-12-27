<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import ModalDialog from './ModalDialog.vue';
import type { PageDto } from '@core/model/app';
import { t } from '../i18n';

const props = defineProps<{
  open: boolean;
  pages: PageDto[];
  targetBasePath: string;
  error?: string | undefined;
}>();

const emit = defineEmits<{ cancel: []; submit: [newParentBase: string | null] }>();
const selected = ref<string | null>(null);

interface Destination {
  value: string | null;
  label: string;
}

const destinations = computed<Destination[]>(() => {
  const result: Destination[] = [{ value: null, label: t('Notebook Root') }];
  const walk = (nodes: PageDto[]): void => {
    for (const node of nodes) {
      if (
        node.basePath === props.targetBasePath ||
        node.basePath.startsWith(`${props.targetBasePath}/`)
      ) {
        continue;
      }
      result.push({ value: node.basePath, label: `${node.title} — ${node.basePath}` });
      walk(node.subpages);
    }
  };
  walk(props.pages);
  return result;
});

watch(
  () => props.open,
  (open) => {
    if (open) {
      const root = destinations.value[0];
      selected.value = root?.value ?? null;
    }
  },
  { immediate: true }
);

function submit(): void {
  emit('submit', selected.value);
}
</script>

<template>
  <ModalDialog :open="open" :title="t('Move Page')" @close="emit('cancel')">
    <fieldset class="cp-destination-list" tabindex="-1" data-autofocus>
      <legend class="cp-field-label">{{ t('Destination') }}</legend>
      <label
        v-for="destination in destinations"
        :key="destination.label"
        class="cp-destination-row"
      >
        <input v-model="selected" type="radio" name="move-destination" :value="destination.value" />
        <span>{{ destination.label }}</span>
      </label>
    </fieldset>
    <p v-if="error" class="cp-field-error" role="alert">{{ error }}</p>
    <template #footer>
      <button type="button" class="cp-button" @click="emit('cancel')">{{ t('Cancel') }}</button>
      <button type="button" class="cp-button cp-button--suggested" @click="submit">
        {{ t('Move') }}
      </button>
    </template>
  </ModalDialog>
</template>
