/** Opaque sRGB color math, WCAG contrast, and contrast fallback helpers. */

/** Minimum contrast ratio for body-size text. */
export const BODY_TEXT_MIN_CONTRAST = 4.5;
/** Minimum contrast ratio for large text and structural rules. */
export const LARGE_TEXT_MIN_CONTRAST = 3.0;

/** Opaque 8-bit sRGB color. */
export interface Rgb {
  /** Documented `red` property value. */
  red: number;
  /** Documented `green` property value. */
  green: number;
  /** Documented `blue` property value. */
  blue: number;
}

/** Create a color from 8-bit channels. */
export function rgb(red: number, green: number, blue: number): Rgb {
  return { red, green, blue };
}

/** Documented `BLACK` constant. */
export const BLACK: Rgb = rgb(0, 0, 0);
/** Documented `WHITE` constant. */
export const WHITE: Rgb = rgb(255, 255, 255);

/** Parse an opaque `#rrggbb` color string. */
export function rgbFromHex(hex: string): Rgb | null {
  const value = hex.trim().replace(/^#/u, '');
  if (!/^[0-9a-fA-F]{6}$/u.test(value)) return null;
  return rgb(
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16)
  );
}

/** Format a color as lowercase `#rrggbb`. */
export function rgbToHex(color: Rgb): string {
  const part = (channel: number): string =>
    Math.round(Math.min(255, Math.max(0, channel)))
      .toString(16)
      .padStart(2, '0');
  return `#${part(color.red)}${part(color.green)}${part(color.blue)}`;
}

/** Documented `linearChannel`. */
function linearChannel(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

/** WCAG relative luminance of a color. */
export function relativeLuminance(color: Rgb): number {
  return (
    0.2126 * linearChannel(color.red) +
    0.7152 * linearChannel(color.green) +
    0.0722 * linearChannel(color.blue)
  );
}

/** WCAG contrast ratio between two colors. */
export function contrastRatio(left: Rgb, right: Rgb): number {
  const first = relativeLuminance(left);
  const second = relativeLuminance(right);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Blend a color toward a target; amount 0 keeps self, 1 returns target. */
export function blendToward(start: Rgb, target: Rgb, amount: number): Rgb {
  const safe = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0;
  const channel = (from: number, to: number): number => Math.round(to * safe + from * (1 - safe));
  return rgb(
    channel(start.red, target.red),
    channel(start.green, target.green),
    channel(start.blue, target.blue)
  );
}

/** Documented `colorsEqual`. */
export function colorsEqual(left: Rgb, right: Rgb): boolean {
  return left.red === right.red && left.green === right.green && left.blue === right.blue;
}

/** Blend toward black/white until minRatio is met against background. */
export function ensureContrast(color: Rgb, background: Rgb, minRatio: number): Rgb {
  if (!Number.isFinite(minRatio) || contrastRatio(color, background) >= minRatio) return color;
  const target = relativeLuminance(background) >= 0.5 ? BLACK : WHITE;
  if (contrastRatio(target, background) < minRatio) return target;
  let low = 0;
  let high = 1;
  let best = target;
  for (let iteration = 0; iteration < 24; iteration += 1) {
    const midpoint = (low + high) / 2;
    const candidate = blendToward(color, target, midpoint);
    if (contrastRatio(candidate, background) >= minRatio) {
      best = candidate;
      high = midpoint;
    } else {
      low = midpoint;
    }
  }
  return best;
}
