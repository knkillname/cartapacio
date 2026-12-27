/** Case/diacritic folding shared by search and location autocomplete. */

/** Lowercase and fold common Latin diacritics for tolerant comparisons. */
export function normalizeText(input: string): string {
  let output = '';
  for (const raw of input) {
    const lower = raw.toLowerCase();
    for (const character of lower) {
      switch (character) {
        case 'á':
        case 'à':
        case 'ä':
        case 'â':
        case 'ã':
        case 'ā':
          output += 'a';
          break;
        case 'é':
        case 'è':
        case 'ë':
        case 'ê':
        case 'ē':
          output += 'e';
          break;
        case 'í':
        case 'ì':
        case 'ï':
        case 'î':
        case 'ī':
          output += 'i';
          break;
        case 'ó':
        case 'ò':
        case 'ö':
        case 'ô':
        case 'õ':
        case 'ō':
          output += 'o';
          break;
        case 'ú':
        case 'ù':
        case 'ü':
        case 'û':
        case 'ū':
          output += 'u';
          break;
        case 'ñ':
          output += 'n';
          break;
        case 'ç':
          output += 'c';
          break;
        case 'ý':
        case 'ÿ':
          output += 'y';
          break;
        default:
          output += character;
      }
    }
  }
  return output;
}
