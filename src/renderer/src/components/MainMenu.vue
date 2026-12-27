<script setup lang="ts">
import PopoverMenu, { type MenuItem } from './PopoverMenu.vue';
import { computed } from 'vue';
import { t } from '../i18n';

const props = defineProps<{
  hasNotebook: boolean;
  journalActive: boolean;
}>();

const emit = defineEmits<{ action: [id: string] }>();

const items = computed<MenuItem[]>(() => {
  const list: MenuItem[] = [
    { id: 'open-notebook', label: t('Open Notebook…') },
    { id: 'new-notebook', label: t('New Notebook…') },
    { id: 'recent-notebooks', label: t('Recent Notebooks') },
    { id: 'trash', label: t('Trash'), separatorBefore: true }
  ];
  if (props.journalActive) {
    list.push(
      { id: 'today-journal', label: t('Today’s Journal'), separatorBefore: true },
      { id: 'journal-date', label: t('Journal for Date…') }
    );
  }
  list.push(
    {
      id: 'notebook-settings',
      label: t('Notebook Settings'),
      disabled: !props.hasNotebook,
      separatorBefore: true
    },
    { id: 'preferences', label: t('Preferences') },
    { id: 'about', label: t('About Cartapacio') }
  );
  return list;
});
</script>

<template>
  <PopoverMenu
    :label="t('Main Menu')"
    :items="items"
    icon="menu"
    @select="emit('action', $event)"
  />
</template>
