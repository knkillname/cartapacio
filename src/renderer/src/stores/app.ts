/** App-wide renderer shell state: toasts, modals, appearance, capabilities, spinner. */

import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { SystemAppearance } from '@core/model/types';
import type { CartapacioBridge } from '@core/model/ipc';
import type { ColorThemeId } from '@core/theme/themes';
import { applyThemeToDocument } from '../theme/applyTheme';

export interface ToastItem {
  id: string;
  message: string;
  kind: 'info' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export interface ModalItem {
  id: string;
  title: string;
}

let nextToast = 0;
let nextModal = 0;

export const useAppStore = defineStore('app', () => {
  const toasts = ref<ToastItem[]>([]);
  const modals = ref<ModalItem[]>([]);
  const colorTheme = ref<ColorThemeId>('automatic');
  const appearance = ref<SystemAppearance>({ dark: false, highContrast: false, textScale: 1 });
  const capabilities = ref<Record<string, unknown>>({});
  const spinnerVisible = ref(false);
  const currentModal = computed(() => modals.value.at(-1) ?? null);

  function showToast(
    message: string,
    opts: { kind?: 'info' | 'error'; actionLabel?: string; onAction?: () => void } = {}
  ): string {
    nextToast += 1;
    const id = `toast-${nextToast}`;
    const toast: ToastItem = { id, message, kind: opts.kind ?? 'info' };
    if (opts.actionLabel !== undefined) toast.actionLabel = opts.actionLabel;
    if (opts.onAction !== undefined) toast.onAction = opts.onAction;
    toasts.value.push(toast);
    return id;
  }

  function dismissToast(id: string): void {
    toasts.value = toasts.value.filter((toast) => toast.id !== id);
  }

  function openModal(title: string): string {
    nextModal += 1;
    const id = `modal-${nextModal}`;
    modals.value.push({ id, title });
    return id;
  }

  function closeModal(id?: string): void {
    if (!id) {
      modals.value.pop();
      return;
    }
    modals.value = modals.value.filter((modal) => modal.id !== id);
  }

  function applyCurrentTheme(root?: HTMLElement): void {
    applyThemeToDocument(colorTheme.value, appearance.value, root);
  }

  function setAppearance(next: SystemAppearance): void {
    appearance.value = next;
  }

  function handleAppearanceChanged(next: SystemAppearance): void {
    appearance.value = next;
    applyCurrentTheme();
  }

  function setColorTheme(theme: ColorThemeId): void {
    colorTheme.value = theme;
    applyCurrentTheme();
  }

  async function initializeAppearance(bridge?: CartapacioBridge | null): Promise<void> {
    const api = bridge ?? (typeof window !== 'undefined' ? (window.cartapacio ?? null) : null);
    if (api) {
      try {
        const next = await api.request<SystemAppearance>('app:get-appearance');
        if (next && typeof next === 'object') appearance.value = next;
      } catch {
        // default light appearance remains active
      }
    }
    applyCurrentTheme();
  }

  function setSpinner(visible: boolean): void {
    spinnerVisible.value = visible;
  }

  return {
    toasts,
    modals,
    currentModal,
    colorTheme,
    appearance,
    capabilities,
    spinnerVisible,
    showToast,
    dismissToast,
    openModal,
    closeModal,
    applyCurrentTheme,
    setAppearance,
    handleAppearanceChanged,
    setColorTheme,
    initializeAppearance,
    setSpinner
  };
});
