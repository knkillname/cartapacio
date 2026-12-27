<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { t } from '../i18n';

export interface ContextMenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  destructive?: boolean;
}

const props = defineProps<{
  open: boolean;
  x: number;
  y: number;
  items: ContextMenuItem[];
}>();

const emit = defineEmits<{ select: [id: string]; close: [] }>();
const menu = ref<HTMLElement | null>(null);

function focusItem(index: number): void {
  if (!menu.value) return;
  const buttons = Array.from(
    menu.value.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])')
  );
  if (buttons.length === 0) return;
  const wrapped = ((index % buttons.length) + buttons.length) % buttons.length;
  buttons[wrapped]?.focus();
}

function onKeydown(event: KeyboardEvent): void {
  if (!props.open) return;
  const buttons = Array.from(
    menu.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []
  );
  const currentIndex = buttons.findIndex((button) => button === document.activeElement);
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
  } else if (event.key === 'ArrowDown') {
    event.preventDefault();
    focusItem(currentIndex + 1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    focusItem(currentIndex - 1);
  } else if (event.key === 'Home') {
    event.preventDefault();
    focusItem(0);
  } else if (event.key === 'End') {
    event.preventDefault();
    focusItem(buttons.length - 1);
  }
}

function onPointerDown(event: Event): void {
  if (props.open && menu.value && !menu.value.contains(event.target as Node)) emit('close');
}

watch(
  () => props.open,
  (open) => {
    if (open) void nextTick(() => focusItem(0));
  },
  { immediate: true }
);

onMounted(() => {
  document.addEventListener('keydown', onKeydown);
  document.addEventListener('pointerdown', onPointerDown);
});
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown);
  document.removeEventListener('pointerdown', onPointerDown);
});

function select(item: ContextMenuItem): void {
  if (item.disabled) return;
  emit('select', item.id);
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="menu"
      class="cp-context-menu"
      role="menu"
      :aria-label="t('Page actions')"
      :style="{ left: `${x}px`, top: `${y}px` }"
    >
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        role="menuitem"
        class="cp-menu-item"
        :class="{ 'cp-menu-item--destructive': item.destructive }"
        :disabled="item.disabled"
        @click="select(item)"
      >
        {{ item.label }}
      </button>
    </div>
  </Teleport>
</template>
