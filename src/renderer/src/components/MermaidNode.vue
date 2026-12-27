<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { t, tf } from '../i18n';
import { diagramType, renderMermaid, type MermaidPalette } from '../read/mermaid';
import { useAppStore } from '../stores/app';

const props = defineProps<{ source: string }>();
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
  const dark = app.appearance.dark;
  const foreground = readCssVar('--cp-ink') || (dark ? '#f6f5f4' : '#202020');
  const background = readCssVar('--cp-page-bg') || (dark ? '#1e1e1e' : '#ffffff');
  const fontFamily = readCssVar('--cp-font-ui') || 'system-ui, sans-serif';
  const bodyPx =
    Number.parseFloat(readCssVar('--cp-body-size')) || 16 * (app.appearance.textScale || 1);
  const fontSize = Math.round(bodyPx * 100) / 100;
  const scale =
    typeof window !== 'undefined' && window.devicePixelRatio
      ? Math.round(window.devicePixelRatio * 100) / 100
      : 1;
  const palette: MermaidPalette = {
    foreground,
    background,
    highContrast: app.appearance.highContrast,
    fontFamily,
    fontSize,
    scale
  };
  return {
    palette,
    key: `${props.source}|${foreground}|${background}|${app.appearance.highContrast ? 'hc' : 'normal'}|${fontFamily}|${fontSize}|${scale}`
  };
});

const result = computed(() => renderMermaid(props.source, state.value.palette));

const accessibleLabel = computed(() => {
  const type = diagramType(props.source);
  return type === '' ? t('Mermaid diagram') : tf('Mermaid diagram: %1$s', [type]);
});

const fencedSource = computed(() => {
  const body = props.source.endsWith('\n') ? props.source.slice(0, -1) : props.source;
  return `\`\`\`mermaid\n${body}\n\`\`\``;
});

function paint(): void {
  if (!container.value || !result.value.diagram) return;
  if (container.value.innerHTML !== result.value.diagram.svg) {
    container.value.innerHTML = result.value.diagram.svg;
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
  <div
    v-if="result.diagram"
    ref="container"
    class="cp-mermaid"
    role="img"
    :aria-label="accessibleLabel"
    :data-mermaid-key="result.key"
  ></div>
  <div v-else class="cp-mermaid-fallback" role="note">
    <pre class="cp-code-block"><code>{{ fencedSource }}</code></pre>
    <p class="cp-mermaid-fallback-notice">{{ t('Diagram could not be rendered') }}</p>
  </div>
</template>
