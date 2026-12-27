<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { extractLinks, parseMarkdown } from '@core/document/index';
import type { LinkResolution } from '@core/links/index';
import MarkdownNode from './MarkdownNode.vue';
import type { MdNode, ReadContext } from '../read/types';
import { useNotebookStore } from '../stores/notebook';

const props = defineProps<{
  body: string;
  contentPath: string;
}>();

const store = useNotebookStore();
const linkStates = ref<Record<string, LinkResolution>>({});
const root = computed(() => {
  const features = store.snapshot?.config.activeFeatures ?? [];
  return parseMarkdown(props.body, {
    tables: features.includes('tables')
  }) as unknown as MdNode;
});

watch(
  root,
  async (tree) => {
    const destinations = [...new Set(extractLinks(tree as never).map((link) => link.destination))];
    if (destinations.length === 0) {
      linkStates.value = {};
      return;
    }
    try {
      linkStates.value = await store.call<Record<string, LinkResolution>>('links:classify', {
        pagePath: props.contentPath,
        destinations
      });
    } catch {
      linkStates.value = {};
    }
  },
  { immediate: true }
);

const context = computed<ReadContext>(() => ({
  workspaceId: store.snapshot?.workspaceId ?? '',
  linkStates: linkStates.value,
  onLink: (destination, label, state) => {
    void store.activateLink(destination, label, state);
  },
  assetUrl: (relativePath) => store.assetUrl(relativePath)
}));
</script>

<template>
  <article class="cp-read-view" role="document" aria-label="Page content">
    <MarkdownNode :node="root" :ctx="context" />
  </article>
</template>
