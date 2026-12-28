<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import type { PageDto } from '@core/model/app';
import { t } from '../i18n';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

const props = defineProps<{
  open: boolean;
  pages: PageDto[];
  targetBasePath: string;
  error?: string | undefined;
}>();

const emit = defineEmits<{ cancel: []; submit: [newParentBase: string | null] }>();
const accessKeys = computed(() => useSurfaceAccessKeys([t('Destination'), t('Cancel'), t('Move')]));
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
    <fieldset
      class="cp-destination-list"
      tabindex="-1"
      data-autofocus
      :data-access-key="accessKeys[0] ?? undefined"
      :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
    >
      <legend class="cp-field-label">
        <MnemonicLabel :label="t('Destination')" :mnemonic="accessKeys[0] ?? null" />
      </legend>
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
        <MnemonicLabel :label="t('Move')" :mnemonic="accessKeys[2] ?? null" />
      </button>
    </template>
  </ModalDialog>
</template>
