<script setup lang="ts">
import { t, tf } from '../i18n';
import { useTocStore } from '../stores/toc';

const toc = useTocStore();
</script>

<template>
  <nav class="cp-toc-panel" :aria-label="t('Contents')">
    <h2 class="cp-toc-title">{{ t('Contents') }}</h2>
    <ul class="cp-toc-list" role="list">
      <li
        v-for="entry in toc.entries"
        :key="entry.ordinal"
        class="cp-toc-item"
        :style="{ paddingLeft: `${(entry.level - 1) * 12}px` }"
      >
        <button
          type="button"
          class="cp-toc-entry"
          :aria-label="tf('%1$s, level %2$d', [entry.text, entry.level])"
          @click="toc.navigate(entry.ordinal)"
        >
          {{ entry.text }}
        </button>
      </li>
    </ul>
  </nav>
</template>
