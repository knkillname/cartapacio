<script setup lang="ts">
import ModalDialog from './ModalDialog.vue';
import { t } from '../i18n';

defineProps<{
  open: boolean;
  conflict: 'modified-note' | 'missing' | 'non-note' | null;
}>();

const emit = defineEmits<{ cancel: []; reload: []; overwrite: [] }>();
</script>

<template>
  <ModalDialog
    :open="open"
    :title="t('Page changed on disk')"
    :description="t('Choose how to resolve the save conflict.')"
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
        t('The page path is no longer a valid Cartapacio note. Cartapacio will not overwrite it.')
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
      <button type="button" class="cp-button" @click="emit('cancel')">{{ t('Cancel') }}</button>
      <button type="button" class="cp-button" @click="emit('reload')">
        {{ t('Reload from Disk') }}
      </button>
      <button
        v-if="conflict === 'modified-note'"
        type="button"
        class="cp-button cp-button--destructive"
        @click="emit('overwrite')"
      >
        {{ t('Overwrite') }}
      </button>
      <button
        v-else-if="conflict === 'missing'"
        type="button"
        class="cp-button cp-button--destructive"
        @click="emit('overwrite')"
      >
        {{ t('Recreate') }}
      </button>
    </template>
  </ModalDialog>
</template>
