<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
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
const article = ref<HTMLElement | null>(null);
const adaptiveWidth = ref<number | null>(null);
let parentObserver: ResizeObserver | null = null;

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
  const plugins = store.snapshot?.config.activePlugins ?? [];
  const parsed = parseMarkdown(props.body, {
    tables: features.includes('tables'),
    math: features.includes('math'),
    githubMarkdown: plugins.includes('github-markdown')
  }) as unknown as MdNode;
  return annotateHeadings(parsed, { ordinal: 0 });
});

function measureAdaptiveWidth(): void {
  const element = article.value;
  const parent = element?.parentElement;
  if (!element || !parent) {
    adaptiveWidth.value = null;
    return;
  }
  const parentWidth = parent.clientWidth;
  if (parentWidth <= 0) return;
  const measured = Number.parseFloat(
    getComputedStyle(element).getPropertyValue('--cp-read-measure') || ''
  );
  const baseMeasure = Number.isFinite(measured) && measured > 0 ? measured : 600;
  const padding = 56;
  let naturalTableWidth = 0;
  for (const wrap of Array.from(element.querySelectorAll<HTMLElement>('.cp-table-wrap'))) {
    const table = wrap.querySelector<HTMLElement>('table');
    naturalTableWidth = Math.max(
      naturalTableWidth,
      wrap.scrollWidth,
      table?.scrollWidth ?? 0,
      table?.getBoundingClientRect().width ?? 0
    );
  }
  if (naturalTableWidth > baseMeasure + 1) {
    const next = Math.min(
      parentWidth,
      Math.max(baseMeasure + padding, naturalTableWidth + padding)
    );
    if (adaptiveWidth.value !== next) adaptiveWidth.value = next;
  } else if (adaptiveWidth.value !== null) {
    adaptiveWidth.value = null;
  }
}

function scheduleMeasure(): void {
  void nextTick(measureAdaptiveWidth);
}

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

watch(root, scheduleMeasure, { flush: 'post' });

onMounted(() => {
  scheduleMeasure();
  const parent = article.value?.parentElement;
  if (parent && typeof ResizeObserver !== 'undefined') {
    parentObserver = new ResizeObserver(scheduleMeasure);
    parentObserver.observe(parent);
  }
  window.addEventListener('resize', scheduleMeasure);
});

onBeforeUnmount(() => {
  parentObserver?.disconnect();
  parentObserver = null;
  window.removeEventListener('resize', scheduleMeasure);
  adaptiveWidth.value = null;
});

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
  <article
    ref="article"
    class="cp-read-view"
    :class="{ 'cp-read-view--adaptive': adaptiveWidth !== null }"
    :style="adaptiveWidth !== null ? { width: `${adaptiveWidth}px` } : undefined"
    role="document"
    :aria-label="t('Page content')"
  >
    <MarkdownNode :node="root" :ctx="context" />
  </article>
</template>
