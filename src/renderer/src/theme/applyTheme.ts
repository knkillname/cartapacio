/** Applies shared core theme/typography tokens as CSS custom properties. */

import {
  createReadTypography,
  derivePalette,
  paletteToCssVariables,
  rgb,
  rgbFromHex,
  typographyToCssVariables,
  type ColorThemeId
} from '@core/index';
import type { SystemAppearance } from '@core/model/types';

/** Apply palette and typography CSS variables to the document root. */
export function applyThemeToDocument(
  theme: ColorThemeId,
  appearance: SystemAppearance,
  root: HTMLElement = document.documentElement
): void {
  const foreground = rgbFromHex(appearance.dark ? '#ffffff' : '#202020') ?? rgb(0x20, 0x20, 0x20);
  const background = rgbFromHex(appearance.dark ? '#1e1e1e' : '#ffffff') ?? rgb(255, 255, 255);
  const accent = rgbFromHex(appearance.accent ?? '#1c71d8') ?? rgb(0x1c, 0x71, 0xd8);
  const palette = derivePalette(foreground, background, accent, appearance.highContrast, theme);
  const typography = createReadTypography(16 * (appearance.textScale || 1));
  for (const [name, value] of Object.entries({
    ...paletteToCssVariables(palette),
    ...typographyToCssVariables(typography)
  })) {
    root.style.setProperty(name, value);
  }
  root.dataset.theme = theme;
  root.dataset.polarity = appearance.dark ? 'dark' : 'light';
  root.dataset.highContrast = appearance.highContrast ? 'true' : 'false';
  root.style.colorScheme = appearance.dark ? 'dark' : 'light';
}
