<script setup lang="ts">
withDefaults(
  defineProps<{
    kind?: 'info' | 'success' | 'warning' | 'error';
    title?: string;
    message?: string;
  }>(),
  { kind: 'info', title: '', message: '' }
);
</script>

<template>
  <section
    class="cp-banner"
    :class="`cp-banner--${kind}`"
    :role="kind === 'error' || kind === 'warning' ? 'alert' : 'status'"
  >
    <span class="cp-banner-icon" aria-hidden="true">{{ kind === 'error' ? '!' : 'i' }}</span>
    <div class="cp-banner-content">
      <strong v-if="title" class="cp-banner-title">{{ title }}</strong>
      <p v-if="message" class="cp-banner-message">{{ message }}</p>
      <slot />
    </div>
    <div v-if="$slots.actions" class="cp-banner-actions">
      <slot name="actions" />
    </div>
  </section>
</template>
