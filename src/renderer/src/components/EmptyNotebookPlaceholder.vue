<script setup lang="ts">
defineEmits<{ create: [] }>();
</script>

<template>
  <section class="cp-placeholder cp-status-page">
    <div class="cp-status-symbolic" aria-hidden="true">▤</div>
    <h2>No pages yet</h2>
    <p class="cp-row-description">Create your first page in this notebook.</p>
    <div class="cp-placeholder-actions">
      <button type="button" class="cp-button cp-button--suggested" @click="$emit('create')">
        New Page
      </button>
    </div>
  </section>
</template>
