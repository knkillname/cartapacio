/** Case/diacritic folding shared by search and location autocomplete. */

const FOLDED: Record<string, string> = {
  á: 'a',
  à: 'a',
  ä: 'a',
  â: 'a',
  ã: 'a',
  ā: 'a',
  é: 'e',
  è: 'e',
  ë: 'e',
  ê: 'e',
  ē: 'e',
  í: 'i',
  ì: 'i',
  ï: 'i',
  î: 'i',
  ī: 'i',
  ó: 'o',
  ò: 'o',
  ö: 'o',
  ô: 'o',
  õ: 'o',
  ō: 'o',
  ú: 'u',
  ù: 'u',
  ü: 'u',
  û: 'u',
  ū: 'u',
  ñ: 'n',
  ç: 'c',
  ý: 'y',
  ÿ: 'y'
};

/** Lowercase and fold common Latin diacritics for tolerant comparisons. */
export function normalizeText(input: string): string {
  // Most note bodies are ASCII; V8's native lowercase handles them in one pass.
  // eslint-disable-next-line no-control-regex
  if (!/[^\x00-\x7F]/u.test(input)) return input.toLowerCase();
  const output: string[] = [];
  for (const raw of input) {
    const lower = raw.toLowerCase();
    for (const character of lower) output.push(FOLDED[character] ?? character);
  }
  return output.join('');
}
