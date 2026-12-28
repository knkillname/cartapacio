<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import Icon, { type IconName } from './Icon.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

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
const mnemonics = computed(() => useSurfaceAccessKeys(props.items.map((item) => item.label)));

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
    return;
  }
  if (!open.value || !event.altKey || event.ctrlKey || event.metaKey || event.key.length !== 1)
    return;
  const key = event.key.toLocaleLowerCase();
  const index = mnemonics.value.findIndex((mnemonic) => mnemonic === key);
  const item = index >= 0 ? props.items[index] : undefined;
  if (!item || item.disabled) return;
  event.preventDefault();
  choose(item);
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
      <template v-for="(item, index) in props.items" :key="item.id">
        <hr v-if="item.separatorBefore" class="cp-menu-separator" />
        <button
          type="button"
          class="cp-menu-item"
          role="menuitem"
          :disabled="item.disabled"
          :data-access-key="mnemonics[index] ?? undefined"
          :aria-keyshortcuts="mnemonics[index] ? `Alt+${mnemonics[index]}` : undefined"
          @click="choose(item)"
        >
          <MnemonicLabel :label="item.label" :mnemonic="mnemonics[index] ?? null" />
        </button>
      </template>
    </div>
  </div>
</template>
