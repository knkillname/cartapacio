<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue';
import { useSearchStore } from '../stores/search';
import { t } from '../i18n';
import Icon from './Icon.vue';

const search = useSearchStore();
const input = ref<HTMLInputElement | null>(null);

function focusInput(): void {
  void nextTick(() => {
    input.value?.focus();
    input.value?.select();
  });
}

onMounted(focusInput);
watch(
  () => search.focusRequest,
  () => focusInput()
);

function onInput(event: Event): void {
  search.query = (event.target as HTMLInputElement).value;
}

function clearQuery(): void {
  search.query = '';
  focusInput();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    search.close();
  }
}
</script>

<template>
  <div class="cp-search-bar" role="search" :aria-label="t('Search pages')">
    <span class="cp-search-symbol" aria-hidden="true"><Icon name="search" /></span>
    <input
      ref="input"
      class="cp-search-entry"
      type="search"
      :aria-label="t('Search pages')"
      :placeholder="t('Search pages')"
      :value="search.query"
      @input="onInput"
      @keydown="onKeydown"
    />
    <button
      v-if="search.query !== ''"
      type="button"
      class="cp-icon-button"
      :aria-label="t('Clear search')"
      :title="t('Clear search')"
      @click="clearQuery"
    >
      <Icon name="close" :size="16" />
    </button>
    <button
      type="button"
      class="cp-icon-button"
      :aria-label="t('Close search')"
      :title="t('Close search')"
      @click="search.close()"
    >
      <Icon name="close" :size="16" />
    </button>
  </div>
</template>
