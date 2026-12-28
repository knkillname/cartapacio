<script setup lang="ts">
import type { IconName } from '../Icon.vue';
import Icon from '../Icon.vue';

withDefaults(
  defineProps<{
    title: string;
    description?: string;
    icon?: IconName;
  }>(),
  { description: '', icon: 'tasks' }
);
</script>

<template>
  <div class="cp-productivity-empty" role="status">
    <span class="cp-productivity-empty-icon" aria-hidden="true">
      <Icon :name="icon" :size="36" />
    </span>
    <h4>{{ title }}</h4>
    <p v-if="description" class="cp-row-description">{{ description }}</p>
  </div>
</template>
