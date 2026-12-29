<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  applySyntaxTokens,
  highlightCode,
  isSupportedLanguage,
  nodeText
} from '@core/document/index';
import type { LinkResolution } from '@core/links/index';
import type { MdNode, ReadContext } from '../read/types';
import { t, tf } from '../i18n';
import Icon, { type IconName } from './Icon.vue';
import MathNode from './MathNode.vue';
import MermaidNode from './MermaidNode.vue';

defineOptions({ name: 'MarkdownNode' });

const props = defineProps<{
  node: MdNode;
  ctx: ReadContext;
}>();

const imageFailed = ref(false);

const codeSegments = computed(() => {
  if (props.node.type !== 'code') return [];
  const value = props.node.value ?? '';
  const language = props.node.lang ?? null;
  if (!language || !isSupportedLanguage(language)) {
    return [{ text: value, role: null as string | null }];
  }
  return applySyntaxTokens(value, highlightCode(value, language));
});

const isMermaidBlock = computed(
  () =>
    props.node.type === 'code' &&
    props.ctx.mermaidEnabled &&
    (props.node.lang ?? '').trim().toLowerCase() === 'mermaid'
);

const linkState = computed<LinkResolution | undefined>(() => {
  if (props.node.type !== 'link' && props.node.type !== 'image') return undefined;
  return props.ctx.linkStates[props.node.url ?? ''];
});

const linkClass = computed(() =>
  linkState.value?.presentation.kind === 'broken' ? 'cp-link cp-link-broken' : 'cp-link'
);

const linkDescription = computed(() => {
  const destination = props.node.url ?? '';
  const state = linkState.value;
  if (state?.presentation.kind === 'broken') {
    const reason = state.presentation.reason;
    if (reason === 'pending-page' || reason === 'missing-page') {
      return tf('%1$s — Open draft', [destination]);
    }
    if (reason === 'missing-asset') return tf('%1$s — Link target not found', [destination]);
    if (reason === 'ignored') {
      return tf('%1$s — Link target is in an ignored folder', [destination]);
    }
    if (reason === 'escaping') {
      return tf('%1$s — Link target escapes the notebook', [destination]);
    }
    if (reason === 'symlink') return tf('%1$s — Link target is unsafe', [destination]);
    return tf('%1$s — Unsupported link', [destination]);
  }
  return destination;
});

const image = computed(() => {
  if (props.node.type !== 'image') return null;
  const state = linkState.value;
  const alt = props.node.alt ?? nodeText(props.node) ?? '';
  if (!state || state.action.kind !== 'open-asset' || imageFailed.value) return { alt };
  return { src: props.ctx.assetUrl(state.action.relativePath), alt };
});

const SAFE_HTML_TAGS = new Set([
  'details',
  'summary',
  'kbd',
  'mark',
  'sub',
  'sup',
  'br',
  'hr',
  'del',
  's',
  'ins',
  'em',
  'strong',
  'code',
  'p',
  'blockquote'
]);

function safeHtmlTag(tag: string | undefined): string {
  const normalized = (tag ?? '').toLowerCase();
  return SAFE_HTML_TAGS.has(normalized) ? normalized : 'span';
}

function alertTitle(kind: string | undefined): string {
  switch (kind) {
    case 'NOTE':
      return t('Note');
    case 'TIP':
      return t('Tip');
    case 'IMPORTANT':
      return t('Important');
    case 'WARNING':
      return t('Warning');
    case 'CAUTION':
      return t('Caution');
    default:
      return t('Note');
  }
}

function alertIcon(kind: string | undefined): IconName {
  switch (kind) {
    case 'TIP':
      return 'tip';
    case 'IMPORTANT':
      return 'important';
    case 'WARNING':
      return 'warning';
    case 'CAUTION':
      return 'caution';
    default:
      return 'note';
  }
}

function focusElementById(id: string): void {
  if (typeof document === 'undefined') return;
  const element = document.getElementById(id);
  if (!element) return;
  element.scrollIntoView?.({ block: 'start' });
  element.focus();
}

function focusFootnote(number: number): void {
  focusElementById(`footnote-${number}`);
}

function focusFootnoteRef(number: number): void {
  focusElementById(`footnote-ref-${number}-1`);
}

function onLinkClick(event: MouseEvent): void {
  event.preventDefault();
  const destination = props.node.url ?? '';
  const label = nodeText(props.node).trim();
  props.ctx.onLink(destination, label, linkState.value);
}
</script>

