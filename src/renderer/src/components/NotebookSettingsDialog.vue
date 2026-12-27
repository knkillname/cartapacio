<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { CAPABILITIES, SHELL_PLUGINS } from '@core/features/index';
import { tf, t } from '../i18n';
import { useNotebookStore } from '../stores/notebook';
import { useSettingsStore } from '../stores/settings';
import ModalDialog from './ModalDialog.vue';
import SwitchRow from './SwitchRow.vue';

const notebook = useNotebookStore();
const settings = useSettingsStore();

const snapshot = computed(() => notebook.snapshot);
const config = computed(() => snapshot.value?.config ?? null);
const journalDraft = ref('');
const templateDraft = ref('');
const ignoredDraft = ref('');
const chooser = ref<'journal' | 'template' | null>(null);
const revision = ref(0);

const notebookPlugins = computed(() =>
  SHELL_PLUGINS.filter((plugin) => plugin.scope === 'notebook')
);

function flattenPages(nodes = snapshot.value?.pages ?? []): {
  basePath: string;
  contentPath: string;
  hasContentFile: boolean;
  pending: boolean;
}[] {
  const result: {
    basePath: string;
    contentPath: string;
    hasContentFile: boolean;
    pending: boolean;
  }[] = [];
  const walk = (list: typeof nodes): void => {
    for (const page of list) {
      result.push({
        basePath: String(page.basePath),
        contentPath: String(page.contentPath),
        hasContentFile: page.hasContentFile,
        pending: page.pending
      });
      walk(page.subpages);
    }
  };
  walk(nodes);
  return result;
}

const folders = computed(() => {
  const set = new Set<string>();
  for (const page of flattenPages()) {
    const segments = page.basePath.split('/');
    let current = '';
    for (const segment of segments) {
      current = current === '' ? segment : `${current}/${segment}`;
      set.add(current);
    }
  }
  for (const folder of config.value?.ignoredFolders ?? []) set.add(folder);
  if (config.value?.journalFolder) set.add(config.value.journalFolder);
  return [...set].sort((a, b) => a.localeCompare(b));
});

const templateCandidates = computed(() =>
  flattenPages()
    .filter((page) => page.hasContentFile)
    .map((page) => page.contentPath)
    .sort((a, b) => a.localeCompare(b))
);

const ignoredCandidates = computed(() =>
  folders.value.filter((folder) => !(config.value?.ignoredFolders ?? []).includes(folder))
);

function syncDrafts(): void {
  journalDraft.value = config.value?.journalFolder ?? 'Journal';
  templateDraft.value = config.value?.pageTemplate ?? '';
  ignoredDraft.value = '';
}

watch(
  () => settings.notebookSettingsOpen,
  (open) => {
    if (open) {
      chooser.value = null;
      syncDrafts();
    }
  }
);
watch(
  () => [config.value?.journalFolder, config.value?.ignoredFolders, config.value?.pageTemplate],
  () => {
    if (settings.notebookSettingsOpen) {
      journalDraft.value = config.value?.journalFolder ?? 'Journal';
      templateDraft.value = config.value?.pageTemplate ?? '';
    }
  }
);

async function commitJournal(value?: string): Promise<void> {
  const path = (value ?? journalDraft.value).trim();
  if (path === '') return;
  const ok = await settings.updateConfig({ kind: 'set-journal-folder', path });
  revision.value += 1;
  chooser.value = null;
  if (ok) journalDraft.value = config.value?.journalFolder ?? 'Journal';
  else journalDraft.value = config.value?.journalFolder ?? 'Journal';
}

async function clearJournal(): Promise<void> {
  await settings.updateConfig({ kind: 'set-journal-folder', path: null });
  revision.value += 1;
  journalDraft.value = config.value?.journalFolder ?? 'Journal';
  chooser.value = null;
}

async function commitTemplate(value?: string): Promise<void> {
  const path = (value ?? templateDraft.value).trim();
  if (path === '') return;
  const ok = await settings.updateConfig({ kind: 'set-page-template', path });
  revision.value += 1;
  chooser.value = null;
  templateDraft.value = ok
    ? (config.value?.pageTemplate ?? '')
    : (config.value?.pageTemplate ?? '');
}

async function clearTemplate(): Promise<void> {
  await settings.updateConfig({ kind: 'set-page-template', path: null });
  revision.value += 1;
  templateDraft.value = config.value?.pageTemplate ?? '';
  chooser.value = null;
}

async function addIgnored(value?: string): Promise<void> {
  const path = (value ?? ignoredDraft.value).trim();
  if (path === '') return;
  const ok = await settings.updateConfig({ kind: 'add-ignored-folder', path });
  revision.value += 1;
  ignoredDraft.value = '';
  if (!ok) ignoredDraft.value = path;
}

