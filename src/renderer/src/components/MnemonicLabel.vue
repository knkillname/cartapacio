<script setup lang="ts">
import { computed } from 'vue';
import { mnemonicParts } from '../composables/useAccessKeys';

const props = defineProps<{
  label: string;
  mnemonic?: string | null;
}>();

const parts = computed(() => mnemonicParts(props.label, props.mnemonic));
</script>

<template>
  <span class="cp-mnemonic-label">
    <template v-if="parts.match">
      {{ parts.before }}<u class="cp-mnemonic">{{ parts.match }}</u
      >{{ parts.after }}
    </template>
    <template v-else>{{ parts.before }}</template>
  </span>
</template>
