/** Access-key label helper using core mnemonic allocator. */

import { allocateMnemonic, explicitMnemonic, stripMnemonicMarkers } from '@core/i18n/index';

/** Allocate unique access keys for a surface's translated labels. */
export function useSurfaceAccessKeys(labels: readonly string[]): (string | null)[] {
  const used = new Set<string>();
  return labels.map((label) => allocateMnemonic(label, used));
}

export { explicitMnemonic, stripMnemonicMarkers };
