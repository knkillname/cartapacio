<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps<{
  open: boolean;
  title: string;
  description?: string;
}>();

const emit = defineEmits<{ close: [] }>();

const dialog = ref<HTMLElement | null>(null);
let previousFocus: HTMLElement | null = null;

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(): HTMLElement[] {
  if (!dialog.value) return [];
  return Array.from(dialog.value.querySelectorAll<HTMLElement>(FOCUSABLE));
}

function focusInitial(): void {
  const preferred = dialog.value?.querySelector<HTMLElement>('[data-autofocus]');
  const target = preferred ?? focusables()[0] ?? dialog.value;
  target?.focus();
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      void nextTick(focusInitial);
    } else if (previousFocus) {
      const target = previousFocus;
      previousFocus = null;
      target.focus();
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  previousFocus?.focus();
});

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
    return;
  }
  if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.length === 1) {
    const key = event.key.toLocaleLowerCase();
    const target = Array.from(
      dialog.value?.querySelectorAll<HTMLElement>('[data-access-key]') ?? []
    ).find((element) => element.dataset.accessKey?.toLocaleLowerCase() === key);
    if (target && !(target as HTMLButtonElement).disabled) {
      event.preventDefault();
      target.focus();
      return;
    }
  }
  if (event.key !== 'Tab') return;
  const items = focusables();
  if (items.length === 0) {
    event.preventDefault();
    dialog.value?.focus();
    return;
  }
  const current = document.activeElement;
  const first = items[0]!;
  const last = items[items.length - 1]!;
  if (event.shiftKey && (current === first || !dialog.value?.contains(current))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (current === last || !dialog.value?.contains(current))) {
    event.preventDefault();
    first.focus();
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="cp-modal-backdrop" @keydown="onKeydown">
      <div
        ref="dialog"
        class="cp-modal"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        :aria-description="description"
        tabindex="-1"
      >
        <header class="cp-modal-header">
          <h2 class="cp-modal-title">{{ title }}</h2>
        </header>
        <div class="cp-modal-body">
          <slot />
        </div>
        <footer v-if="$slots.footer" class="cp-modal-footer">
          <slot name="footer" />
        </footer>
      </div>
    </div>
  </Teleport>
</template>
