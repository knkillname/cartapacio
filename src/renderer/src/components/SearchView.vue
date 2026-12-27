<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { SearchResultDto } from '@core/model/app';
import { useSearchStore } from '../stores/search';

const search = useSearchStore();
const activeIndex = ref(0);
const listElement = ref<HTMLElement | null>(null);

const term = computed(() => search.query.trim());
const showGuide = computed(() => term.value === '');
const showSearching = computed(
  () => !showGuide.value && search.results.length === 0 && search.busy
);
const showNoResults = computed(
  () => !showGuide.value && search.results.length === 0 && !search.busy && search.done
);

watch(
  () => search.results.length,
  (length) => {
    if (length === 0) activeIndex.value = 0;
    else if (activeIndex.value >= length) activeIndex.value = length - 1;
  }
);

function resultLabel(result: SearchResultDto): string {
  return [result.title, String(result.relativePath), result.snippet].filter(Boolean).join(', ');
}

function focusOption(index: number): void {
  const count = search.results.length;
  if (count === 0) return;
  const target = ((index % count) + count) % count;
  activeIndex.value = target;
  void nextTick(() => {
    const element = document.querySelector<HTMLElement>(`[data-search-option="${target}"]`);
    element?.focus();
  });
}

function onOptionKeydown(event: KeyboardEvent, index: number): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    focusOption(index + 1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    focusOption(index - 1);
  } else if (event.key === 'Home') {
    event.preventDefault();
    focusOption(0);
  } else if (event.key === 'End') {
    event.preventDefault();
    focusOption(search.results.length - 1);
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    const result = search.results[index];
    if (result) void search.activate(result);
  }
}
</script>

<template>
  <section v-if="showGuide" class="cp-placeholder cp-status-page" aria-label="Search">
    <span class="cp-status-symbolic" aria-hidden="true">⌕</span>
    <h2>Search Pages</h2>
    <p class="cp-row-description">
      Search page titles and content across this notebook. Results update as you type.
    </p>
  </section>
  <section v-else-if="showSearching" class="cp-placeholder cp-status-page" aria-label="Searching">
    <span class="cp-status-symbolic" aria-hidden="true">⌕</span>
    <h2>Searching…</h2>
    <p class="cp-row-description" role="status">Looking for matching pages…</p>
  </section>
  <section v-else-if="showNoResults" class="cp-placeholder cp-status-page" aria-label="No Results">
    <span class="cp-status-symbolic" aria-hidden="true">∅</span>
    <h2>No Results</h2>
    <p class="cp-row-description">
      No pages match your search. Try a different word or check the spelling.
    </p>
  </section>
  <section v-else class="cp-search-results-view" aria-label="Search results">
    <p v-if="search.busy" class="cp-row-description cp-search-status" role="status">Searching…</p>
    <ul ref="listElement" class="cp-search-results" role="listbox" aria-label="Search results">
      <li
        v-for="(result, index) in search.results"
        :key="`${result.basePath}|${result.contentPath}`"
        class="cp-search-result"
        role="option"
        tabindex="0"
        :data-search-option="index"
        :aria-label="resultLabel(result)"
        :aria-selected="index === activeIndex ? 'true' : 'false'"
        @focus="activeIndex = index"
        @click="search.activate(result)"
        @keydown="onOptionKeydown($event, index)"
      >
        <span class="cp-search-result-title">{{ result.title }}</span>
        <span class="cp-search-result-path">{{ result.relativePath }}</span>
        <span v-if="result.snippet" class="cp-search-result-snippet">{{ result.snippet }}</span>
      </li>
    </ul>
  </section>
</template>
