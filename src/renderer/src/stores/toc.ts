/** Renderer Table of Contents store: heading entries, visibility preference, navigation. */

import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { collectHeadings, parseMarkdown } from '@core/document/index';
import { useAppStore } from './app';
import { useNotebookStore } from './notebook';

export interface TocEntry {
  level: number;
  text: string;
  ordinal: number;
  offset: number;
}

export const useTocStore = defineStore('toc', () => {
  const app = useAppStore();
  const notebook = useNotebookStore();
  const tocOpen = ref(true);
  let initialized = false;

  const tocActive = computed(() =>
    (notebook.snapshot?.config.activeFeatures ?? []).includes('toc')
  );

  const entries = computed<TocEntry[]>(() => {
    if (
      !tocActive.value ||
      notebook.contentView !== 'content' ||
      notebook.openInEdit ||
      !notebook.activePage
    ) {
      return [];
    }
    const features = notebook.snapshot?.config.activeFeatures ?? [];
    const plugins = notebook.snapshot?.config.activePlugins ?? [];
    const root = parseMarkdown(notebook.activePage.body, {
      tables: features.includes('tables'),
      math: features.includes('math'),
      githubMarkdown: plugins.includes('github-markdown')
    });
    return collectHeadings(root)
      .filter((heading) => heading.text !== '')
      .map((heading) => ({ ...heading }));
  });

  const available = computed(
    () =>
      tocActive.value &&
      notebook.contentView === 'content' &&
      !notebook.openInEdit &&
      notebook.activePage !== null &&
      entries.value.length > 0
  );

  const panelVisible = computed(() => available.value && tocOpen.value);

  async function initialize(): Promise<void> {
    if (initialized) return;
    initialized = true;
    try {
      const result = await notebook.call<{ open?: boolean }>('app:get-toc-open', undefined, null);
      if (typeof result.open === 'boolean') tocOpen.value = result.open;
    } catch {
      // default visible when state cannot be loaded
    }
  }

  async function setOpen(open: boolean): Promise<void> {
    tocOpen.value = open;
    try {
      await notebook.call('app:set-toc-open', { open }, null);
    } catch (error) {
      app.showToast(
        error instanceof Error && error.message
          ? error.message
          : 'Could not save Contents visibility',
        { kind: 'error' }
      );
    }
  }

  async function toggle(): Promise<void> {
    await setOpen(!tocOpen.value);
  }

  async function toggleIfAvailable(): Promise<void> {
    if (!available.value) return;
    await toggle();
  }

  function navigate(ordinal: number): void {
    if (typeof document === 'undefined') return;
    const heading = document.querySelector<HTMLElement>(
      `.cp-read-view [data-heading-ordinal="${ordinal}"]`
    );
    if (!heading) return;
    heading.scrollIntoView?.({ block: 'start' });
    heading.focus();
  }

  return {
    tocOpen,
    entries,
    available,
    panelVisible,
    initialize,
    setOpen,
    toggle,
    toggleIfAvailable,
    navigate
  };
});
