<script setup lang="ts">
import { ref } from 'vue';

const status = ref('Cartapacio');
</script>

<template>
  <main class="shell">
    <h1>{{ status }}</h1>
    <p class="placeholder">Local-first Markdown notebook</p>
  </main>
</template>
