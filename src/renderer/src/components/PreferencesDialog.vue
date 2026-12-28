<script setup lang="ts">
import { computed } from 'vue';
import { CAPABILITIES, SHELL_PLUGINS } from '@core/features/index';
import { COLOR_THEMES, colorThemeLabel, type ColorThemeId } from '@core/theme/themes';
import { t } from '../i18n';
import { useAppStore } from '../stores/app';
import { useSettingsStore } from '../stores/settings';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import SwitchRow from './SwitchRow.vue';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

const app = useAppStore();
const settings = useSettingsStore();

const localizedLabels = computed<Record<ColorThemeId, string>>(() => {
  const map = {} as Record<ColorThemeId, string>;
  for (const id of COLOR_THEMES) map[id] = t(colorThemeLabel(id));
  return map;
});
const orderedThemes = computed(() => {
  const labels = localizedLabels.value;
  return [...COLOR_THEMES].sort((a, b) => labels[a].localeCompare(labels[b]));
});
const globalPlugins = computed(() => SHELL_PLUGINS.filter((plugin) => plugin.scope === 'global'));
const accessKeys = computed(() =>
  useSurfaceAccessKeys([
    t('Color Theme'),
    ...globalPlugins.value.map((plugin) => t(plugin.label)),
    t('Close')
  ])
);

function pluginValue(id: string, fallback: boolean): boolean {
  const requested = settings.preferences?.requested;
  if (requested && typeof requested[id] === 'boolean') return requested[id];
  return fallback;
}

function togglePlugin(id: string, enabled: boolean): void {
  void settings.setGlobalPlugin(id, enabled);
}

async function onThemeChange(event: Event): Promise<void> {
  const select = event.target as HTMLSelectElement;
  const value = select.value;
  const saved = await settings.setColorTheme(value);
  if (!saved) select.value = app.colorTheme;
}

void CAPABILITIES;
</script>

<template>
  <ModalDialog
    :open="settings.preferencesOpen"
    :title="t('Preferences')"
    @close="settings.closePreferences()"
  >
    <div class="cp-settings-dialog">
      <section class="cp-settings-section">
        <label class="cp-field-label" for="preferences-color-theme">
          <MnemonicLabel :label="t('Color Theme')" :mnemonic="accessKeys[0] ?? null" />
        </label>
        <select
          id="preferences-color-theme"
          class="cp-input cp-settings-select"
          :value="app.colorTheme"
          :disabled="settings.saving"
          :data-access-key="accessKeys[0] ?? undefined"
          :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
          @change="onThemeChange"
        >
          <option v-for="id in orderedThemes" :key="id" :value="id">
            {{ localizedLabels[id] }}
          </option>
        </select>
        <p class="cp-row-description">
          {{ t('Named themes also set the application light or dark style') }}
        </p>
      </section>

      <section class="cp-settings-section" :aria-label="t('Plugins')">
        <h3 class="cp-settings-heading">{{ t('Plugins') }}</h3>
        <p class="cp-row-description">{{ t('App-wide shell plugins apply to every notebook') }}</p>
        <div v-for="(plugin, index) in globalPlugins" :key="plugin.id" class="cp-settings-row">
          <SwitchRow
            :model-value="pluginValue(plugin.id, plugin.defaultEnabled)"
            :label="t(plugin.label)"
            :description="t(plugin.description)"
            :disabled="plugin.availability.kind !== 'available' || settings.saving"
            :mnemonic="accessKeys[index + 1] ?? null"
            @update:model-value="(value) => togglePlugin(plugin.id, value)"
          />
          <p v-if="plugin.availability.kind !== 'available'" class="cp-row-description">
            {{ plugin.availability.reason }}
          </p>
        </div>
      </section>

      <p v-if="settings.error" class="cp-field-error" role="alert">{{ settings.error }}</p>
    </div>
    <template #footer>
      <button
        type="button"
        class="cp-button"
        :data-access-key="accessKeys[globalPlugins.length + 1] ?? undefined"
        :aria-keyshortcuts="
          accessKeys[globalPlugins.length + 1]
            ? `Alt+${accessKeys[globalPlugins.length + 1]}`
            : undefined
        "
        @click="settings.closePreferences()"
      >
        <MnemonicLabel
          :label="t('Close')"
          :mnemonic="accessKeys[globalPlugins.length + 1] ?? null"
        />
      </button>
    </template>
  </ModalDialog>
</template>
