<script setup lang="ts">
import { computed } from 'vue';
import type { PageDto } from '@core/model/app';
import { t } from '../i18n';
import { useNotebookStore } from '../stores/notebook';

const notebook = useNotebookStore();

function findTrail(
  nodes: readonly PageDto[],
  basePath: string,
  trail: PageDto[] = []
): PageDto[] | null {
  for (const node of nodes) {
    const next = [...trail, node];
    if (node.basePath === basePath) return next;
    const found = findTrail(node.subpages, basePath, next);
    if (found) return found;
  }
  return null;
}

const trail = computed<PageDto[]>(() => {
  const basePath = notebook.activeBasePath;
  if (!basePath) return [];
  return findTrail(notebook.snapshot?.pages ?? [], basePath) ?? [];
});

function openAncestor(node: PageDto): void {
  void notebook.openBasePath(node);
}
</script>

<template>
  <nav v-if="trail.length > 0" class="cp-breadcrumb-nav" :aria-label="t('Page breadcrumbs')">
    <ol class="cp-breadcrumb-list">
      <li v-for="(crumb, index) in trail" :key="crumb.basePath" class="cp-breadcrumb-item">
        <button
          v-if="index < trail.length - 1"
          type="button"
          class="cp-breadcrumb-link"
          :title="crumb.title"
          @click="openAncestor(crumb)"
        >
          {{ crumb.title }}
        </button>
        <span v-else class="cp-breadcrumb-current" aria-current="page">{{ crumb.title }}</span>
      </li>
    </ol>
  </nav>
</template>
