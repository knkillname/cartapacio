<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { CAPABILITIES, SHELL_PLUGINS } from '@core/features/index';
import {
  DEFAULT_TRASH_RETENTION_TOKEN,
  TRASH_RETENTION_TOKENS,
  isTrashRetentionToken,
  type TrashRetentionToken
} from '@core/storage/index';
import { tf, t } from '../i18n';
import { useNotebookStore } from '../stores/notebook';
import { useSettingsStore } from '../stores/settings';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import SwitchRow from './SwitchRow.vue';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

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
const accessKeys = computed(() =>
  useSurfaceAccessKeys([
    t('Journal Folder'),
    t('Choose Journal Folder'),
    t('Clear'),
    t('Page Template'),
    t('Choose Page Template'),
    t('Clear Page Template'),
    t('Add Ignored Folder'),
    t('Add Ignored Folder'),
    t('Close'),
    ...CAPABILITIES.flatMap((descriptor) => [t(descriptor.label), t('Use Global Default')]),
    ...notebookPlugins.value.flatMap((descriptor) => [
      t(descriptor.label),
      t('Use Global Default')
    ]),
    t('Automatic Trash Emptying'),
    t('Empty Trash after')
  ])
);
const pluginKeyOffset = computed(() => 9 + CAPABILITIES.length * 2);
const retentionKeyOffset = computed(() => pluginKeyOffset.value + notebookPlugins.value.length * 2);
const retentionSwitchKey = computed(() => accessKeys.value[retentionKeyOffset.value] ?? null);
const retentionSelectKey = computed(() => accessKeys.value[retentionKeyOffset.value + 1] ?? null);
const trashRetention = computed<TrashRetentionToken | null>(() => {
  const value = config.value?.trashRetention;
  return isTrashRetentionToken(value) ? value : null;
});

function retentionLabel(token: TrashRetentionToken): string {
  switch (token) {
    case '1h':
      return t('1 hour');
    case '1d':
      return t('1 day');
    case '3d':
      return t('3 days');
    case '7d':
      return t('7 days');
    case '14d':
      return t('14 days');
    case '30d':
      return t('30 days');
  }
}

async function setTrashAutoEmpty(enabled: boolean): Promise<void> {
  await settings.updateConfig({
    kind: 'set-trash-retention',
    retention: enabled ? (trashRetention.value ?? DEFAULT_TRASH_RETENTION_TOKEN) : null
  });
  revision.value += 1;
}

