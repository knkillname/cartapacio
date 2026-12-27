/**
 * Positional printf-style placeholder substitution for localized messages.
 * Supports `%s`, `%d`, `%N$s`, `%N$d`, and `%%`; invalid placeholders stay literal.
 */

/** Substitute positional placeholders with provided string/number arguments. */
export function formatMessage(template: string, args: readonly (string | number)[]): string {
  let output = '';
  let sequential = 0;
  for (let index = 0; index < template.length; index += 1) {
    const char = template[index];
    if (char !== '%') {
      output += char;
      continue;
    }
    const next = template[index + 1];
    if (next === '%') {
      output += '%';
      index += 1;
      continue;
    }
    const match = /^%(?:(\d+)\$)?([sd])/u.exec(template.slice(index));
    if (!match) {
      output += '%';
      continue;
    }
    const explicit = match[1] !== undefined ? Number(match[1]) : null;
    const kind = match[2];
    const argumentIndex = explicit === null ? sequential : explicit - 1;
    if (explicit === null) sequential += 1;
    const value = args[argumentIndex];
    if (value === undefined || argumentIndex < 0) {
      output += match[0];
    } else if (kind === 'd' && typeof value !== 'number') {
      output += String(value);
    } else {
      output += String(value);
    }
    index += match[0].length - 1;
  }
  return output;
}
