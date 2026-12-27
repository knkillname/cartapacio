<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Banner from './Banner.vue';
import { createMarkdownEditor, type MarkdownEditorHandle } from '../editor/codemirror';
import { buildSourceDocument } from '@core/document/index';
import type { LinkResolution } from '@core/links/index';
import { t } from '../i18n';
import { useNotebookStore } from '../stores/notebook';

const store = useNotebookStore();
const editorHost = ref<HTMLElement | null>(null);
const titleInput = ref<HTMLInputElement | null>(null);
let editor: MarkdownEditorHandle | null = null;
let revertingTitle = false;
const linkStates = ref<Record<string, LinkResolution>>({});
let classifyToken = 0;

function createEditor(): void {
  if (!editorHost.value) return;
  editor?.destroy();
  editor = createMarkdownEditor(
    editorHost.value,
    store.bodyDraft,
    (value) => {
      store.bodyDraft = value;
    },
    {
      linkStates: linkStates.value,
      onOpenLink: (destination) => {
        void store.activateLink(destination, destination);
      }
    }
  );
}

async function classifyLinks(): Promise<void> {
  const path = store.activeContentPath;
  const sourceDocument = buildSourceDocument(store.bodyDraft);
  const destinations = [...new Set(sourceDocument.links.map((link) => link.destination))];
  classifyToken += 1;
  const token = classifyToken;
  if (!path || destinations.length === 0) {
    linkStates.value = {};
    editor?.updateSource({});
    return;
  }
  try {
    const result = await store.call<Record<string, LinkResolution>>('links:classify', {
      pagePath: path,
      destinations
    });
    if (token !== classifyToken) return;
    linkStates.value = result;
    editor?.updateSource(result);
  } catch {
    if (token !== classifyToken) return;
    linkStates.value = {};
    editor?.updateSource({});
  }
}

onMounted(() => {
  createEditor();
  void classifyLinks();
  if (store.focusTitleRequest > 0) {
    void nextTick(() => titleInput.value?.focus());
  }
});

watch([() => store.activeContentPath, () => store.editorResetToken], async () => {
  await nextTick();
  linkStates.value = {};
  createEditor();
  void classifyLinks();
});

watch([() => store.activeContentPath, () => store.bodyDraft], () => {
  void classifyLinks();
});

watch(
  () => store.bodyDraft,
  (value) => {
    if (editor && editor.getValue() !== value) editor.setValue(value);
  }
);

watch(
  () => store.focusTitleRequest,
  async () => {
    await nextTick();
    titleInput.value?.focus();
  }
);

onBeforeUnmount(() => {
  editor?.destroy();
  editor = null;
});

function onTitleInput(event: Event): void {
  store.titleDraft = (event.target as HTMLInputElement).value;
}

async function onTitleEnter(event: KeyboardEvent): Promise<void> {
  event.preventDefault();
  const ok = await store.commitTitle();
  if (!ok) titleInput.value?.focus();
}

function onTitleEscape(event: KeyboardEvent): void {
  event.preventDefault();
  revertingTitle = true;
  store.revertTitle();
  setTimeout(() => {
    revertingTitle = false;
  }, 0);
}

async function onTitleBlur(): Promise<void> {
  if (revertingTitle) {
    revertingTitle = false;
    return;
  }
  const ok = await store.commitTitle();
  if (!ok && store.titleError) titleInput.value?.focus();
}

async function retrySave(): Promise<void> {
  await store.savePage();
}
</script>

<template>
  <section class="cp-edit-view" :aria-label="t('Edit page')">
    <Banner
      v-if="store.saveError"
      kind="error"
      :title="t('Could not save page')"
      :message="store.saveError"
    >
      <template #actions>
        <button type="button" class="cp-button" @click="retrySave">{{ t('Retry') }}</button>
      </template>
    </Banner>
    <Banner
      v-if="store.conflict && !store.conflictModalOpen"
      kind="error"
      :title="t('Page changed on disk')"
      :message="t('Your edits have not been saved. Resolve the conflict to continue.')"
    >
      <template #actions>
        <button type="button" class="cp-button" @click="store.openConflictDialog">
          {{ t('Resolve') }}
        </button>
      </template>
    </Banner>
    <div class="cp-editor-title-wrap">
      <input
        ref="titleInput"
        class="cp-editor-title"
        type="text"
        :aria-label="t('Page title')"
        :placeholder="store.titlePlaceholder"
        :value="store.titleDraft"
        :aria-invalid="store.titleError ? 'true' : undefined"
        :aria-describedby="store.titleError ? 'page-title-error' : undefined"
        @input="onTitleInput"
        @keydown.enter="onTitleEnter"
        @keydown.esc="onTitleEscape"
        @blur="onTitleBlur"
      />
      <p v-if="store.titleError" id="page-title-error" class="cp-field-error" role="alert">
        {{ store.titleError }}
      </p>
    </div>
    <div ref="editorHost" class="cp-editor-host cp-editor-body"></div>
  </section>
</template>
