<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { tf } from '../i18n';
import { mathCacheKey, renderMath } from '../read/math';
import { useAppStore } from '../stores/app';

const props = defineProps<{
  tex: string;
  display: boolean;
}>();

const app = useAppStore();
const container = ref<HTMLElement | null>(null);
const revision = ref(0);
let observer: MutationObserver | null = null;

function readCssVar(name: string): string {
  if (typeof document === 'undefined') return '';
  const inline = document.documentElement.style.getPropertyValue(name).trim();
  if (inline !== '') return inline;
  try {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  } catch {
    return '';
  }
}

function onResize(): void {
  revision.value += 1;
}

const state = computed(() => {
  void app.colorTheme;
  void app.appearance.dark;
  void app.appearance.highContrast;
  void app.appearance.textScale;
  void revision.value;
  const color = readCssVar('--cp-ink') || (app.appearance.dark ? '#f6f5f4' : '#202020');
  const bodyPx =
    Number.parseFloat(readCssVar('--cp-body-size')) || 16 * (app.appearance.textScale || 1);
  const fontSize = Math.round(bodyPx * (props.display ? 1.15 : 1) * 100) / 100;
  const scale =
    typeof window !== 'undefined' && window.devicePixelRatio
      ? Math.round(window.devicePixelRatio * 100) / 100
      : 1;
  return {
    color,
    fontSize,
    scale,
    key: mathCacheKey(props.tex, props.display, color, fontSize, scale)
  };
});

const result = computed(() => {
  const current = state.value;
  return renderMath(props.tex, props.display, current.color, current.fontSize, current.scale);
});

const formulaText = computed(() => (props.display ? `$$${props.tex}$$` : `$${props.tex}$`));
const notice = computed(() =>
  props.display
    ? tf('$$%1$s$$ — Formula could not be rendered', [props.tex])
    : tf('$%1$s$ — Formula could not be rendered', [props.tex])
);

function paint(): void {
  if (!container.value || !result.value.html) return;
  if (container.value.innerHTML !== result.value.html) {
    container.value.innerHTML = result.value.html;
  }
}

watch(result, () => {
  void nextTick(paint);
});

onMounted(() => {
  paint();
  if (typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(() => {
      revision.value += 1;
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-theme', 'data-polarity', 'data-high-contrast']
    });
  }
  if (typeof window !== 'undefined') window.addEventListener('resize', onResize);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
  if (typeof window !== 'undefined') window.removeEventListener('resize', onResize);
});
</script>

<template>
  <component
    :is="display ? 'div' : 'span'"
    v-if="result.html"
    ref="container"
    class="cp-math"
    :class="display ? 'cp-math-display' : 'cp-math-inline'"
    role="math"
    :aria-label="tex"
    :data-math-key="state.key"
    :style="{ fontSize: `${state.fontSize}px` }"
  ></component>
  <component
    :is="display ? 'div' : 'span'"
    v-else
    class="cp-math-fallback"
    :class="display ? 'cp-math-fallback--block' : 'cp-math-fallback--inline'"
    role="math"
    :aria-label="tex"
  >
    <span class="cp-math-source">{{ formulaText }}</span>
    <span class="cp-math-notice">{{ notice }}</span>
  </component>
</template>
