<script setup lang="ts">
import ModalDialog from './ModalDialog.vue';

defineProps<{
  open: boolean;
  conflict: 'modified-note' | 'missing' | 'non-note' | null;
}>();

const emit = defineEmits<{ cancel: []; reload: []; overwrite: [] }>();
</script>

<template>
  <ModalDialog
    :open="open"
    title="Page changed on disk"
    description="Choose how to resolve the save conflict."
    @close="emit('cancel')"
  >
    <p v-if="conflict === 'missing'">
      The page file was deleted or moved outside Cartapacio. Recreating writes your edits to the
      original path.
    </p>
    <p v-else-if="conflict === 'non-note'">
      The page path is no longer a valid Cartapacio note. Cartapacio will not overwrite it.
    </p>
    <p v-else>
      This page was modified outside Cartapacio. Reload the disk version or overwrite it with your
      edits.
    </p>
    <template #footer>
      <button type="button" class="cp-button" @click="emit('cancel')">Cancel</button>
      <button type="button" class="cp-button" @click="emit('reload')">Reload from Disk</button>
      <button
        v-if="conflict === 'modified-note'"
        type="button"
        class="cp-button cp-button--destructive"
        @click="emit('overwrite')"
      >
        Overwrite
      </button>
      <button
        v-else-if="conflict === 'missing'"
        type="button"
        class="cp-button cp-button--destructive"
        @click="emit('overwrite')"
      >
        Recreate
      </button>
    </template>
  </ModalDialog>
</template>