async function removeIgnored(folder: string): Promise<void> {
  await settings.updateConfig({ kind: 'remove-ignored-folder', path: folder });
  revision.value += 1;
}

function capabilityEffective(id: string): boolean {
  return (config.value?.activeFeatures ?? []).includes(id);
}

function pluginEffective(id: string): boolean {
  return (config.value?.activePlugins ?? []).includes(id);
}

function hasCapabilityOverride(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(config.value?.capabilityOverrides ?? {}, id);
}

function hasPluginOverride(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(config.value?.pluginOverrides ?? {}, id);
}

async function setCapability(id: string, enabled: boolean): Promise<void> {
  const ok = await settings.updateConfig({ kind: 'set-capability-override', id, enabled });
  if (!ok) revision.value += 1;
  else revision.value += 1;
}

async function resetCapability(id: string): Promise<void> {
  const ok = await settings.updateConfig({ kind: 'remove-capability-override', id });
  if (!ok) revision.value += 1;
  else revision.value += 1;
}

async function setPlugin(id: string, enabled: boolean): Promise<void> {
  await settings.updateConfig({ kind: 'set-plugin-override', id, enabled });
  revision.value += 1;
}

async function resetPlugin(id: string): Promise<void> {
  await settings.updateConfig({ kind: 'remove-plugin-override', id });
  revision.value += 1;
}
</script>

