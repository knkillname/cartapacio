/** Mnemonic marker stripping and unique access-key allocation for UI labels. */

/** Strip single `_` mnemonic markers; `__` produces a literal underscore. */
export function stripMnemonicMarkers(label: string): string {
  let output = '';
  for (let index = 0; index < label.length; index += 1) {
    const char = label[index]!;
    if (char === '_') {
      const next = label[index + 1];
      if (next === '_') {
        output += '_';
        index += 1;
        continue;
      }
      if (next !== undefined && /\p{L}/u.test(next)) {
        continue;
      }
    }
    output += char;
  }
  return output;
}

/** Find the explicit mnemonic character from a label, or null. */
export function explicitMnemonic(label: string): string | null {
  for (let index = 0; index < label.length - 1; index += 1) {
    if (label[index] === '_' && label[index + 1] !== '_' && /\p{L}/u.test(label[index + 1] ?? '')) {
      return label[index + 1]!.toLocaleLowerCase();
    }
  }
  return null;
}

/** Allocate a unique access key for one label given already-used characters. */
export function allocateMnemonic(label: string, used: Set<string>): string | null {
  const plain = stripMnemonicMarkers(label);
  const explicit = explicitMnemonic(label);
  if (explicit && !used.has(explicit)) {
    used.add(explicit);
    return explicit;
  }
  for (const char of plain) {
    if (!/\p{L}/u.test(char)) continue;
    const key = char.toLocaleLowerCase();
    if (!used.has(key)) {
      used.add(key);
      return key;
    }
  }
  return null;
}

/** Allocate mnemonics for a list of labels, returning label mnemonic keys (or null). */
export function allocateMnemonics(labels: readonly string[]): (string | null)[] {
  const used = new Set<string>();
  return labels.map((label) => allocateMnemonic(label, used));
}
