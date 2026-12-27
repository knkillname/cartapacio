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

/** Convert an internal locale identifier to a BCP-47 Intl tag. */
export function intlLocaleTag(locale: string): string {
  const value = locale.trim();
  if (value === '' || value === 'en') return 'en';
  return value.replace(/_/gu, '-');
}

/** Format an ISO timestamp or date value with the active locale's date/time style. */
export function formatLocaleDateTime(
  value: string | number | Date,
  locale: string,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : String(value);
  try {
    return new Intl.DateTimeFormat(intlLocaleTag(locale), options).format(date);
  } catch {
    return date.toLocaleString();
  }
}

/** Format a calendar month heading in the active locale using UTC-stable dates. */
export function formatCalendarMonth(year: number, month: number, locale: string): string {
  try {
    return new Intl.DateTimeFormat(intlLocaleTag(locale), {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(new Date(Date.UTC(year, month - 1, 1)));
  } catch {
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
  }
}

/** Return Monday-first localized short weekday labels. */
export function weekdayLabelsMonday(locale: string): string[] {
  try {
    const formatter = new Intl.DateTimeFormat(intlLocaleTag(locale), {
      weekday: 'short',
      timeZone: 'UTC'
    });
    return Array.from({ length: 7 }, (_, index) =>
      formatter.format(new Date(Date.UTC(2024, 0, 1 + index)))
    );
  } catch {
    return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  }
}

/** Format a byte count with locale-aware decimal separators and unit labels. */
export function formatLocaleFileSize(bytes: number, locale: string): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const;
  let value = safe;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const tag = intlLocaleTag(locale);
  try {
    return new Intl.NumberFormat(tag, {
      style: 'unit',
      unit: units[unitIndex]!,
      unitDisplay: 'short',
      maximumFractionDigits: unitIndex === 0 ? 0 : 1
    }).format(unitIndex === 0 ? Math.round(value) : value);
  } catch {
    const formatted = new Intl.NumberFormat(tag, {
      maximumFractionDigits: unitIndex === 0 ? 0 : 1
    }).format(unitIndex === 0 ? Math.round(value) : value);
    const suffix = ['B', 'KB', 'MB', 'GB', 'TB'][unitIndex] ?? 'B';
    return `${formatted} ${suffix}`;
  }
}
