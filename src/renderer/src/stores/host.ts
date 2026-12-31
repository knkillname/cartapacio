/** Shared accessor for the typed preload bridge in renderer stores. */

import { toRaw } from 'vue';
import type { CartapacioBridge } from '@core/model/ipc';

/** Return the host bridge or throw when the renderer runs outside Electron. */
export function hostBridge(): CartapacioBridge {
  const api = window.cartapacio;
  if (!api) throw new Error('Cartapacio host bridge is unavailable');
  return api;
}

function plainValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  const raw = toRaw(value);
  if (Array.isArray(raw)) return raw.map(plainValue);
  const plain: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(raw)) plain[key] = plainValue(item);
  return plain;
}

/**
 * Convert an IPC payload into plain structured-clone-safe values.
 * Electron rejects Vue reactive proxies with "An object could not be cloned."
 */
export function plainIpcPayload<T>(payload: T): T {
  return plainValue(payload) as T;
}
