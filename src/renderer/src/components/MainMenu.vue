<script setup lang="ts">
import PopoverMenu, { type MenuItem } from './PopoverMenu.vue';
import { computed } from 'vue';
import { t } from '../i18n';

const props = withDefaults(
  defineProps<{
    hasNotebook: boolean;
    journalActive: boolean;
    trashActive?: boolean;
    productivityActive?: boolean;
  }>(),
  { productivityActive: false, trashActive: false }
);

const emit = defineEmits<{ action: [id: string] }>();

const items = computed<MenuItem[]>(() => {
  const list: MenuItem[] = [
    { id: 'open-notebook', label: t('Open Notebook…') },
    { id: 'new-notebook', label: t('New Notebook…') },
    { id: 'recent-notebooks', label: t('Recent Notebooks') }
  ];
  if (props.hasNotebook && props.trashActive) {
    list.push({ id: 'trash', label: t('Trash'), separatorBefore: true });
  }
  if (props.journalActive) {
    list.push(
      { id: 'today-journal', label: t('Today’s Journal'), separatorBefore: true },
      { id: 'journal-date', label: t('Journal for Date…') }
    );
  }
  if (props.productivityActive) {
    list.push(
      { id: 'productivity', label: t('Productivity'), separatorBefore: true },
      { id: 'capture-idea', label: t('Quick Capture'), disabled: !props.hasNotebook }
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
