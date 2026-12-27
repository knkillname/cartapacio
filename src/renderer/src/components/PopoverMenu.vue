<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import Icon, { type IconName } from './Icon.vue';

export interface MenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  separatorBefore?: boolean;
}

const props = defineProps<{
  label: string;
  items: MenuItem[];
  icon?: IconName;
  align?: 'left' | 'right';
}>();

const emit = defineEmits<{ select: [id: string] }>();
const open = ref(false);
const root = ref<HTMLElement | null>(null);

function toggle(): void {
  open.value = !open.value;
}

function choose(item: MenuItem): void {
  if (item.disabled) return;
  open.value = false;
  emit('select', item.id);
}

function closeOnEscape(event: KeyboardEvent): void {
  if (!open.value) return;
  open.value = false;
  event.stopPropagation();
}

function onDocumentPointer(event: Event): void {
  if (open.value && root.value && !root.value.contains(event.target as Node)) open.value = false;
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && open.value) {
    open.value = false;
    event.stopPropagation();
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointer);
  document.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointer);
  document.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div ref="root" class="cp-menu" @keydown.esc="closeOnEscape">
    <button
      type="button"
      class="cp-icon-button"
      :aria-label="label"
      :title="label"
      aria-haspopup="menu"
      :aria-expanded="open"
      @click="toggle"
    >
      <Icon :name="props.icon ?? 'menu'" />
    </button>
    <div
      v-if="open"
      class="cp-menu-popover"
      :class="{ 'cp-menu-popover--right': props.align === 'right' }"
      role="menu"
      :aria-label="label"
    >
      <template v-for="item in props.items" :key="item.id">
        <hr v-if="item.separatorBefore" class="cp-menu-separator" />
        <button
          type="button"
          class="cp-menu-item"
          role="menuitem"
          :disabled="item.disabled"
          @click="choose(item)"
        >
          {{ item.label }}
        </button>
      </template>
    </div>
  </div>
</template>
