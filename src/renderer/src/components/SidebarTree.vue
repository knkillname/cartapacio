<script setup lang="ts">
import type { PageDto } from '@core/model/app';
import SidebarNode from './SidebarNode.vue';
import { t } from '../i18n';

defineProps<{
  pages: PageDto[];
  activeBasePath: string | null;
  expanded: Set<string>;
}>();

const emit = defineEmits<{
  select: [node: PageDto];
  toggle: [basePath: string];
  context: [node: PageDto, event: MouseEvent | KeyboardEvent];
}>();
</script>

<template>
  <ul class="cp-page-list cp-page-tree" role="tree" :aria-label="t('Pages')">
    <SidebarNode
      v-for="page in pages"
      :key="page.basePath"
      :node="page"
      :active-base-path="activeBasePath"
      :expanded="expanded"
      :depth="0"
      @select="emit('select', $event)"
      @toggle="emit('toggle', $event)"
      @context="(node, event) => emit('context', node, event)"
    />
  </ul>
</template>
