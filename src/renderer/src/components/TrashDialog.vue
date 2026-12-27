<script setup lang="ts">
import { computed, ref } from 'vue';
import type { TrashEntryDto } from '@core/model/app';
import { t } from '../i18n';
import { useTrashStore } from '../stores/trash';
import ConfirmDialog from './ConfirmDialog.vue';
import ModalDialog from './ModalDialog.vue';

const trash = useTrashStore();
const confirmKind = ref<'entry' | 'empty' | null>(null);
const confirmEntry = ref<TrashEntryDto | null>(null);

const confirmTitle = computed(() =>
  confirmKind.value === 'empty' ? t('Empty Trash?') : t('Delete Permanently?')
);
const confirmLabel = computed(() =>
  confirmKind.value === 'empty' ? t('Empty Trash') : t('Delete Permanently')
);

function askDelete(entry: TrashEntryDto): void {
  confirmEntry.value = entry;
  confirmKind.value = 'entry';
}

function askEmpty(): void {
  confirmEntry.value = null;
  confirmKind.value = 'empty';
}

function cancelConfirm(): void {
  confirmKind.value = null;
  confirmEntry.value = null;
}

async function confirmAction(): Promise<void> {
  const kind = confirmKind.value;
  const entry = confirmEntry.value;
  confirmKind.value = null;
  confirmEntry.value = null;
  if (kind === 'empty') await trash.emptyTrash();
  else if (kind === 'entry' && entry) await trash.removeEntry(entry);
}

function entryPath(entry: TrashEntryDto): string {
  return entry.kind === 'resource' ? (entry.resourcePath ?? entry.pageBase) : entry.pageBase;
}

function formatDeletedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
      date
    );
  } catch {
    return date.toLocaleString();
  }
}

function entryLabel(entry: TrashEntryDto): string {
  const kind = entry.kind === 'page' ? t('Page') : t('Resource');
  return `${kind}: ${entry.label}, ${entry.notebookRoot}, ${entryPath(entry)}, ${formatDeletedAt(entry.deletedAt)}`;
}
</script>

<template>
  <ModalDialog :open="trash.dialogOpen" :title="t('Trash')" @close="trash.close()">
    <p v-if="trash.error" class="cp-field-error cp-trash-error" role="alert">{{ trash.error }}</p>
    <p v-if="trash.loading && trash.entries.length === 0" class="cp-empty-state" role="status">
      Loading Trash…
    </p>
    <section
      v-else-if="trash.entries.length === 0"
      class="cp-placeholder cp-status-page cp-trash-empty"
      :aria-label="t('Trash')"
    >
      <span class="cp-status-symbolic" aria-hidden="true">🗑</span>
      <h2>{{ t('Trash is Empty') }}</h2>
      <p class="cp-row-description">{{ t('Deleted pages and resources will appear here') }}</p>
    </section>
    <ul v-else class="cp-trash-list cp-boxed-list" role="list" :aria-label="t('Trash')">
      <li
        v-for="entry in trash.entries"
        :key="entry.id"
        class="cp-trash-row"
        :aria-label="entryLabel(entry)"
      >
        <div class="cp-trash-text">
          <strong>{{ entry.label }}</strong>
          <span class="cp-row-description">
            {{ entry.kind === 'page' ? t('Page') : t('Resource') }} ·
            {{ entryPath(entry) }}
          </span>
          <span class="cp-row-description">{{ entry.notebookRoot }}</span>
          <span class="cp-row-description">{{ formatDeletedAt(entry.deletedAt) }}</span>
        </div>
        <div class="cp-trash-actions">
          <button type="button" class="cp-button" @click="trash.restore(entry)">
            {{ t('Restore') }}
          </button>
          <button type="button" class="cp-button cp-button--flat" @click="askDelete(entry)">
            {{ t('Delete') }}
          </button>
        </div>
      </li>
    </ul>
    <template #footer>
      <button type="button" class="cp-button" @click="trash.close()">{{ t('Close') }}</button>
      <button
        v-if="trash.entries.length > 0"
        type="button"
        class="cp-button cp-button--destructive"
        @click="askEmpty"
      >
        {{ t('Empty Trash') }}
      </button>
    </template>
  </ModalDialog>
  <ConfirmDialog
    :open="confirmKind !== null"
    :title="confirmTitle"
    :message="t('This permanently removes the stored copy. It cannot be undone.')"
    :confirm-label="confirmLabel"
    @cancel="cancelConfirm"
    @confirm="confirmAction"
  />
</template>
