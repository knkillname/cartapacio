<script setup lang="ts">
import { computed, onMounted } from 'vue';
import AppShell from './components/AppShell.vue';
import ToastHost from './components/ToastHost.vue';
import { useAppStore } from './stores/app';
import { applyThemeToDocument } from './theme/applyTheme';
import type { ColorThemeId } from '@core/theme/themes';
import type { SystemAppearance } from '@core/model/types';
import type { IpcEvent } from '@core/model/ipc';

const app = useAppStore();
const sidebarCollapsed = computed(() => false);

function refreshTheme(): void {
  applyThemeToDocument(app.colorTheme, app.appearance);
}

onMounted(() => {
  refreshTheme();
  const bridge = window.cartapacio;
  if (!bridge) return;
  bridge.appReady();
  void bridge.request<SystemAppearance>('app:get-appearance').then((appearance) => {
    app.setAppearance(appearance);
    refreshTheme();
  });
  void bridge.request<Record<string, unknown>>('app:get-platform-capabilities').then((caps) => {
    app.capabilities = caps;
  });
  bridge.onEvent((event: IpcEvent) => {
    if (event.type === 'appearance:changed' && event.data) {
      app.setAppearance(event.data as SystemAppearance);
      refreshTheme();
    }
  });
});

function setTheme(theme: ColorThemeId): void {
  app.setColorTheme(theme);
  refreshTheme();
}

defineExpose({ setTheme });
</script>

<template>
  <AppShell :sidebar-collapsed="sidebarCollapsed">
    <template #header>
      <h1 class="cp-app-title">Cartapacio</h1>
    </template>
    <template #sidebar>
      <p class="cp-row-description">Notebook</p>
    </template>
    <template #banners />
    <section class="cp-content-body">
      <div class="cp-placeholder">
        <h2>Cartapacio</h2>
        <p class="cp-row-description">Local-first Markdown notebook</p>
      </div>
    </section>
    <template #overlays>
      <ToastHost />
    </template>
  </AppShell>
</template>
