/** Persisted app preferences/state store for the notebook service. */

import { statSync } from 'node:fs';
import { asRelPath } from '../../../core/model/index.js';
import type { AppPreferencesDto } from '../../../core/model/app.js';
import type { AppState } from '../../../core/storage/state.js';
import { loadAppState, serializeAppState } from '../../../core/storage/state.js';
import {
  defaultAppPreferences,
  loadAppPreferences,
  resolveColorTheme,
  serializeAppPreferences,
  type AppPreferences
} from '../../../core/storage/preferences.js';
import { cloneRequestedPreferences, setRequested } from '../../../core/features/index.js';
import { RouterError } from '../ipc/router.js';
import { NodeStorageAdapter } from '../adapters/node-storage.js';
import type { NodePlatformPaths } from '../adapters/platform-paths.js';

/** Reads/writes preferences.conf and state.conf atomically. */
export class AppStateStore {
  readonly preferencesStorage: NodeStorageAdapter;
  readonly stateStorage: NodeStorageAdapter;
  preferences: AppPreferences = defaultAppPreferences();

  constructor(paths: NodePlatformPaths) {
    this.preferencesStorage = new NodeStorageAdapter(paths.rootPath('config'), { create: true });
    this.stateStorage = new NodeStorageAdapter(paths.rootPath('state'), { create: true });
  }

  async init(): Promise<void> {
    const raw = await this.readOptionalText(this.preferencesStorage, asRelPath('preferences.conf'));
    this.preferences = loadAppPreferences(raw);
  }

  async readOptionalText(
    storage: NodeStorageAdapter,
    rel: ReturnType<typeof asRelPath>
  ): Promise<string | null> {
    try {
      const stat = await storage.stat(rel);
      if (!stat || stat.kind !== 'file') return null;
      return await storage.readText(rel);
    } catch {
      return null;
    }
  }

  async readState(): Promise<AppState> {
    const raw = await this.readOptionalText(this.stateStorage, asRelPath('state.conf'));
    return loadAppState(raw, (root) => {
      try {
        const stats = statSync(root);
        return stats.isDirectory() || (stats.isFile() && root.toLowerCase().endsWith('.zip'));
      } catch {
        return false;
      }
    });
  }

  async writeState(state: AppState): Promise<void> {
    await this.stateStorage.writeAtomic(
      asRelPath('state.conf'),
      new TextEncoder().encode(serializeAppState(state)),
      { createParents: true }
    );
  }

  dto(): AppPreferencesDto {
    return {
      colorTheme: this.preferences.colorTheme,
      requested: { ...this.preferences.requested.values }
    };
  }

  async save(input: {
    colorTheme?: string;
    requested?: Record<string, unknown>;
  }): Promise<AppPreferencesDto> {
    const next: AppPreferences = {
      colorTheme: this.preferences.colorTheme,
      requested: cloneRequestedPreferences(this.preferences.requested)
    };
    if (input.colorTheme !== undefined) {
      const resolved = resolveColorTheme(input.colorTheme);
      if (resolved === null) throw new RouterError('unsupported', 'Unknown color theme');
      next.colorTheme = resolved;
    }
    if (input.requested) {
      for (const [id, value] of Object.entries(input.requested)) {
        if (typeof value === 'boolean') setRequested(next.requested, id, value);
      }
    }
    await this.preferencesStorage.writeAtomic(
      asRelPath('preferences.conf'),
      new TextEncoder().encode(serializeAppPreferences(next)),
      { createParents: true }
    );
    this.preferences = next;
    return this.dto();
  }
}
