<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue';
import { locationDisplayLabel } from '@core/notebook/index';
import { t } from '../i18n';
import { useLocationStore } from '../stores/location';

const location = useLocationStore();
const input = ref<HTMLInputElement | null>(null);

function focusInput(): void {
  void nextTick(() => {
    input.value?.focus();
    input.value?.select();
  });
}

onMounted(focusInput);
watch(
  () => location.focusRequest,
  () => focusInput()
);

function onInput(event: Event): void {
  location.updateQuery((event.target as HTMLInputElement).value);
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    location.cancel();
  } else if (event.key === 'ArrowDown') {
    event.preventDefault();
    location.moveSelection(1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    location.moveSelection(-1);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    void location.confirm(location.query);
  }
}
</script>

<template>
  <div class="cp-location-entry">
    <input
      ref="input"
      class="cp-input cp-location-input"
      type="text"
      role="combobox"
      aria-autocomplete="list"
      :aria-label="t('Enter Location')"
      :placeholder="t('Type a page title or path')"
      :aria-expanded="location.suggestions.length > 0"
      :aria-controls="location.suggestions.length > 0 ? 'cp-location-suggestions' : undefined"
      :value="location.query"
      @input="onInput"
      @keydown="onKeydown"
    />
    <ul
      v-if="location.suggestions.length > 0"
      id="cp-location-suggestions"
      class="cp-location-suggestions"
      role="listbox"
      :aria-label="t('Page Suggestions')"
    >
      <li v-for="(target, index) in location.suggestions" :key="target.contentPath">
        <button
          type="button"
          class="cp-location-suggestion"
          role="option"
          :aria-selected="index === location.selectedIndex ? 'true' : 'false'"
          :aria-label="locationDisplayLabel(target)"
          @mousedown.prevent
          @click="location.openTarget(target)"
        >
          <span class="cp-location-suggestion-title">{{ target.title }}</span>
          <span class="cp-location-suggestion-path">{{ target.contentPath }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
