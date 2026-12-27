/** Renderer on-demand location entry store with ranked page-title/path autocomplete. */

import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { resolveLocationInput, suggestLocations, type LocationTarget } from '@core/notebook/index';
import type { PageDto } from '@core/model/app';
import { t } from '../i18n';
import { useAppStore } from './app';
import { useNotebookStore } from './notebook';

const SUGGESTION_LIMIT = 10;

function flattenPages(nodes: readonly PageDto[], output: LocationTarget[] = []): LocationTarget[] {
  for (const page of nodes) {
    output.push({
      basePath: page.basePath,
      contentPath: page.contentPath,
      title: page.title,
      pending: page.pending
    });
    flattenPages(page.subpages, output);
  }
  return output;
}

export const useLocationStore = defineStore('location', () => {
  const app = useAppStore();
  const notebook = useNotebookStore();
  const active = ref(false);
  const query = ref('');
  const selectedIndex = ref(-1);
  const focusRequest = ref(0);

  const targets = computed<LocationTarget[]>(() => flattenPages(notebook.snapshot?.pages ?? []));
  const suggestions = computed<LocationTarget[]>(() =>
    active.value ? suggestLocations(targets.value, query.value, SUGGESTION_LIMIT) : []
  );

  function open(): void {
    if (!notebook.hasNotebook) return;
    if (!active.value) {
      active.value = true;
      query.value = notebook.activeContentPath ?? '';
      selectedIndex.value = -1;
    }
    focusRequest.value += 1;
  }

  function cancel(): void {
    active.value = false;
    query.value = '';
    selectedIndex.value = -1;
  }

  function updateQuery(value: string): void {
    query.value = value;
    selectedIndex.value = -1;
  }

  function moveSelection(delta: -1 | 1): void {
    const count = suggestions.value.length;
    if (count === 0) {
      selectedIndex.value = -1;
      return;
    }
    if (selectedIndex.value < 0) {
      selectedIndex.value = delta > 0 ? 0 : count - 1;
      return;
    }
    if (delta > 0) selectedIndex.value = Math.min(count - 1, selectedIndex.value + 1);
    else selectedIndex.value = Math.max(0, selectedIndex.value - 1);
  }

  async function openTarget(target: LocationTarget): Promise<boolean> {
    const opened = await notebook.openContentPath(
      String(target.contentPath),
      undefined,
      target.pending
    );
    if (opened) cancel();
    return opened;
  }

  async function confirm(input: string = query.value): Promise<boolean> {
    if (!active.value) return false;
    const selected = selectedIndex.value >= 0 ? suggestions.value[selectedIndex.value] : undefined;
    const target = selected ?? resolveLocationInput(targets.value, input);
    if (!target) {
      app.showToast(t('Couldn’t open page'), { kind: 'error' });
      return false;
    }
    return openTarget(target);
  }

  watch(
    () => notebook.snapshot?.workspaceId,
    (workspaceId, previous) => {
      if (workspaceId !== previous) cancel();
    }
  );
  watch(
    () => notebook.snapshot,
    (snapshot) => {
      if (!snapshot) cancel();
    }
  );

  return {
    active,
    query,
    selectedIndex,
    focusRequest,
    targets,
    suggestions,
    open,
    cancel,
    updateQuery,
    moveSelection,
    openTarget,
    confirm
  };
});