<template>
  <ModalDialog
    :open="settings.notebookSettingsOpen"
    :title="t('Notebook Settings')"
    @close="settings.closeNotebookSettings()"
  >
    <div v-if="snapshot && config" class="cp-settings-dialog">
      <p class="cp-row-description">
        {{ t('Own settings saved in this notebook’s cartapacio.toml') }}
      </p>

      <section class="cp-settings-section" :aria-label="t('Journal Folder')">
        <label class="cp-field-label" for="settings-journal-folder">{{
          t('Journal Folder')
        }}</label>
        <div class="cp-settings-action-row">
          <input
            id="settings-journal-folder"
            v-model="journalDraft"
            class="cp-input"
            type="text"
            list="settings-journal-choices"
            :disabled="settings.saving"
            @change="commitJournal()"
            @keydown.enter.prevent="commitJournal()"
          />
          <button
            type="button"
            class="cp-button"
            :disabled="settings.saving"
            :title="t('Choose Journal Folder')"
            @click="chooser = chooser === 'journal' ? null : 'journal'"
          >
            {{ t('Choose Journal Folder') }}
          </button>
          <button
            type="button"
            class="cp-button"
            :disabled="settings.saving"
            @click="clearJournal()"
          >
            {{ t('Clear') }}
          </button>
        </div>
        <datalist id="settings-journal-choices">
          <option v-for="folder in folders" :key="folder" :value="folder"></option>
        </datalist>
        <ul v-if="chooser === 'journal'" class="cp-settings-choices" role="list">
          <li v-for="folder in folders" :key="folder">
            <button type="button" class="cp-settings-choice" @click="commitJournal(folder)">
              {{ folder }}
            </button>
          </li>
        </ul>
      </section>

      <section class="cp-settings-section" :aria-label="t('Page Template')">
        <label class="cp-field-label" for="settings-page-template">{{ t('Page Template') }}</label>
        <div class="cp-settings-action-row">
          <input
            id="settings-page-template"
            v-model="templateDraft"
            class="cp-input"
            type="text"
            list="settings-template-choices"
            :disabled="settings.saving"
            @change="commitTemplate()"
            @keydown.enter.prevent="commitTemplate()"
          />
          <button
            type="button"
            class="cp-button"
            :disabled="settings.saving"
            :title="t('Choose Page Template')"
            @click="chooser = chooser === 'template' ? null : 'template'"
          >
            {{ t('Choose Page Template') }}
          </button>
          <button
            type="button"
            class="cp-button"
            :disabled="settings.saving"
            @click="clearTemplate()"
          >
            {{ t('Clear Page Template') }}
          </button>
        </div>
        <datalist id="settings-template-choices">
          <option v-for="path in templateCandidates" :key="path" :value="path"></option>
        </datalist>
        <ul v-if="chooser === 'template'" class="cp-settings-choices" role="list">
          <li v-for="path in templateCandidates" :key="path">
            <button type="button" class="cp-settings-choice" @click="commitTemplate(path)">
              {{ path }}
            </button>
          </li>
        </ul>
      </section>

      <section class="cp-settings-section" :aria-label="t('Ignored Folders')">
        <h3 class="cp-settings-heading">{{ t('Ignored Folders') }}</h3>
        <ul v-if="config.ignoredFolders.length > 0" class="cp-settings-list" role="list">
          <li v-for="folder in config.ignoredFolders" :key="folder" class="cp-settings-list-row">
            <span>{{ folder }}</span>
            <button
              type="button"
              class="cp-button cp-button--flat"
              :disabled="settings.saving"
              :aria-label="tf('Remove %1$s from Ignored Folders', [folder])"
              @click="removeIgnored(folder)"
            >
              {{ t('Remove') }}
            </button>
          </li>
        </ul>
        <div class="cp-settings-action-row">
          <input
            id="settings-ignored-folder"
            v-model="ignoredDraft"
            class="cp-input"
            type="text"
            list="settings-ignored-choices"
            :aria-label="t('Add Ignored Folder')"
            :disabled="settings.saving"
            @keydown.enter.prevent="addIgnored()"
          />
          <button type="button" class="cp-button" :disabled="settings.saving" @click="addIgnored()">
            {{ t('Add Ignored Folder') }}
          </button>
        </div>
        <datalist id="settings-ignored-choices">
          <option v-for="folder in ignoredCandidates" :key="folder" :value="folder"></option>
        </datalist>
      </section>

      <section class="cp-settings-section" :aria-label="t('Capabilities')">
        <h3 class="cp-settings-heading">{{ t('Capabilities') }}</h3>
        <p class="cp-row-description">
          {{ t('Override app-wide Markdown capabilities for this notebook') }}
        </p>
        <div
          v-for="descriptor in CAPABILITIES"
          :key="`${descriptor.id}-${revision}`"
          class="cp-settings-override"
        >
          <SwitchRow
            :model-value="capabilityEffective(descriptor.id)"
            :label="t(descriptor.label)"
            :description="t(descriptor.description)"
            :disabled="descriptor.availability.kind !== 'available' || settings.saving"
            @update:model-value="(value) => setCapability(descriptor.id, value)"
          />
          <p v-if="descriptor.availability.kind !== 'available'" class="cp-row-description">
            {{ descriptor.availability.reason }}
          </p>
          <p v-if="!hasCapabilityOverride(descriptor.id)" class="cp-row-description">
            {{ tf('%1$s — Inherits Global Default', [t(descriptor.label)]) }}
          </p>
          <button
            v-if="hasCapabilityOverride(descriptor.id)"
            type="button"
            class="cp-button cp-button--flat cp-settings-reset"
            :disabled="settings.saving"
            :aria-label="tf('Use Global Default for %1$s', [t(descriptor.label)])"
            :title="tf('Use Global Default for %1$s', [t(descriptor.label)])"
            @click="resetCapability(descriptor.id)"
          >
            {{ t('Use Global Default') }}
          </button>
        </div>
      </section>

      <section class="cp-settings-section" :aria-label="t('Plugins')">
        <h3 class="cp-settings-heading">{{ t('Plugins') }}</h3>
        <p class="cp-row-description">
          {{ t('Override app-wide shell plugins for this notebook') }}
        </p>
        <div
          v-for="descriptor in notebookPlugins"
          :key="`${descriptor.id}-${revision}`"
          class="cp-settings-override"
        >
          <SwitchRow
            :model-value="pluginEffective(descriptor.id)"
            :label="t(descriptor.label)"
            :description="t(descriptor.description)"
            :disabled="descriptor.availability.kind !== 'available' || settings.saving"
            @update:model-value="(value) => setPlugin(descriptor.id, value)"
          />
          <p v-if="descriptor.availability.kind !== 'available'" class="cp-row-description">
            {{ descriptor.availability.reason }}
          </p>
          <p v-if="!hasPluginOverride(descriptor.id)" class="cp-row-description">
            {{ tf('%1$s — Inherits Global Default', [t(descriptor.label)]) }}
          </p>
          <button
            v-if="hasPluginOverride(descriptor.id)"
            type="button"
            class="cp-button cp-button--flat cp-settings-reset"
            :disabled="settings.saving"
            :aria-label="tf('Use Global Default for %1$s', [t(descriptor.label)])"
            :title="tf('Use Global Default for %1$s', [t(descriptor.label)])"
            @click="resetPlugin(descriptor.id)"
          >
            {{ t('Use Global Default') }}
          </button>
        </div>
      </section>

      <p v-if="settings.error" class="cp-field-error" role="alert">{{ settings.error }}</p>
    </div>
    <template #footer>
      <button type="button" class="cp-button" @click="settings.closeNotebookSettings()">
        {{ t('Close') }}
      </button>
    </template>
  </ModalDialog>
</template>
