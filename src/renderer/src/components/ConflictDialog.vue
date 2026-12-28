<script setup lang="ts">
import { computed } from 'vue';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import { t } from '../i18n';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

defineProps<{
  open: boolean;
  conflict: 'modified-note' | 'missing' | 'non-note' | null;
}>();

const emit = defineEmits<{ cancel: []; reload: []; overwrite: [] }>();
const accessKeys = computed(() =>
  useSurfaceAccessKeys([t('Cancel'), t('Reload from Disk'), t('Overwrite'), t('Recreate')])
);
</script>

<template>
  <ModalDialog
    :open="open"
    :title="t('Page changed on disk')"
    :description="t('Choose how to resolve the save conflict')"
    @close="emit('cancel')"
  >
    <p v-if="conflict === 'missing'">
      {{
        t(
          'The page file was deleted or moved outside Cartapacio. Recreating writes your edits to the original path.'
        )
      }}
    </p>
    <p v-else-if="conflict === 'non-note'">
      {{
        t('The page path is no longer a valid Cartapacio page. Cartapacio will not overwrite it.')
      }}
    </p>
    <p v-else>
      {{
        t(
          'This page was modified outside Cartapacio. Reload the disk version or overwrite it with your edits.'
        )
      }}
    </p>
    <template #footer>
      <button
        type="button"
        class="cp-button"
        :data-access-key="accessKeys[0] ?? undefined"
        :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
        @click="emit('cancel')"
      >
        <MnemonicLabel :label="t('Cancel')" :mnemonic="accessKeys[0] ?? null" />
      </button>
      <button
        type="button"
        class="cp-button"
        :data-access-key="accessKeys[1] ?? undefined"
        :aria-keyshortcuts="accessKeys[1] ? `Alt+${accessKeys[1]}` : undefined"
        @click="emit('reload')"
      >
        <MnemonicLabel :label="t('Reload from Disk')" :mnemonic="accessKeys[1] ?? null" />
      </button>
      <button
        v-if="conflict === 'modified-note'"
        type="button"
        class="cp-button cp-button--destructive"
        :data-access-key="accessKeys[2] ?? undefined"
        :aria-keyshortcuts="accessKeys[2] ? `Alt+${accessKeys[2]}` : undefined"
        @click="emit('overwrite')"
      >
        <MnemonicLabel :label="t('Overwrite')" :mnemonic="accessKeys[2] ?? null" />
      </button>
      <button
        v-else-if="conflict === 'missing'"
        type="button"
        class="cp-button cp-button--destructive"
        :data-access-key="accessKeys[3] ?? undefined"
        :aria-keyshortcuts="accessKeys[3] ? `Alt+${accessKeys[3]}` : undefined"
        @click="emit('overwrite')"
      >
        <MnemonicLabel :label="t('Recreate')" :mnemonic="accessKeys[3] ?? null" />
      </button>
    </template>
  </ModalDialog>
</template>
