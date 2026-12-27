<script setup lang="ts">
import { t } from '../i18n';
withDefaults(
  defineProps<{
    sidebarCollapsed?: boolean;
    tocOpen?: boolean;
    breadcrumbsOpen?: boolean;
  }>(),
  { sidebarCollapsed: false, tocOpen: false, breadcrumbsOpen: false }
);
</script>

<template>
  <div class="cp-app" :class="{ 'cp-app--sidebar-collapsed': sidebarCollapsed }">
    <header class="cp-header" role="banner">
      <slot name="header" />
    </header>
    <div v-if="$slots.breadcrumbs && breadcrumbsOpen" class="cp-breadcrumbs">
      <slot name="breadcrumbs" />
    </div>
    <div v-if="$slots.banners" class="cp-banners">
      <slot name="banners" />
    </div>
    <div class="cp-workspace">
      <aside
        class="cp-sidebar"
        role="navigation"
        :aria-label="t('Notebook')"
        :hidden="sidebarCollapsed"
      >
        <slot name="sidebar" />
      </aside>
      <main class="cp-content" role="main">
        <div v-if="$slots.search" class="cp-search-region">
          <slot name="search" />
        </div>
        <slot />
      </main>
      <aside v-if="$slots.contents && tocOpen" class="cp-contents" :aria-label="t('Contents')">
        <slot name="contents" />
      </aside>
    </div>
    <slot name="overlays" />
  </div>
</template>
