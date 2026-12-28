<script setup lang="ts">
import illustration from '../assets/notebook-illustration.svg';
import { t } from '../i18n';

defineEmits<{ open: []; create: [] }>();
</script>

<template>
  <section class="cp-placeholder cp-status-page">
    <img :src="illustration" alt="" class="cp-status-illustration" width="240" />
    <h2>{{ t('Open a notebook') }}</h2>
    <p class="cp-row-description">
      {{ t('Choose a notebook of Markdown pages or create a new local-first notebook') }}
    </p>
    <div class="cp-placeholder-actions">
      <button type="button" class="cp-button cp-button--suggested" @click="$emit('open')">
        {{ t('Open Notebook…') }}
      </button>
      <button type="button" class="cp-button" @click="$emit('create')">
        {{ t('New Notebook…') }}
      </button>
    </div>
  </section>
</template>
