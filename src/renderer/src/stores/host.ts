/** Shared accessor for the typed preload bridge in renderer stores. */

import type { CartapacioBridge } from '@core/model/ipc';

/** Return the host bridge or throw when the renderer runs outside Electron. */
export function hostBridge(): CartapacioBridge {
  const api = window.cartapacio;
  if (!api) throw new Error('Cartapacio host bridge is unavailable');
  return api;
}
