<script setup lang="ts">
import { t } from '../i18n';
defineEmits<{ create: [] }>();
</script>

<template>
  <section class="cp-placeholder cp-status-page">
    <div class="cp-status-symbolic" aria-hidden="true">▤</div>
    <h2>{{ t('No pages yet') }}</h2>
    <p class="cp-row-description">{{ t('Create your first page in this notebook.') }}</p>
    <div class="cp-placeholder-actions">
      <button type="button" class="cp-button cp-button--suggested" @click="$emit('create')">
        {{ t('New Page') }}
      </button>
    </div>
  </section>
</template>
