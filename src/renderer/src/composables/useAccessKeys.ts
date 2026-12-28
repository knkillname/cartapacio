/** Access-key label helper using core mnemonic allocator. */

import { allocateMnemonic, explicitMnemonic, stripMnemonicMarkers } from '@core/i18n/index';

/** Allocate unique access keys for a surface's translated labels. */
export function useSurfaceAccessKeys(labels: readonly string[]): (string | null)[] {
  const used = new Set<string>();
  return labels.map((label) => allocateMnemonic(label, used));
}

/** Split a label into plain text around its underlined mnemonic character. */
export function mnemonicParts(
  label: string,
  mnemonic?: string | null
): { before: string; match: string; after: string } {
  const plain = stripMnemonicMarkers(label);
  const key = (mnemonic ?? explicitMnemonic(label) ?? '').toLocaleLowerCase();
  if (key === '') return { before: plain, match: '', after: '' };
  const index = plain.toLocaleLowerCase().indexOf(key);
  if (index < 0) return { before: plain, match: '', after: '' };
  return {
    before: plain.slice(0, index),
    match: plain.slice(index, index + 1),
    after: plain.slice(index + 1)
  };
}

export { explicitMnemonic, stripMnemonicMarkers };
