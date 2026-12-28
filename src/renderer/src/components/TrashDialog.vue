<script setup lang="ts">
import { computed, ref } from 'vue';
import type { TrashEntryDto } from '@core/model/app';
import { formatLocaleDateTime } from '@core/i18n/index';
import { i18nState, t } from '../i18n';
import { useTrashStore } from '../stores/trash';
import ConfirmDialog from './ConfirmDialog.vue';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

const trash = useTrashStore();
const confirmKind = ref<'entry' | 'empty' | null>(null);
const confirmEntry = ref<TrashEntryDto | null>(null);
const accessKeys = computed(() =>
  useSurfaceAccessKeys([
    t('Close'),
    t('Empty Trash'),
    ...trash.entries.flatMap(() => [t('Restore'), t('Delete')])
  ])
);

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
  return formatLocaleDateTime(value, i18nState.value.locale);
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
      {{ t('Loading Trash…') }}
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
        v-for="(entry, index) in trash.entries"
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
          <button
            type="button"
            class="cp-button"
            :data-access-key="accessKeys[2 + index * 2] ?? undefined"
            :aria-keyshortcuts="
              accessKeys[2 + index * 2] ? `Alt+${accessKeys[2 + index * 2]}` : undefined
            "
            @click="trash.restore(entry)"
          >
            <MnemonicLabel :label="t('Restore')" :mnemonic="accessKeys[2 + index * 2] ?? null" />
          </button>
          <button
            type="button"
            class="cp-button cp-button--flat"
            :data-access-key="accessKeys[3 + index * 2] ?? undefined"
            :aria-keyshortcuts="
              accessKeys[3 + index * 2] ? `Alt+${accessKeys[3 + index * 2]}` : undefined
            "
            @click="askDelete(entry)"
          >
            <MnemonicLabel :label="t('Delete')" :mnemonic="accessKeys[3 + index * 2] ?? null" />
          </button>
        </div>
      </li>
    </ul>
    <template #footer>
      <button
        type="button"
        class="cp-button"
        :data-access-key="accessKeys[0] ?? undefined"
        :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
        @click="trash.close()"
      >
        <MnemonicLabel :label="t('Close')" :mnemonic="accessKeys[0] ?? null" />
      </button>
      <button
        v-if="trash.entries.length > 0"
        type="button"
        class="cp-button cp-button--destructive"
        :data-access-key="accessKeys[1] ?? undefined"
        :aria-keyshortcuts="accessKeys[1] ? `Alt+${accessKeys[1]}` : undefined"
        @click="askEmpty"
      >
        <MnemonicLabel :label="t('Empty Trash')" :mnemonic="accessKeys[1] ?? null" />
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
