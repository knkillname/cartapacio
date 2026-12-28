/**
 * Requested feature preferences and resolved active feature/plugin sets.
 * Unavailable features retain requested state but do not become active.
 */

import {
  CAPABILITIES,
  SHELL_PLUGINS,
  capabilityDescriptorFor,
  pluginDescriptorFor,
  type CapabilityDescriptor,
  type ShellPluginDescriptor
} from './registry.js';

/** Requested enabled/disabled state for every known capability and plugin. */
export interface RequestedPreferences {
  /** Documented `values` property value. */
  values: Record<string, boolean>;
}

/** Create defaults from descriptor default states. */
export function defaultRequestedPreferences(): RequestedPreferences {
  const values: Record<string, boolean> = {};
  for (const descriptor of CAPABILITIES) values[descriptor.id] = descriptor.defaultEnabled;
  for (const descriptor of SHELL_PLUGINS) values[descriptor.id] = descriptor.defaultEnabled;
  return { values };
}

/** Build requested preferences from a stored record; unknown ids and non-booleans are ignored. */
export function requestedPreferencesFromRecord(
  record: Record<string, unknown>
): RequestedPreferences {
  const preferences = defaultRequestedPreferences();
  for (const descriptor of [...CAPABILITIES, ...SHELL_PLUGINS]) {
    const value = record[descriptor.id];
    if (typeof value === 'boolean') preferences.values[descriptor.id] = value;
  }
  return preferences;
}

/** Clone requested preferences. */
export function cloneRequestedPreferences(preferences: RequestedPreferences): RequestedPreferences {
  return { values: { ...preferences.values } };
}

/** Read whether a known feature is requested. */
export function isRequested(preferences: RequestedPreferences, id: string): boolean {
  return preferences.values[id] ?? false;
}

/** Set a known feature requested state; returns false for unknown ids. */
export function setRequested(
  preferences: RequestedPreferences,
  id: string,
  enabled: boolean
): boolean {
  if (!capabilityDescriptorFor(id) && !pluginDescriptorFor(id)) return false;
  preferences.values[id] = enabled;
  return true;
}

/** Active capability ids resolved from requested state and availability. */
export interface FeatureSet {
  /** Documented `active` property value. */
  active: ReadonlySet<string>;
}

/** Resolve active capabilities from descriptors and requested state. */
export function resolveFeatures(
  requested: RequestedPreferences,
  descriptors: readonly CapabilityDescriptor[] = CAPABILITIES
): FeatureSet {
  const active = new Set<string>();
  for (const descriptor of descriptors) {
    if (descriptor.availability.kind === 'available' && isRequested(requested, descriptor.id)) {
      active.add(descriptor.id);
    }
  }
  return { active };
}

/** Return whether a capability is active in a resolved feature set. */
export function featureActive(features: FeatureSet, id: string): boolean {
  return features.active.has(id);
}

/** Active plugin ids resolved from requested state and availability. */
export interface ShellPluginSet {
  /** Documented `active` property value. */
  active: ReadonlySet<string>;
}

/** Resolve active plugins from descriptors and requested state. */
export function resolvePlugins(
  requested: RequestedPreferences,
  descriptors: readonly ShellPluginDescriptor[] = SHELL_PLUGINS
): ShellPluginSet {
  const active = new Set<string>();
  for (const descriptor of descriptors) {
    if (descriptor.availability.kind === 'available' && isRequested(requested, descriptor.id)) {
      active.add(descriptor.id);
    }
  }
  return { active };
}

/** Return whether a plugin is active in a resolved plugin set. */
export function pluginActive(plugins: ShellPluginSet, id: string): boolean {
  return plugins.active.has(id);
}
