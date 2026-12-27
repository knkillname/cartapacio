<script setup lang="ts">
import illustration from '../assets/notebook-illustration.svg';

defineEmits<{ open: []; create: [] }>();
</script>

<template>
  <section class="cp-placeholder cp-status-page">
    <img :src="illustration" alt="" class="cp-status-illustration" width="240" />
    <h2>Open a notebook</h2>
    <p class="cp-row-description">
      Choose a folder of Markdown pages or create a new local-first notebook.
    </p>
    <div class="cp-placeholder-actions">
      <button type="button" class="cp-button cp-button--suggested" @click="$emit('open')">
        Open Notebook…
      </button>
      <button type="button" class="cp-button" @click="$emit('create')">New Notebook…</button>
    </div>
  </section>
</template>
