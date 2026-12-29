<script setup lang="ts">
import type { PageDto } from '@core/model/app';
import { tf } from '../i18n';
import Icon from './Icon.vue';

defineOptions({ name: 'SidebarNode' });

const props = defineProps<{
  node: PageDto;
  activeBasePath: string | null;
  expanded: Set<string>;
  depth?: number;
}>();

const emit = defineEmits<{
  select: [node: PageDto];
  toggle: [basePath: string];
  context: [node: PageDto, event: MouseEvent | KeyboardEvent];
}>();

function toggle(event: Event): void {
  event.stopPropagation();
  emit('toggle', props.node.basePath);
}

function select(): void {
  emit('select', props.node);
}

function onContext(event: MouseEvent | KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
  emit('context', props.node, event);
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
    onContext(event);
  }
}
</script>

<template>
  <li
    class="cp-sidebar-node"
    role="treeitem"
    :aria-expanded="node.subpages.length > 0 ? expanded.has(node.basePath) : undefined"
    :aria-selected="activeBasePath === node.basePath ? 'true' : 'false'"
  >
    <div class="cp-sidebar-row" :style="{ paddingLeft: `${(depth ?? 0) * 16}px` }">
      <button
        v-if="node.subpages.length > 0"
        type="button"
        class="cp-disclosure"
        :aria-label="
          tf(expanded.has(node.basePath) ? 'Collapse %1$s, expanded' : 'Expand %1$s, collapsed', [
            node.title
          ])
        "
        :aria-expanded="expanded.has(node.basePath)"
        :title="
          tf(expanded.has(node.basePath) ? 'Collapse %1$s, expanded' : 'Expand %1$s, collapsed', [
            node.title
          ])
        "
        @click="toggle"
      >
        <Icon :name="expanded.has(node.basePath) ? 'chevron-down' : 'chevron-right'" :size="14" />
      </button>
      <span v-else class="cp-disclosure-spacer" aria-hidden="true"></span>
      <button
        type="button"
        class="cp-page-row"
        :aria-current="activeBasePath === node.basePath ? 'page' : undefined"
        :data-base-path="node.basePath"
        @click="select"
        @contextmenu="onContext"
        @keydown="onKeydown"
      >
        <span aria-hidden="true" class="cp-page-icon">
          <Icon :name="node.pending ? 'circle' : 'document'" :size="16" />
        </span>
        <span class="cp-page-label">{{ node.title }}</span>
      </button>
    </div>
    <ul
      v-if="node.subpages.length > 0 && expanded.has(node.basePath)"
      class="cp-page-list"
      role="group"
    >
      <SidebarNode
        v-for="child in node.subpages"
        :key="child.basePath"
        :node="child"
        :active-base-path="activeBasePath"
        :expanded="expanded"
        :depth="(depth ?? 0) + 1"
        @select="emit('select', $event)"
        @toggle="emit('toggle', $event)"
        @context="(childNode, event) => emit('context', childNode, event)"
      />
    </ul>
  </li>
</template>
