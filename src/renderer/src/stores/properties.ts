/** Renderer Properties store: dialog loading, tag persistence, and Page Information navigation. */

import { presentError } from '../errors';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { PageLinkDto, PagePropertiesDto, SavePageTagsResultDto } from '@core/model/app';
import { t } from '../i18n';
import { useAppStore } from './app';
import { useNotebookStore } from './notebook';

function errorMessage(error: unknown, fallback: string): string {
  return presentError(error, fallback);
}

export const usePropertiesStore = defineStore('properties', () => {
  const app = useAppStore();
  const notebook = useNotebookStore();
  const dialogOpen = ref(false);
  const properties = ref<PagePropertiesDto | null>(null);
  const targetBasePath = ref<string | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  let sequence = 0;

  async function openProperties(basePath: string): Promise<boolean> {
    if (!notebook.hasNotebook) return false;
    if (!(await notebook.flushPending())) return false;
    sequence += 1;
    const token = sequence;
    error.value = null;
    loading.value = true;
    const workspaceId = notebook.snapshot?.workspaceId;
    try {
      const result = await notebook.call<PagePropertiesDto>(
        'pages:properties',
        { basePath },
        workspaceId
      );
      if (token !== sequence) return false;
      properties.value = result;
      targetBasePath.value = basePath;
      dialogOpen.value = true;
      return true;
    } catch (err) {
      if (token === sequence) {
        app.showToast(errorMessage(err, t('Couldn’t open page properties')), { kind: 'error' });
      }
      return false;
    } finally {
      if (token === sequence) loading.value = false;
    }
  }

  function close(): void {
    dialogOpen.value = false;
    error.value = null;
    sequence += 1;
    loading.value = false;
  }

  async function saveTags(nextTags: readonly string[]): Promise<boolean> {
    if (!properties.value || !targetBasePath.value || !notebook.snapshot) return false;
    if (!properties.value.tagsEditable) return false;
    error.value = null;
    saving.value = true;
    const basePath = targetBasePath.value;
    try {
      const result = await notebook.call<SavePageTagsResultDto>(
        'pages:save-tags',
        { basePath, tags: [...nextTags] },
        notebook.snapshot.workspaceId
      );
      notebook.applySnapshot(result.snapshot);
      properties.value = result.properties;
      if (notebook.activeBasePath === basePath) await notebook.refreshActivePage();
      return true;
    } catch (err) {
      error.value = errorMessage(err, 'Could not save properties');
      return false;
    } finally {
      saving.value = false;
    }
  }

  async function addTags(raw: string): Promise<boolean> {
    if (!properties.value || !properties.value.tagsEditable) return false;
    const additions = raw
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag !== '');
    if (additions.length === 0) return false;
    const next = [...properties.value.tags];
    let changed = false;
    for (const tag of additions) {
      if (next.includes(tag)) continue;
      next.push(tag);
      changed = true;
    }
    if (!changed) return true;
    return saveTags(next);
  }

  async function removeTag(tag: string): Promise<boolean> {
    if (!properties.value || !properties.value.tagsEditable) return false;
    return saveTags(properties.value.tags.filter((candidate) => candidate !== tag));
  }

  async function activateLink(link: PageLinkDto): Promise<void> {
    close();
    await notebook.openContentPath(String(link.contentPath));
  }

  return {
    dialogOpen,
    properties,
    targetBasePath,
    loading,
    saving,
    error,
    openProperties,
    close,
    saveTags,
    addTags,
    removeTag,
    activateLink
  };
});
