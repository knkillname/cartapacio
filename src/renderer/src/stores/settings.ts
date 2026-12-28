/** Renderer settings store: Preferences and Notebook Settings dialogs with live updates. */

import { presentError } from '../errors';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { AppPreferencesDto, NotebookSnapshotDto } from '@core/model/app';
import type { ColorThemeId } from '@core/theme/themes';
import type { ConfigEdit } from '@core/config/edit';
import { useAppStore } from './app';
import { useNotebookStore } from './notebook';

function errorMessage(error: unknown, fallback: string): string {
  return presentError(error, fallback);
}

export const useSettingsStore = defineStore('settings', () => {
  const app = useAppStore();
  const notebook = useNotebookStore();
  const preferences = ref<AppPreferencesDto | null>(null);
  const preferencesOpen = ref(false);
  const notebookSettingsOpen = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);

  async function loadPreferences(): Promise<void> {
    try {
      const loaded = await notebook.call<AppPreferencesDto | null>(
        'preferences:load',
        undefined,
        null
      );
      if (loaded && typeof loaded.colorTheme === 'string') {
        preferences.value = {
          colorTheme: loaded.colorTheme,
          requested:
            loaded.requested && typeof loaded.requested === 'object' ? loaded.requested : {}
        };
      }
    } catch {
      // preferences remain at descriptor defaults
    }
  }

  async function initialize(): Promise<void> {
    await loadPreferences();
    if (preferences.value?.colorTheme) {
      app.setColorTheme(preferences.value.colorTheme as ColorThemeId);
    }
  }

  async function savePreferences(input: {
    colorTheme?: string;
    requested?: Record<string, unknown>;
  }): Promise<boolean> {
    saving.value = true;
    error.value = null;
    try {
      const dto = await notebook.call<AppPreferencesDto>('preferences:save', input, null);
      preferences.value = {
        colorTheme: dto.colorTheme,
        requested: dto.requested && typeof dto.requested === 'object' ? dto.requested : {}
      };
      if (typeof input.colorTheme === 'string') {
        app.setColorTheme(dto.colorTheme as ColorThemeId);
      }
      if (notebook.hasNotebook) await notebook.refresh();
      return true;
    } catch (err) {
      const message = errorMessage(err, 'Could not save preferences');
      error.value = message;
      app.showToast(message, { kind: 'error' });
      await loadPreferences();
      return false;
    } finally {
      saving.value = false;
    }
  }

  async function openPreferences(): Promise<void> {
    error.value = null;
    preferencesOpen.value = true;
    await loadPreferences();
  }

  function closePreferences(): void {
    preferencesOpen.value = false;
    error.value = null;
  }

  async function setColorTheme(theme: string): Promise<boolean> {
    return savePreferences({ colorTheme: theme });
  }

  async function setGlobalPlugin(id: string, enabled: boolean): Promise<boolean> {
    return savePreferences({ requested: { [id]: enabled } });
  }

  async function openNotebookSettings(): Promise<void> {
    if (!notebook.hasNotebook) return;
    error.value = null;
    notebookSettingsOpen.value = true;
    if (!preferences.value) await loadPreferences();
  }

  function closeNotebookSettings(): void {
    notebookSettingsOpen.value = false;
    error.value = null;
  }

  async function updateConfig(edit: ConfigEdit): Promise<boolean> {
    if (!notebook.snapshot) return false;
    saving.value = true;
    error.value = null;
    try {
      const result = await notebook.call<NotebookSnapshotDto & { changed: boolean }>(
        'config:update',
        { edit },
        notebook.snapshot.workspaceId
      );
      notebook.applySnapshot(result);
      return true;
    } catch (err) {
      const message = errorMessage(err, 'Couldn’t save notebook settings');
      error.value = message;
      app.showToast(message, { kind: 'error' });
      return false;
    } finally {
      saving.value = false;
    }
  }

  return {
    preferences,
    preferencesOpen,
    notebookSettingsOpen,
    saving,
    error,
    loadPreferences,
    initialize,
    savePreferences,
    openPreferences,
    closePreferences,
    setColorTheme,
    setGlobalPlugin,
    openNotebookSettings,
    closeNotebookSettings,
    updateConfig
  };
});
