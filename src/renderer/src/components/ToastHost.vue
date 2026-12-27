<script setup lang="ts">
import { useAppStore } from '../stores/app';
import { t } from '../i18n';

const app = useAppStore();
</script>

<template>
  <div class="cp-toast-host" aria-live="polite" aria-atomic="false">
    <div
      v-for="toast in app.toasts"
      :key="toast.id"
      class="cp-toast"
      :class="`cp-toast--${toast.kind}`"
      :role="toast.kind === 'error' ? 'alert' : 'status'"
    >
      <span class="cp-toast-message">{{ toast.message }}</span>
      <button
        v-if="toast.actionLabel"
        type="button"
        class="cp-button cp-button--flat"
        @click="
          toast.onAction?.();
          app.dismissToast(toast.id);
        "
      >
        {{ toast.actionLabel }}
      </button>
      <button
        type="button"
        class="cp-icon-button"
        :aria-label="t('Dismiss notification')"
        @click="app.dismissToast(toast.id)"
      >
        ×
      </button>
    </div>
  </div>
</template>
