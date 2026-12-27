<script setup lang="ts">
import PopoverMenu, { type MenuItem } from './PopoverMenu.vue';
import { computed } from 'vue';

const props = defineProps<{
  hasNotebook: boolean;
  journalActive: boolean;
}>();

const emit = defineEmits<{ action: [id: string] }>();

const items = computed<MenuItem[]>(() => {
  const list: MenuItem[] = [
    { id: 'open-notebook', label: 'Open Notebook…' },
    { id: 'new-notebook', label: 'New Notebook…' },
    { id: 'recent-notebooks', label: 'Recent Notebooks…' },
    { id: 'trash', label: 'Trash', separatorBefore: true }
  ];
  if (props.journalActive) {
    list.push(
      { id: 'today-journal', label: 'Today’s Journal', separatorBefore: true },
      { id: 'journal-date', label: 'Journal for Date…' }
    );
  }
  list.push(
    {
      id: 'notebook-settings',
      label: 'Notebook Settings',
      disabled: !props.hasNotebook,
      separatorBefore: true
    },
    { id: 'preferences', label: 'Preferences' },
    { id: 'about', label: 'About Cartapacio' }
  );
  return list;
});
</script>

<template>
  <PopoverMenu label="Main Menu" :items="items" icon="☰" @select="emit('action', $event)" />
</template>