async function selectTrashRetention(event: Event): Promise<void> {
  const value = (event.target as HTMLSelectElement).value;
  if (!isTrashRetentionToken(value)) return;
  await settings.updateConfig({ kind: 'set-trash-retention', retention: value });
  revision.value += 1;
}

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
        <label class="cp-field-label" for="settings-journal-folder">
          <MnemonicLabel :label="t('Journal Folder')" :mnemonic="accessKeys[0] ?? null" />
        </label>
        <div class="cp-settings-action-row">
          <input
            id="settings-journal-folder"
            v-model="journalDraft"
            class="cp-input"
            type="text"
            list="settings-journal-choices"
            :disabled="settings.saving"
            :data-access-key="accessKeys[0] ?? undefined"
            :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
            @change="commitJournal()"
            @keydown.enter.prevent="commitJournal()"
          />
          <button
            type="button"
            class="cp-button"
            :disabled="settings.saving"
            :title="t('Choose Journal Folder')"
            :data-access-key="accessKeys[1] ?? undefined"
            :aria-keyshortcuts="accessKeys[1] ? `Alt+${accessKeys[1]}` : undefined"
            @click="chooser = chooser === 'journal' ? null : 'journal'"
          >
            <MnemonicLabel :label="t('Choose Journal Folder')" :mnemonic="accessKeys[1] ?? null" />
          </button>
          <button
            type="button"
            class="cp-button"
            :disabled="settings.saving"
            :data-access-key="accessKeys[2] ?? undefined"
            :aria-keyshortcuts="accessKeys[2] ? `Alt+${accessKeys[2]}` : undefined"
            @click="clearJournal()"
          >
            <MnemonicLabel :label="t('Clear')" :mnemonic="accessKeys[2] ?? null" />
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
        <label class="cp-field-label" for="settings-page-template">
          <MnemonicLabel :label="t('Page Template')" :mnemonic="accessKeys[3] ?? null" />
        </label>
        <div class="cp-settings-action-row">
          <input
            id="settings-page-template"
            v-model="templateDraft"
            class="cp-input"
            type="text"
            list="settings-template-choices"
            :disabled="settings.saving"
            :data-access-key="accessKeys[3] ?? undefined"
            :aria-keyshortcuts="accessKeys[3] ? `Alt+${accessKeys[3]}` : undefined"
            @change="commitTemplate()"
            @keydown.enter.prevent="commitTemplate()"
          />
          <button
            type="button"
            class="cp-button"
            :disabled="settings.saving"
            :title="t('Choose Page Template')"
            :data-access-key="accessKeys[4] ?? undefined"
            :aria-keyshortcuts="accessKeys[4] ? `Alt+${accessKeys[4]}` : undefined"
            @click="chooser = chooser === 'template' ? null : 'template'"
          >
            <MnemonicLabel :label="t('Choose Page Template')" :mnemonic="accessKeys[4] ?? null" />
          </button>
          <button
            type="button"
            class="cp-button"
            :disabled="settings.saving"
            :data-access-key="accessKeys[5] ?? undefined"
            :aria-keyshortcuts="accessKeys[5] ? `Alt+${accessKeys[5]}` : undefined"
            @click="clearTemplate()"
          >
            <MnemonicLabel :label="t('Clear Page Template')" :mnemonic="accessKeys[5] ?? null" />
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
            :data-access-key="accessKeys[6] ?? undefined"
            :aria-keyshortcuts="accessKeys[6] ? `Alt+${accessKeys[6]}` : undefined"
            @keydown.enter.prevent="addIgnored()"
          />
          <button
            type="button"
            class="cp-button"
            :disabled="settings.saving"
            :data-access-key="accessKeys[7] ?? undefined"
            :aria-keyshortcuts="accessKeys[7] ? `Alt+${accessKeys[7]}` : undefined"
            @click="addIgnored()"
          >
            <MnemonicLabel :label="t('Add Ignored Folder')" :mnemonic="accessKeys[7] ?? null" />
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
          v-for="(descriptor, index) in CAPABILITIES"
          :key="`${descriptor.id}-${revision}`"
          class="cp-settings-override"
        >
          <SwitchRow
            :model-value="capabilityEffective(descriptor.id)"
            :label="t(descriptor.label)"
            :description="t(descriptor.description)"
            :disabled="descriptor.availability.kind !== 'available' || settings.saving"
            :mnemonic="accessKeys[9 + index * 2] ?? null"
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
            :data-access-key="accessKeys[10 + index * 2] ?? undefined"
            :aria-keyshortcuts="
              accessKeys[10 + index * 2] ? `Alt+${accessKeys[10 + index * 2]}` : undefined
            "
            @click="resetCapability(descriptor.id)"
          >
            <MnemonicLabel
              :label="t('Use Global Default')"
              :mnemonic="accessKeys[10 + index * 2] ?? null"
            />
          </button>
        </div>
      </section>

      <section class="cp-settings-section" :aria-label="t('Plugins')">
        <h3 class="cp-settings-heading">{{ t('Plugins') }}</h3>
        <p class="cp-row-description">
          {{ t('Override app-wide shell plugins for this notebook') }}
        </p>
        <div
          v-for="(descriptor, index) in notebookPlugins"
          :key="`${descriptor.id}-${revision}`"
          class="cp-settings-override"
        >
          <SwitchRow
            :model-value="pluginEffective(descriptor.id)"
            :label="t(descriptor.label)"
            :description="t(descriptor.description)"
            :disabled="descriptor.availability.kind !== 'available' || settings.saving"
            :mnemonic="accessKeys[pluginKeyOffset + index * 2] ?? null"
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
            :data-access-key="accessKeys[pluginKeyOffset + index * 2 + 1] ?? undefined"
            :aria-keyshortcuts="
              accessKeys[pluginKeyOffset + index * 2 + 1]
                ? `Alt+${accessKeys[pluginKeyOffset + index * 2 + 1]}`
                : undefined
            "
            @click="resetPlugin(descriptor.id)"
          >
            <MnemonicLabel
              :label="t('Use Global Default')"
              :mnemonic="accessKeys[pluginKeyOffset + index * 2 + 1] ?? null"
            />
          </button>
          <div
            v-if="descriptor.id === 'trash' && pluginEffective(descriptor.id)"
            class="cp-settings-trash-retention"
          >
            <SwitchRow
              :model-value="trashRetention !== null"
              :label="t('Automatic Trash Emptying')"
              :description="
                t('Trash entries older than the selected period are permanently deleted')
              "
              :disabled="settings.saving"
              :mnemonic="retentionSwitchKey"
              @update:model-value="setTrashAutoEmpty"
            />
            <div class="cp-settings-action-row">
              <label class="cp-field-label" for="settings-trash-retention">
                <MnemonicLabel :label="t('Empty Trash after')" :mnemonic="retentionSelectKey" />
              </label>
              <select
                id="settings-trash-retention"
                class="cp-input cp-settings-select"
                :value="trashRetention ?? DEFAULT_TRASH_RETENTION_TOKEN"
                :disabled="trashRetention === null || settings.saving"
                :data-access-key="retentionSelectKey ?? undefined"
                :aria-keyshortcuts="retentionSelectKey ? `Alt+${retentionSelectKey}` : undefined"
                @change="selectTrashRetention"
              >
                <option v-for="token in TRASH_RETENTION_TOKENS" :key="token" :value="token">
                  {{ retentionLabel(token) }}
                </option>
              </select>
            </div>
          </div>
        </div>
      </section>

      <p v-if="settings.error" class="cp-field-error" role="alert">{{ settings.error }}</p>
    </div>
    <template #footer>
      <button
        type="button"
        class="cp-button"
        :data-access-key="accessKeys[8] ?? undefined"
        :aria-keyshortcuts="accessKeys[8] ? `Alt+${accessKeys[8]}` : undefined"
        @click="settings.closeNotebookSettings()"
      >
        <MnemonicLabel :label="t('Close')" :mnemonic="accessKeys[8] ?? null" />
      </button>
    </template>
  </ModalDialog>
</template>
