import { describe, expect, it } from 'vitest';
import {
  BODY_TEXT_MIN_CONTRAST,
  COLOR_THEMES,
  LARGE_TEXT_MIN_CONTRAST,
  blendToward,
  colorThemeFromId,
  colorThemePolarity,
  contrastRatio,
  createReadTypography,
  derivePalette,
  ensureContrast,
  paletteToCssVariables,
  rgb,
  rgbFromHex,
  rgbToHex,
  themesSortedByLabel,
  typographyToCssVariables
} from '../../src/core/theme/index.js';

const WHITE = rgb(255, 255, 255);
const BLACK = rgb(0, 0, 0);

describe('theme color math', () => {
  it('parses/formats hex and computes WCAG contrast', () => {
    expect(rgbFromHex('#ff8800')).toEqual(rgb(255, 136, 0));
    expect(rgbFromHex('bad')).toBeNull();
    expect(rgbToHex(rgb(1, 2, 3))).toBe('#010203');
    expect(contrastRatio(WHITE, BLACK)).toBeCloseTo(21, 5);
    expect(contrastRatio(WHITE, WHITE)).toBe(1);
    expect(blendToward(BLACK, WHITE, 0.5)).toEqual(rgb(128, 128, 128));
  });

  it('raises low contrast colors to the requested threshold', () => {
    const pale = rgb(0xcc, 0xcc, 0xcc);
    expect(contrastRatio(pale, WHITE)).toBeLessThan(3);
    expect(contrastRatio(ensureContrast(pale, WHITE, 3), WHITE)).toBeGreaterThanOrEqual(3);
    const already = rgb(0x22, 0x22, 0x22);
    expect(ensureContrast(already, WHITE, BODY_TEXT_MIN_CONTRAST)).toEqual(already);
  });
});

describe('color themes and palettes', () => {
  it('declares all fifteen themes with canonical order, polarity, aliases, and labels', () => {
    expect(COLOR_THEMES).toHaveLength(15);
    expect(COLOR_THEMES[0]).toBe('automatic');
    expect(colorThemePolarity('automatic')).toBeNull();
    expect(colorThemePolarity('monokai')).toBe('dark');
    expect(colorThemePolarity('github-light')).toBe('light');
    expect(colorThemeFromId('colorblind-safe')).toBe('automatic');
    expect(colorThemeFromId('idle-classic')).toBe('idle-new');
    expect(colorThemeFromId('nope')).toBeNull();
    const sorted = themesSortedByLabel();
    expect(sorted[0]).toBe('automatic');
    expect(sorted.indexOf('dracula')).toBeLessThan(sorted.indexOf('github-dark'));
  });

  it('derives a contrast-safe Automatic palette and flattened high-contrast palette', () => {
    const palette = derivePalette(rgb(0x22, 0x22, 0x22), WHITE, rgb(0x1c, 0x71, 0xd8), false);
    expect(palette.highContrast).toBe(false);
    expect(contrastRatio(palette.ink, palette.background)).toBeGreaterThanOrEqual(
      BODY_TEXT_MIN_CONTRAST
    );
    expect(contrastRatio(palette.heading, palette.background)).toBeGreaterThanOrEqual(
      BODY_TEXT_MIN_CONTRAST
    );
    expect(contrastRatio(palette.brokenLink, palette.background)).toBeGreaterThanOrEqual(
      BODY_TEXT_MIN_CONTRAST
    );
    expect(palette.syntax.keyword).not.toEqual(palette.syntax.typeName);
    expect(palette.taskChecked).not.toEqual(palette.taskUnchecked);

    const flat = derivePalette(
      rgb(0x22, 0x22, 0x22),
      WHITE,
      rgb(0x1c, 0x71, 0xd8),
      true,
      'monokai'
    );
    expect(flat.highContrast).toBe(true);
    expect(flat.background).toEqual(WHITE);
    expect(flat.heading).toEqual(flat.ink);
    expect(flat.syntax.keyword).toEqual(flat.ink);
    expect(flat.taskChecked).toEqual(flat.ink);
  });

  it('applies named theme palettes and enforces contrast on surfaces', () => {
    const mono = derivePalette(WHITE, WHITE, rgb(0x1c, 0x71, 0xd8), false, 'monokai');
    expect(rgbToHex(mono.background)).toBe('#272822');
    expect(contrastRatio(mono.codeBlockInk, mono.codeBlockSurface)).toBeGreaterThanOrEqual(
      BODY_TEXT_MIN_CONTRAST
    );
    for (const theme of COLOR_THEMES.filter((id) => id !== 'automatic')) {
      const pal = derivePalette(rgb(0x22, 0x22, 0x22), WHITE, rgb(0x1c, 0x71, 0xd8), false, theme);
      expect(contrastRatio(pal.ink, pal.background), theme).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
      expect(contrastRatio(pal.link, pal.background), theme).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
      expect(contrastRatio(pal.rule, pal.background), theme).toBeGreaterThanOrEqual(
        LARGE_TEXT_MIN_CONTRAST
      );
      for (const color of Object.values(pal.syntax)) {
        expect(contrastRatio(color, pal.codeBlockSurface), theme).toBeGreaterThanOrEqual(
          BODY_TEXT_MIN_CONTRAST
        );
      }
    }
  });

  it('emits CSS variables for palette and typography', () => {
    const palette = derivePalette(BLACK, WHITE, rgb(0, 0x72, 0xb2), false);
    const vars = paletteToCssVariables(palette);
    expect(vars['--cp-page-bg']).toBe('#ffffff');
    expect(vars['--cp-link-broken']).toMatch(/^#[0-9a-f]{6}$/u);
    expect(vars['--cp-high-contrast']).toBe('0');
    const typography = createReadTypography(16);
    expect(typography.headingPixelSize(1)).toBe(28);
    expect(typography.headingStyle(4).weight.numeric).toBe(600);
    expect(typography.headingSpacingAbove(2)).toBeGreaterThan(typography.headingSpacingBelow(2));
    expect(typography.headingSpacingAbove(2)).toBeGreaterThan(typography.headingSpacingBelow(2));
    expect(typographyToCssVariables(typography)['--cp-h1-size']).toBe('28px');
    expect(createReadTypography(Number.NaN).bodyFontSize).toBe(16);
  });
});
