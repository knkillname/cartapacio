<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import type { PageDto } from '@core/model/app';
import type { ProductivityLayoutInput } from '@core/productivity/layout';
import { t } from '../../i18n';
import { useNotebookStore } from '../../stores/notebook';
import { useProductivityStore } from '../../stores/productivity';
import ModalDialog from '../ModalDialog.vue';
import MnemonicLabel from '../MnemonicLabel.vue';
import { useSurfaceAccessKeys } from '../../composables/useAccessKeys';

const notebook = useNotebookStore();
const productivity = useProductivityStore();
const draft = reactive<ProductivityLayoutInput>({
  inbox: '',
  actions: '',
  waiting: '',
  someday: '',
  projectsFolder: ''
});

function flatten(nodes: readonly PageDto[]): { notes: string[]; folders: string[] } {
  const notes: string[] = [];
  const folders = new Set<string>();
  const walk = (list: typeof nodes): void => {
    for (const page of list) {
      notes.push(String(page.contentPath));
      const segments = String(page.basePath).split('/');
      let current = '';
      for (const segment of segments) {
        current = current === '' ? segment : `${current}/${segment}`;
        folders.add(current);
      }
      walk(page.subpages);
    }
  };
  walk(nodes);
  return { notes: notes.sort((a, b) => a.localeCompare(b)), folders: [...folders].sort() };
}

const choices = computed(() => flatten(notebook.snapshot?.pages ?? []));
const accessKeys = computed(() =>
  useSurfaceAccessKeys([
    t('Use Language Suggestions'),
    t('Inbox page'),
    t('Actions page'),
    t('Waiting page'),
    t('Someday page'),
    t('Projects location'),
    t('Cancel'),
    t('Save Layout')
  ])
);

function fill(input: ProductivityLayoutInput): void {
  draft.inbox = input.inbox;
  draft.actions = input.actions;
  draft.waiting = input.waiting;
  draft.someday = input.someday;
  draft.projectsFolder = input.projectsFolder;
}

watch(
  () => productivity.layoutDialogOpen,
  (open) => {
    if (!open) return;
    productivity.layoutError = null;
    fill(productivity.layoutInputFromConfig() ?? productivity.suggestedLayout());
  },
  { immediate: true }
);

function applySuggestions(): void {
  fill(productivity.suggestedLayout());
}

function onFormKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    void save();
  }
}

async function save(): Promise<void> {
  await productivity.saveLayout({
    inbox: draft.inbox.trim(),
    actions: draft.actions.trim(),
    waiting: draft.waiting.trim(),
    someday: draft.someday.trim(),
    projectsFolder: draft.projectsFolder.trim()
  });
}
</script>

<template>
  <ModalDialog
    :open="productivity.layoutDialogOpen"
    :title="t('Productivity Layout')"
    :description="
      t(
        'Choose the pages and locations used by the productivity workflow; paths are relative to the notebook'
      )
    "
    @close="productivity.closeLayoutSettings()"
  >
    <div class="cp-productivity-layout-form" @keydown="onFormKeydown">
      <p class="cp-row-description">
        {{
          t(
            'Suggested paths follow the application language only until this configuration is saved'
          )
        }}
      </p>
      <div class="cp-productivity-button-row">
        <button
          type="button"
          class="cp-button"
          :data-access-key="accessKeys[0] ?? undefined"
          :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
          @click="applySuggestions"
        >
          <MnemonicLabel :label="t('Use Language Suggestions')" :mnemonic="accessKeys[0] ?? null" />
        </button>
      </div>

      <div class="cp-field">
        <label class="cp-field-label" for="productivity-layout-inbox">
          <MnemonicLabel :label="t('Inbox page')" :mnemonic="accessKeys[1] ?? null" />
        </label>
        <input
          id="productivity-layout-inbox"
          v-model="draft.inbox"
          class="cp-input"
          list="productivity-note-choices"
          data-autofocus
          :data-access-key="accessKeys[1] ?? undefined"
          :aria-keyshortcuts="accessKeys[1] ? `Alt+${accessKeys[1]}` : undefined"
        />
      </div>
      <div class="cp-field">
        <label class="cp-field-label" for="productivity-layout-actions">
          <MnemonicLabel :label="t('Actions page')" :mnemonic="accessKeys[2] ?? null" />
        </label>
        <input
          id="productivity-layout-actions"
          v-model="draft.actions"
          class="cp-input"
          list="productivity-note-choices"
          :data-access-key="accessKeys[2] ?? undefined"
          :aria-keyshortcuts="accessKeys[2] ? `Alt+${accessKeys[2]}` : undefined"
        />
      </div>
      <div class="cp-field">
        <label class="cp-field-label" for="productivity-layout-waiting">
          <MnemonicLabel :label="t('Waiting page')" :mnemonic="accessKeys[3] ?? null" />
        </label>
        <input
          id="productivity-layout-waiting"
          v-model="draft.waiting"
          class="cp-input"
          list="productivity-note-choices"
          :data-access-key="accessKeys[3] ?? undefined"
          :aria-keyshortcuts="accessKeys[3] ? `Alt+${accessKeys[3]}` : undefined"
        />
      </div>
      <div class="cp-field">
        <label class="cp-field-label" for="productivity-layout-someday">
          <MnemonicLabel :label="t('Someday page')" :mnemonic="accessKeys[4] ?? null" />
        </label>
        <input
          id="productivity-layout-someday"
          v-model="draft.someday"
          class="cp-input"
          list="productivity-note-choices"
          :data-access-key="accessKeys[4] ?? undefined"
          :aria-keyshortcuts="accessKeys[4] ? `Alt+${accessKeys[4]}` : undefined"
        />
      </div>
      <div class="cp-field">
        <label class="cp-field-label" for="productivity-layout-projects">
          <MnemonicLabel :label="t('Projects location')" :mnemonic="accessKeys[5] ?? null" />
        </label>
        <input
          id="productivity-layout-projects"
          v-model="draft.projectsFolder"
          class="cp-input"
          list="productivity-folder-choices"
          :data-access-key="accessKeys[5] ?? undefined"
          :aria-keyshortcuts="accessKeys[5] ? `Alt+${accessKeys[5]}` : undefined"
        />
      </div>

      <datalist id="productivity-note-choices">
        <option v-for="note in choices.notes" :key="note" :value="note"></option>
      </datalist>
      <datalist id="productivity-folder-choices">
        <option v-for="folder in choices.folders" :key="folder" :value="folder"></option>
      </datalist>

      <p v-if="productivity.layoutError" class="cp-field-error" role="alert">
        {{ productivity.layoutError }}
      </p>
    </div>
    <template #footer>
      <button
        type="button"
        class="cp-button"
        :data-access-key="accessKeys[6] ?? undefined"
        :aria-keyshortcuts="accessKeys[6] ? `Alt+${accessKeys[6]}` : undefined"
        @click="productivity.closeLayoutSettings()"
      >
        <MnemonicLabel :label="t('Cancel')" :mnemonic="accessKeys[6] ?? null" />
      </button>
      <button
        type="button"
        class="cp-button cp-button--suggested"
        :disabled="productivity.layoutSaving"
        :data-access-key="accessKeys[7] ?? undefined"
        :aria-keyshortcuts="accessKeys[7] ? `Alt+${accessKeys[7]}` : undefined"
        @click="save"
      >
        <MnemonicLabel :label="t('Save Layout')" :mnemonic="accessKeys[7] ?? null" />
      </button>
    </template>
  </ModalDialog>
</template>
