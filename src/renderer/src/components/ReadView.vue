<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { extractLinks, parseMarkdown } from '@core/document/index';
import type { LinkResolution } from '@core/links/index';
import MarkdownNode from './MarkdownNode.vue';
import type { MdNode, ReadContext } from '../read/types';
import { t } from '../i18n';
import { useNotebookStore } from '../stores/notebook';

const props = defineProps<{
  body: string;
  contentPath: string;
}>();

const store = useNotebookStore();
const linkStates = ref<Record<string, LinkResolution>>({});
function annotateHeadings(node: MdNode, state: { ordinal: number }): MdNode {
  const children = node.children?.map((child) => annotateHeadings(child, state));
  if (node.type === 'heading') {
    const ordinal = state.ordinal;
    state.ordinal += 1;
    return { ...node, headingOrdinal: ordinal, ...(children ? { children } : {}) };
  }
  return children ? { ...node, children } : node;
}

const root = computed(() => {
  const features = store.snapshot?.config.activeFeatures ?? [];
  const parsed = parseMarkdown(props.body, {
    tables: features.includes('tables'),
    math: features.includes('math')
  }) as unknown as MdNode;
  return annotateHeadings(parsed, { ordinal: 0 });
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
  assetUrl: (relativePath) => store.assetUrl(relativePath),
  mermaidEnabled: (store.snapshot?.config.activeFeatures ?? []).includes('mermaid')
}));
</script>

<template>
  <article class="cp-read-view" role="document" :aria-label="t('Page content')">
    <MarkdownNode :node="root" :ctx="context" />
  </article>
</template>
