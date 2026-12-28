/** Effective per-notebook settings resolved from app preferences and notebook config. */

import type { NotebookConfig } from '../config/toml.js';
import { DEFAULT_JOURNAL_FOLDER } from '../config/toml.js';
import type { RelPath } from '../model/paths.js';
import type { ProductivityLayoutConfig } from '../productivity/layout.js';
import {
  cloneRequestedPreferences,
  isRequested,
  resolveFeatures,
  resolvePlugins,
  setRequested,
  type FeatureSet,
  type RequestedPreferences,
  type ShellPluginSet
} from './preferences.js';
import { capabilityDescriptorFor, pluginDescriptorFor } from './registry.js';

/** Effective settings and active feature sets for one notebook. */
export interface NotebookSettings {
  /** Documented `effectivePreferences` property value. */
  effectivePreferences: RequestedPreferences;
  /** Documented `features` property value. */
  features: FeatureSet;
  /** Documented `plugins` property value. */
  plugins: ShellPluginSet;
  /** Documented `initialPage` property value. */
  initialPage: RelPath | null;
  /** Documented `ignoredFolders` property value. */
  ignoredFolders: RelPath[];
  /** Documented `journalFolder` property value. */
  journalFolder: RelPath;
  /** Documented `pageTemplate` property value. */
  pageTemplate: RelPath | null;
  /** Documented `productivityLayout` property value. */
  productivityLayout: ProductivityLayoutConfig;
  /** Documented `capabilityOverrides` property value. */
  capabilityOverrides: ReadonlySet<string>;
  /** Documented `pluginOverrides` property value. */
  pluginOverrides: ReadonlySet<string>;
}

/** Resolve effective settings; notebook overrides apply only to known capabilities and notebook-scoped plugins. */
export function resolveNotebookSettings(
  preferences: RequestedPreferences,
  config: NotebookConfig
): NotebookSettings {
  const effectivePreferences = cloneRequestedPreferences(preferences);
  const capabilityOverrides = new Set<string>();
  for (const [id, enabled] of Object.entries(config.capabilityOverrides)) {
    if (!capabilityDescriptorFor(id)) continue;
    setRequested(effectivePreferences, id, enabled);
    capabilityOverrides.add(id);
  }
  const pluginOverrides = new Set<string>();
  for (const [id, enabled] of Object.entries(config.pluginOverrides)) {
    const descriptor = pluginDescriptorFor(id);
    if (!descriptor || descriptor.scope !== 'notebook') continue;
    setRequested(effectivePreferences, id, enabled);
    pluginOverrides.add(id);
  }
  return {
    effectivePreferences,
    features: resolveFeatures(effectivePreferences),
    plugins: resolvePlugins(effectivePreferences),
    initialPage: config.initialPage,
    ignoredFolders: [...config.ignoredFolders],
    journalFolder: config.journalFolder ?? (DEFAULT_JOURNAL_FOLDER as RelPath),
    pageTemplate: config.pageTemplate,
    productivityLayout: { ...config.productivityLayout },
    capabilityOverrides,
    pluginOverrides
  };
}

/** Report whether a notebook overrides a capability or notebook-scoped plugin. */
export function isOverrideActive(settings: NotebookSettings, id: string): boolean {
  return settings.capabilityOverrides.has(id) || settings.pluginOverrides.has(id);
}

/** Read requested state with fallback to descriptor default for known ids. */
export function requestedOrDefault(preferences: RequestedPreferences, id: string): boolean {
  return preferences.values[id] ?? false;
}

export { isRequested };