<template>
  <template v-if="node.type === 'root'">
    <template v-for="(child, index) in node.children ?? []" :key="index">
      <MarkdownNode :node="child" :ctx="ctx" />
    </template>
  </template>
  <component
    :is="`h${node.depth ?? 1}`"
    v-else-if="node.type === 'heading'"
    class="cp-heading"
    tabindex="-1"
    :data-heading-level="node.depth ?? 1"
    :data-heading-ordinal="node.headingOrdinal"
    :id="node.headingOrdinal !== undefined ? `heading-${node.headingOrdinal}` : undefined"
  >
    <MarkdownNode
      v-for="(child, index) in node.children ?? []"
      :key="index"
      :node="child"
      :ctx="ctx"
    />
  </component>
  <p v-else-if="node.type === 'paragraph'">
    <MarkdownNode
      v-for="(child, index) in node.children ?? []"
      :key="index"
      :node="child"
      :ctx="ctx"
    />
  </p>
  <template v-else-if="node.type === 'text'">{{ node.value ?? '' }}</template>
  <strong v-else-if="node.type === 'strong'">
    <MarkdownNode
      v-for="(child, index) in node.children ?? []"
      :key="index"
      :node="child"
      :ctx="ctx"
    />
  </strong>
  <em v-else-if="node.type === 'emphasis'">
    <MarkdownNode
      v-for="(child, index) in node.children ?? []"
      :key="index"
      :node="child"
      :ctx="ctx"
    />
  </em>
  <del v-else-if="node.type === 'delete'" class="cp-strikethrough">
    <MarkdownNode
      v-for="(child, index) in node.children ?? []"
      :key="index"
      :node="child"
      :ctx="ctx"
    />
  </del>
  <span
    v-else-if="node.type === 'emoji'"
    class="cp-emoji"
    role="img"
    :aria-label="node.shortcode ? `:${node.shortcode}:` : (node.value ?? '')"
    v-text="node.value ?? ''"
  ></span>
  <code v-else-if="node.type === 'inlineCode'" class="cp-inline-code">{{ node.value ?? '' }}</code>
  <MathNode v-else-if="node.type === 'inlineMath'" :tex="node.value ?? ''" :display="false" />
  <MathNode v-else-if="node.type === 'math'" :tex="node.value ?? ''" :display="true" />
  <MermaidNode v-else-if="isMermaidBlock" :source="node.value ?? ''" />
  <pre v-else-if="node.type === 'code'" class="cp-code-block"><code><span
    v-for="(segment, index) in codeSegments"
    :key="index"
    :class="segment.role ? `cp-syntax-${segment.role}` : undefined"
  >{{ segment.text }}</span></code></pre>
  <aside
    v-else-if="node.type === 'githubAlert'"
    class="cp-alert"
    :class="`cp-alert--${(node.alertKind ?? 'NOTE').toLowerCase()}`"
    :data-alert-kind="node.alertKind"
    role="note"
    :aria-label="alertTitle(node.alertKind)"
  >
    <div class="cp-alert-title">
      <Icon :name="alertIcon(node.alertKind)" :size="18" />
      <span>{{ alertTitle(node.alertKind) }}</span>
    </div>
    <div class="cp-alert-body">
      <MarkdownNode
        v-for="(child, index) in node.children ?? []"
        :key="index"
        :node="child"
        :ctx="ctx"
      />
    </div>
  </aside>
  <blockquote v-else-if="node.type === 'blockquote'" class="cp-quote">
    <MarkdownNode
      v-for="(child, index) in node.children ?? []"
      :key="index"
      :node="child"
      :ctx="ctx"
    />
  </blockquote>
  <ol
    v-else-if="node.type === 'list' && node.ordered"
    class="cp-list"
    :start="node.start ?? undefined"
  >
    <MarkdownNode
      v-for="(child, index) in node.children ?? []"
      :key="index"
      :node="child"
      :ctx="ctx"
    />
  </ol>
  <ul v-else-if="node.type === 'list'" class="cp-list">
    <MarkdownNode
      v-for="(child, index) in node.children ?? []"
      :key="index"
      :node="child"
      :ctx="ctx"
    />
  </ul>
  <li
    v-else-if="node.type === 'listItem'"
    class="cp-list-item"
    :class="{ 'cp-task-item': node.checked !== null && node.checked !== undefined }"
  >
    <span
      v-if="node.checked !== null && node.checked !== undefined"
      class="cp-task-marker"
      :class="node.checked ? 'cp-task-marker--done' : 'cp-task-marker--pending'"
      :aria-label="node.checked ? t('Completed task') : t('Pending task')"
      role="img"
      v-text="node.checked ? '☑' : '☒'"
    ></span>
    <div class="cp-list-item-content">
      <MarkdownNode
        v-for="(child, index) in node.children ?? []"
        :key="index"
        :node="child"
        :ctx="ctx"
      />
    </div>
  </li>
  <sup v-else-if="node.type === 'footnoteReference'" class="cp-footnote-ref">
    <button
      type="button"
      class="cp-footnote-link"
      :id="node.footnoteRefId"
      :aria-label="tf('Footnote %1$d', [node.footnoteNumber ?? 0])"
      @click="focusFootnote(node.footnoteNumber ?? 0)"
    >
      {{ node.footnoteNumber ?? 0 }}
    </button>
  </sup>
  <a
    v-else-if="node.type === 'link'"
    :href="node.url ?? undefined"
    :class="linkClass"
    :title="linkDescription"
    :aria-label="`${nodeText(node)} — ${linkDescription}`"
    @click="onLinkClick"
  >
    <MarkdownNode
      v-for="(child, index) in node.children ?? []"
      :key="index"
      :node="child"
      :ctx="ctx"
    />
  </a>
  <template v-else-if="node.type === 'image' && image">
    <img
      v-if="'src' in image && image.src"
      :src="image.src"
      :alt="image.alt"
      class="cp-image"
      loading="lazy"
      @error="imageFailed = true"
    />
    <span v-else class="cp-image-fallback" role="img" :aria-label="image.alt">
      {{ image.alt || t('Image unavailable') }}
    </span>
  </template>
  <hr v-else-if="node.type === 'thematicBreak'" class="cp-rule" />
  <br v-else-if="node.type === 'break'" />
  <template v-else-if="node.type === 'html' || node.type === 'rawHtml'">
    <span class="cp-raw-html">{{ node.value ?? '' }}</span>
  </template>
  <component
    :is="safeHtmlTag(node.tag)"
    v-else-if="node.type === 'safeHtml'"
    class="cp-safe-html"
    :class="`cp-safe-html--${safeHtmlTag(node.tag)}`"
    v-bind="node.attrs?.open ? { open: true } : {}"
  >
    <MarkdownNode
      v-for="(child, index) in node.children ?? []"
      :key="index"
      :node="child"
      :ctx="ctx"
    />
  </component>
  <section
    v-else-if="node.type === 'githubFootnotes'"
    class="cp-footnotes"
    role="doc-endnotes"
    :aria-label="t('Footnotes')"
  >
    <h2 class="cp-footnotes-heading">{{ t('Footnotes') }}</h2>
    <ol class="cp-footnote-list">
      <li
        v-for="definition in node.children ?? []"
        :key="definition.footnoteNumber ?? 0"
        :id="`footnote-${definition.footnoteNumber ?? 0}`"
        class="cp-footnote-item"
        tabindex="-1"
      >
        <MarkdownNode
          v-for="(child, index) in definition.children ?? []"
          :key="index"
          :node="child"
          :ctx="ctx"
        />
        <button
          type="button"
          class="cp-footnote-backref"
          :aria-label="tf('Back to footnote %1$d', [definition.footnoteNumber ?? 0])"
          @click="focusFootnoteRef(definition.footnoteNumber ?? 0)"
        >
          ↩
        </button>
      </li>
    </ol>
  </section>
  <div v-else-if="node.type === 'table'" class="cp-table-wrap">
    <table class="cp-table">
      <thead>
        <tr>
          <th v-for="(cell, index) in node.children?.[0]?.children ?? []" :key="index" scope="col">
            <MarkdownNode
              v-for="(child, childIndex) in cell.children ?? []"
              :key="childIndex"
              :node="child"
              :ctx="ctx"
            />
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, rowIndex) in (node.children ?? []).slice(1)" :key="rowIndex">
          <td v-for="(cell, cellIndex) in row.children ?? []" :key="cellIndex">
            <MarkdownNode
              v-for="(child, childIndex) in cell.children ?? []"
              :key="childIndex"
              :node="child"
              :ctx="ctx"
            />
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <template v-else>
    <MarkdownNode
      v-for="(child, index) in node.children ?? []"
      :key="index"
      :node="child"
      :ctx="ctx"
    />
  </template>
</template>
