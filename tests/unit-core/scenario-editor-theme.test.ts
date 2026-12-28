// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BODY_TEXT_MIN_CONTRAST,
  COLOR_THEMES,
  TEXT_WEIGHTS,
  contrastRatio,
  createReadTypography,
  derivePalette,
  paletteToCssVariables,
  rgb,
  rgbToHex,
  typographyToCssVariables
} from '../../src/core/theme/index.js';
import { applyThemeToDocument } from '../../src/renderer/src/theme/applyTheme';

const styles = readFileSync(join(process.cwd(), 'src/renderer/src/styles.css'), 'utf8');
const editorStyles = readFileSync(
  join(process.cwd(), 'src/renderer/src/styles/editor.css'),
  'utf8'
);
const NAMED_THEMES = COLOR_THEMES.filter((theme) => theme !== 'automatic');
const LIGHT = { foreground: rgb(0x20, 0x20, 0x20), background: rgb(255, 255, 255) };
const DARK = { foreground: rgb(0xee, 0xee, 0xee), background: rgb(0x1e, 0x1e, 0x1e) };
const ACCENT = rgb(0x1c, 0x71, 0xd8);

beforeEach(() => {
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-polarity');
  document.documentElement.removeAttribute('data-high-contrast');
});

describe('read view typographic hierarchy and emphasis', () => {
  it('defines distinct top-level heading steps larger than body text with stronger weight', () => {
    const typography = createReadTypography(16);
    const h1 = typography.headingStyle(1);
    const h2 = typography.headingStyle(2);
    const h3 = typography.headingStyle(3);
    expect(h1.scale).toBeGreaterThan(h2.scale);
    expect(h2.scale).toBeGreaterThan(h3.scale);
    expect(h3.scale).toBeGreaterThan(1);
    expect(h1.weight.numeric).toBeGreaterThan(TEXT_WEIGHTS.normal.numeric);
    expect(h2.weight.numeric).toBeGreaterThan(TEXT_WEIGHTS.normal.numeric);
    expect(h3.weight.numeric).toBeGreaterThan(TEXT_WEIGHTS.normal.numeric);
    expect(typography.headingPixelSize(1)).toBeGreaterThan(typography.bodyFontSize);
    expect(typography.headingPixelSize(1)).toBeGreaterThan(typography.headingPixelSize(2));
    expect(typography.headingPixelSize(2)).toBeGreaterThan(typography.headingPixelSize(3));
    expect(typography.headingPixelSize(3)).toBeGreaterThan(typography.bodyFontSize);
    const vars = typographyToCssVariables(typography);
    expect(Number.parseFloat(vars['--cp-h1-size']!)).toBeGreaterThan(
      Number.parseFloat(vars['--cp-h2-size']!)
    );
    expect(Number.parseFloat(vars['--cp-h2-size']!)).toBeGreaterThan(
      Number.parseFloat(vars['--cp-h3-size']!)
    );
    expect(Number.parseFloat(vars['--cp-h3-size']!)).toBeGreaterThan(
      Number.parseFloat(vars['--cp-body-size']!)
    );
  });

  it('keeps deep headings distinguishable at body scale through weight and secondary ink', () => {
    const typography = createReadTypography(16);
    const h4 = typography.headingStyle(4);
    const h5 = typography.headingStyle(5);
    const h6 = typography.headingStyle(6);
    expect(h4.scale).toBe(1);
    expect(h5.scale).toBe(1);
    expect(h6.scale).toBe(1);
    expect(h4.weight.numeric).toBeGreaterThan(TEXT_WEIGHTS.normal.numeric);
    expect(h5.weight.numeric).toBeGreaterThan(TEXT_WEIGHTS.normal.numeric);
    expect(h6.weight.numeric).toBeGreaterThan(TEXT_WEIGHTS.normal.numeric);
    expect(h5.weight.numeric).toBeGreaterThan(h6.weight.numeric);
    expect(h4.ink).toBe('heading');
    expect(h5.ink).toBe('heading-secondary');
    expect(h6.ink).toBe('heading-secondary');
    expect(typography.headingPixelSize(4)).toBe(typography.bodyFontSize);
    expect(typography.headingPixelSize(6)).toBe(typography.bodyFontSize);
    expect(editorStyles).toMatch(/\.cp-read-view h4\s*\{[^}]*font-weight:\s*600/u);
    expect(editorStyles).toMatch(/\.cp-read-view h5\s*\{[^}]*font-weight:\s*600/u);
    expect(editorStyles).toMatch(/\.cp-read-view h6\s*\{[^}]*font-weight:\s*500/u);
  });

  it('keeps relaxed body leading and consistent block spacing with headings spaced more above than below', () => {
    const typography = createReadTypography(16);
    expect(typography.lineHeight()).toBeGreaterThanOrEqual(1.5);
    expect(typography.paragraphSpacing()).toBeGreaterThan(0);
    expect(typography.blockSpacing()).toBeGreaterThanOrEqual(typography.paragraphSpacing());
    expect(typography.ruleSpacing()).toBeGreaterThanOrEqual(typography.blockSpacing());
    for (let level = 1; level <= 6; level += 1) {
      expect(typography.headingSpacingAbove(level)).toBeGreaterThan(
        typography.headingSpacingBelow(level)
      );
      expect(typography.headingSpacingBelow(level)).toBeGreaterThan(0);
    }
    const vars = typographyToCssVariables(typography);
    expect(vars['--cp-body-line-height']).toBe('1.5');
    expect(Number.parseFloat(vars['--cp-block-space']!)).toBeGreaterThanOrEqual(
      Number.parseFloat(vars['--cp-paragraph-space']!)
    );
    expect(styles).toMatch(/\.cp-read-view\s*\{[^}]*line-height:\s*var\(--cp-body-line-height/u);
    expect(styles).toMatch(/\.cp-read-view p\s*\{[^}]*margin:\s*0 0 0\.8em;/u);
    expect(styles).toMatch(/\.cp-read-view h1\s*\{[^}]*margin:\s*1\.2em 0 0\.5em;/u);
  });

  it('scales typography relatively to large text settings while preserving hierarchy and measure', () => {
    const normal = createReadTypography(16);
    const large = createReadTypography(32);
    const normalVars = typographyToCssVariables(normal);
    const largeVars = typographyToCssVariables(large);
    expect(large.bodyFontSize).toBe(32);
    expect(Number.parseFloat(largeVars['--cp-body-size']!)).toBe(
      Number.parseFloat(normalVars['--cp-body-size']!) * 2
    );
    for (const level of [1, 2, 3]) {
      expect(large.headingPixelSize(level)).toBe(normal.headingPixelSize(level) * 2);
    }
    expect(large.codeSpanPixelSize()).toBe(normal.codeSpanPixelSize() * 2);
    expect(large.codeBlockPixelSize()).toBe(normal.codeBlockPixelSize() * 2);
    expect(Number.parseFloat(largeVars['--cp-h1-size']!)).toBeGreaterThan(
      Number.parseFloat(largeVars['--cp-h2-size']!)
    );
    expect(Number.parseFloat(largeVars['--cp-h2-size']!)).toBeGreaterThan(
      Number.parseFloat(largeVars['--cp-h3-size']!)
    );
    expect(large.headingPixelSize(1)).toBeGreaterThan(large.bodyFontSize);
    expect(large.measure()).toBe(normal.measure());
    expect(large.lineHeight()).toBe(normal.lineHeight());
    expect(large.headingSpacingAbove(2)).toBeGreaterThan(large.headingSpacingBelow(2));
    expect(large.headingSpacingAbove(2)).toBeGreaterThan(normal.headingSpacingAbove(2));
  });
});

describe('read view semantic color palettes', () => {
  it('updates all semantic Read-view roles between light and dark automatic styles', () => {
    applyThemeToDocument('automatic', {
      dark: false,
      highContrast: false,
      textScale: 1,
      foreground: '#202020',
      background: '#ffffff',
      accent: '#1c71d8'
    });
    const lightVars = Object.fromEntries(
      Object.keys(
        paletteToCssVariables(derivePalette(LIGHT.foreground, LIGHT.background, ACCENT, false))
      ).map((name) => [name, document.documentElement.style.getPropertyValue(name)])
    );
    const lightPalette = derivePalette(LIGHT.foreground, LIGHT.background, ACCENT, false);
    applyThemeToDocument('automatic', {
      dark: true,
      highContrast: false,
      textScale: 1,
      foreground: '#eeeeee',
      background: '#1e1e1e',
      accent: '#1c71d8'
    });
    const darkPalette = derivePalette(DARK.foreground, DARK.background, ACCENT, false);
    expect(document.documentElement.dataset.theme).toBe('automatic');
    expect(document.documentElement.dataset.polarity).toBe('dark');
    const changedRoles = [
      '--cp-page-bg',
      '--cp-ink',
      '--cp-secondary-ink',
      '--cp-heading',
      '--cp-code-surface',
      '--cp-code-block-surface',
      '--cp-rule',
      '--cp-task-checked',
      '--cp-task-unchecked',
      '--cp-syntax-keyword',
      '--cp-syntax-type',
      '--cp-syntax-function',
      '--cp-syntax-string',
      '--cp-syntax-number',
      '--cp-syntax-comment'
    ];
    for (const name of changedRoles) {
      expect(lightVars[name], name).toBeDefined();
      expect(document.documentElement.style.getPropertyValue(name), name).not.toBe(lightVars[name]);
    }
    expect(rgbToHex(lightPalette.background)).toBe('#ffffff');
    expect(rgbToHex(darkPalette.background)).toBe('#1e1e1e');
    expect(contrastRatio(lightPalette.ink, lightPalette.background)).toBeGreaterThanOrEqual(
      BODY_TEXT_MIN_CONTRAST
    );
    expect(contrastRatio(darkPalette.ink, darkPalette.background)).toBeGreaterThanOrEqual(
      BODY_TEXT_MIN_CONTRAST
    );
  });

  it('applies the complete named theme palette to every Read-view semantic role', () => {
    for (const theme of NAMED_THEMES) {
      applyThemeToDocument(theme, {
        dark: false,
        highContrast: false,
        textScale: 1,
        foreground: '#202020',
        background: '#ffffff',
        accent: '#1c71d8'
      });
      const palette = derivePalette(LIGHT.foreground, LIGHT.background, ACCENT, false, theme);
      const vars = paletteToCssVariables(palette);
      expect(document.documentElement.dataset.theme, theme).toBe(theme);
      expect(document.documentElement.dataset.polarity, theme).toBe(
        theme === 'github-light' ||
          theme === 'gruvbox-light' ||
          theme === 'idle-new' ||
          theme === 'one-light' ||
          theme === 'solarized-light' ||
          theme === 'zim-light'
          ? 'light'
          : 'dark'
      );
      for (const [name, value] of Object.entries(vars)) {
        expect(document.documentElement.style.getPropertyValue(name), `${theme} ${name}`).toBe(
          value
        );
      }
      expect(contrastRatio(palette.ink, palette.background)).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
      expect(contrastRatio(palette.heading, palette.background)).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
      expect(contrastRatio(palette.link, palette.background)).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
    }
  });

  it('keeps Automatic headings syntax roles and task markers colorblind-safe and distinct', () => {
    for (const [label, appearance] of [
      ['light', LIGHT],
      ['dark', DARK]
    ] as const) {
      const palette = derivePalette(appearance.foreground, appearance.background, ACCENT, false);
      expect(palette.heading.blue, `${label} heading blue`).toBeGreaterThan(palette.heading.red);
      expect(palette.heading.blue).toBeGreaterThan(palette.heading.green);
      expect(palette.taskUnchecked.red).toBeGreaterThan(palette.taskUnchecked.green);
      expect(palette.taskUnchecked.red).toBeGreaterThan(palette.taskUnchecked.blue);
      expect(palette.taskChecked.green).toBeGreaterThan(palette.taskChecked.red);
      expect(palette.taskChecked.green).toBeGreaterThan(palette.taskChecked.blue);
      const syntaxColors = Object.values(palette.syntax).map((color) => rgbToHex(color));
      expect(new Set(syntaxColors).size).toBeGreaterThanOrEqual(5);
      for (const color of Object.values(palette.syntax)) {
        expect(contrastRatio(color, palette.codeBlockSurface)).toBeGreaterThanOrEqual(
          BODY_TEXT_MIN_CONTRAST
        );
      }
    }
  });
});

describe('reading theme surfaces and broken links', () => {
  it('keeps page inline-code and code-block surfaces distinct with contrast-checked content', () => {
    for (const theme of NAMED_THEMES) {
      const palette = derivePalette(LIGHT.foreground, LIGHT.background, ACCENT, false, theme);
      const surfaces = [
        rgbToHex(palette.background),
        rgbToHex(palette.codeSurface),
        rgbToHex(palette.codeBlockSurface)
      ];
      expect(new Set(surfaces).size, theme).toBe(3);
      expect(contrastRatio(palette.ink, palette.background), theme).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
      expect(
        contrastRatio(palette.codeBlockInk, palette.codeBlockSurface),
        theme
      ).toBeGreaterThanOrEqual(BODY_TEXT_MIN_CONTRAST);
      for (const color of Object.values(palette.syntax)) {
        expect(contrastRatio(color, palette.codeBlockSurface), theme).toBeGreaterThanOrEqual(
          BODY_TEXT_MIN_CONTRAST
        );
      }
    }
  });

  it('keeps broken links contrast-checked and distinct for every named theme', () => {
    for (const theme of NAMED_THEMES) {
      const palette = derivePalette(LIGHT.foreground, LIGHT.background, ACCENT, false, theme);
      expect(rgbToHex(palette.brokenLink), theme).not.toBe(rgbToHex(palette.link));
      expect(contrastRatio(palette.brokenLink, palette.background), theme).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
      expect(contrastRatio(palette.link, palette.background), theme).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
    }
    expect(styles).toMatch(
      /\.cp-read-view a\.cp-link-broken,\s*\.cp-link-broken\s*\{[^}]*text-decoration:\s*underline wavy/u
    );
  });

  it('uses a distinct colorblind-safe broken link role for Automatic light and dark styles', () => {
    for (const appearance of [LIGHT, DARK]) {
      const palette = derivePalette(appearance.foreground, appearance.background, ACCENT, false);
      expect(rgbToHex(palette.brokenLink)).not.toBe(rgbToHex(palette.link));
      expect(contrastRatio(palette.brokenLink, palette.background)).toBeGreaterThanOrEqual(
        BODY_TEXT_MIN_CONTRAST
      );
      expect(
        document.documentElement.style.setProperty('--cp-link-broken', rgbToHex(palette.brokenLink))
      ).toBeUndefined();
    }
    expect(styles).toMatch(/\.cp-link\s*\{[^}]*text-decoration:\s*underline/u);
    expect(styles).toMatch(/\.cp-link-broken\s*\{[^}]*text-decoration:\s*underline wavy/u);
  });

  it('flattens link colors in high contrast while keeping the broken link non-color cue', () => {
    for (const theme of ['automatic', ...NAMED_THEMES] as const) {
      applyThemeToDocument(theme, {
        dark: false,
        highContrast: true,
        textScale: 1,
        foreground: '#101010',
        background: '#ffffff',
        accent: '#ff6600'
      });
      const palette = derivePalette(
        rgb(0x10, 0x10, 0x10),
        rgb(255, 255, 255),
        rgb(0xff, 0x66, 0x00),
        true,
        theme
      );
      expect(document.documentElement.dataset.highContrast, theme).toBe('true');
      expect(document.documentElement.style.getPropertyValue('--cp-high-contrast')).toBe('1');
      expect(rgbToHex(palette.link)).toBe(rgbToHex(palette.ink));
      expect(rgbToHex(palette.brokenLink)).toBe(rgbToHex(palette.ink));
      expect(document.documentElement.style.getPropertyValue('--cp-link')).toBe(
        document.documentElement.style.getPropertyValue('--cp-ink')
      );
      expect(document.documentElement.style.getPropertyValue('--cp-link-broken')).toBe(
        document.documentElement.style.getPropertyValue('--cp-ink')
      );
    }
    expect(styles).toMatch(/\.cp-read-view a,\s*\.cp-link\s*\{[^}]*text-decoration:\s*underline/u);
    expect(styles).toMatch(
      /\.cp-read-view a\.cp-link-broken,\s*\.cp-link-broken\s*\{[^}]*text-decoration:\s*underline wavy/u
    );
  });
});
