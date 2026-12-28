/** Semantic Read-view palette derivation and high-contrast policy. */

import {
  BODY_TEXT_MIN_CONTRAST,
  LARGE_TEXT_MIN_CONTRAST,
  blendToward,
  colorsEqual,
  ensureContrast,
  relativeLuminance,
  rgb,
  rgbToHex,
  type Rgb
} from './color.js';
import {
  colorThemeDescriptor,
  type ColorThemeId,
  type ThemeSpec,
  type SyntaxAnchorPalette
} from './themes.js';

const HEADING_BLUE = rgb(0x00, 0x72, 0xb2);
const TASK_CHECK_GREEN = rgb(0x00, 0x9e, 0x73);
const TASK_CROSS_RED = rgb(0xd5, 0x5e, 0x00);
const SYNTAX_KEYWORD_BLUE = rgb(0x00, 0x72, 0xb2);
const SYNTAX_TYPE_PURPLE = rgb(0xcc, 0x79, 0xa7);
const SYNTAX_FUNCTION_ORANGE = rgb(0xe6, 0x9f, 0x00);
const SYNTAX_STRING_GREEN = rgb(0x00, 0x9e, 0x73);
const SYNTAX_NUMBER_VERMILLION = rgb(0xd5, 0x5e, 0x00);
const BROKEN_LINK_VERMILLION = rgb(0xd5, 0x5e, 0x00);

/** Documented `InkRole` type alias. */
export type InkRole = 'primary' | 'secondary' | 'heading' | 'heading-secondary';

/** Resolved semantic syntax colors. */
export interface SyntaxPalette {
  /** Documented `keyword` property value. */
  keyword: Rgb;
  /** Documented `typeName` property value. */
  typeName: Rgb;
  /** Documented `function` property value. */
  function: Rgb;
  /** Documented `string` property value. */
  string: Rgb;
  /** Documented `number` property value. */
  number: Rgb;
  /** Documented `comment` property value. */
  comment: Rgb;
}

/** Resolved Read-view semantic color palette. */
export interface ReadPalette {
  /** Documented `ink` property value. */
  ink: Rgb;
  /** Documented `secondaryInk` property value. */
  secondaryInk: Rgb;
  /** Documented `heading` property value. */
  heading: Rgb;
  /** Documented `secondaryHeading` property value. */
  secondaryHeading: Rgb;
  /** Documented `link` property value. */
  link: Rgb;
  /** Documented `brokenLink` property value. */
  brokenLink: Rgb;
  /** Documented `codeSurface` property value. */
  codeSurface: Rgb;
  /** Documented `codeBlockSurface` property value. */
  codeBlockSurface: Rgb;
  /** Documented `codeBlockInk` property value. */
  codeBlockInk: Rgb;
  /** Documented `rule` property value. */
  rule: Rgb;
  /** Documented `background` property value. */
  background: Rgb;
  /** Documented `syntax` property value. */
  syntax: SyntaxPalette;
  /** Documented `taskChecked` property value. */
  taskChecked: Rgb;
  /** Documented `taskUnchecked` property value. */
  taskUnchecked: Rgb;
  /** Documented `highContrast` property value. */
  highContrast: boolean;
}

/** Documented `syntaxFromAnchors`. */
function syntaxFromAnchors(anchors: SyntaxAnchorPalette): SyntaxPalette {
  return {
    keyword: anchors.keyword,
    typeName: anchors.type_name,
    function: anchors.function,
    string: anchors.string,
    number: anchors.number,
    comment: anchors.comment
  };
}

/** Documented `monochrome`. */
function monochrome(ink: Rgb): SyntaxPalette {
  return { keyword: ink, typeName: ink, function: ink, string: ink, number: ink, comment: ink };
}

/** Documented `ensureSyntaxContrast`. */
function ensureSyntaxContrast(syntax: SyntaxPalette, surface: Rgb): SyntaxPalette {
  return {
    keyword: ensureContrast(syntax.keyword, surface, BODY_TEXT_MIN_CONTRAST),
    typeName: ensureContrast(syntax.typeName, surface, BODY_TEXT_MIN_CONTRAST),
    function: ensureContrast(syntax.function, surface, BODY_TEXT_MIN_CONTRAST),
    string: ensureContrast(syntax.string, surface, BODY_TEXT_MIN_CONTRAST),
    number: ensureContrast(syntax.number, surface, BODY_TEXT_MIN_CONTRAST),
    comment: ensureContrast(syntax.comment, surface, BODY_TEXT_MIN_CONTRAST)
  };
}

/** Documented `deriveSecondaryInk`. */
function deriveSecondaryInk(ink: Rgb, background: Rgb): Rgb {
  return ensureContrast(blendToward(ink, background, 0.32), background, BODY_TEXT_MIN_CONTRAST);
}

/** Documented `deriveSecondaryHeading`. */
function deriveSecondaryHeading(heading: Rgb, background: Rgb): Rgb {
  return ensureContrast(blendToward(heading, background, 0.25), background, BODY_TEXT_MIN_CONTRAST);
}

/** Documented `deriveBrokenLink`. */
function deriveBrokenLink(anchor: Rgb, link: Rgb, background: Rgb): Rgb {
  const candidate = ensureContrast(anchor, background, BODY_TEXT_MIN_CONTRAST);
  if (!colorsEqual(candidate, link)) return candidate;
  const target = relativeLuminance(background) >= 0.5 ? rgb(0, 0, 0) : rgb(255, 255, 255);
  for (const step of [0.25, 0.5, 0.75, 1]) {
    const adjusted = ensureContrast(
      blendToward(candidate, target, step),
      background,
      BODY_TEXT_MIN_CONTRAST
    );
    if (!colorsEqual(adjusted, link)) return adjusted;
  }
  return candidate;
}

/** Documented `deriveRule`. */
function deriveRule(background: Rgb, ink: Rgb): Rgb {
  return ensureContrast(blendToward(background, ink, 0.28), background, LARGE_TEXT_MIN_CONTRAST);
}

/** Documented `flattened`. */
function flattened(foreground: Rgb, background: Rgb): ReadPalette {
  const ink = ensureContrast(foreground, background, BODY_TEXT_MIN_CONTRAST);
  return {
    ink,
    secondaryInk: ink,
    heading: ink,
    secondaryHeading: ink,
    link: ink,
    brokenLink: ink,
    codeSurface: background,
    codeBlockSurface: background,
    codeBlockInk: ink,
    rule: ink,
    background,
    syntax: monochrome(ink),
    taskChecked: ink,
    taskUnchecked: ink,
    highContrast: true
  };
}

/** Documented `automaticPalette`. */
function automaticPalette(foreground: Rgb, background: Rgb, accent: Rgb): ReadPalette {
  const ink = ensureContrast(foreground, background, BODY_TEXT_MIN_CONTRAST);
  const secondaryInk = deriveSecondaryInk(ink, background);
  const linkAccent = ensureContrast(accent, background, BODY_TEXT_MIN_CONTRAST);
  const codeSurface = blendToward(background, ink, 0.06);
  const rule = deriveRule(background, ink);
  const syntax = ensureSyntaxContrast(
    {
      keyword: SYNTAX_KEYWORD_BLUE,
      typeName: SYNTAX_TYPE_PURPLE,
      function: SYNTAX_FUNCTION_ORANGE,
      string: SYNTAX_STRING_GREEN,
      number: SYNTAX_NUMBER_VERMILLION,
      comment: secondaryInk
    },
    codeSurface
  );
  const heading = ensureContrast(HEADING_BLUE, background, BODY_TEXT_MIN_CONTRAST);
  const secondaryHeading = deriveSecondaryHeading(heading, background);
  const taskChecked = ensureContrast(TASK_CHECK_GREEN, background, BODY_TEXT_MIN_CONTRAST);
  const taskUnchecked = ensureContrast(TASK_CROSS_RED, background, BODY_TEXT_MIN_CONTRAST);
  const brokenLink = deriveBrokenLink(BROKEN_LINK_VERMILLION, linkAccent, background);
  return {
    ink,
    secondaryInk,
    heading,
    secondaryHeading,
    link: linkAccent,
    brokenLink,
    codeSurface,
    codeBlockSurface: codeSurface,
    codeBlockInk: ensureContrast(ink, codeSurface, BODY_TEXT_MIN_CONTRAST),
    rule,
    background,
    syntax,
    taskChecked,
    taskUnchecked,
    highContrast: false
  };
}

/** Documented `namedPalette`. */
function namedPalette(spec: ThemeSpec): ReadPalette {
  const background = spec.pageBackground;
  const ink = ensureContrast(spec.pageInk, background, BODY_TEXT_MIN_CONTRAST);
  const secondaryInk = deriveSecondaryInk(ink, background);
  const heading = ensureContrast(spec.heading, background, BODY_TEXT_MIN_CONTRAST);
  const secondaryHeading = deriveSecondaryHeading(heading, background);
  const linkColor = ensureContrast(spec.link, background, BODY_TEXT_MIN_CONTRAST);
  const rule = deriveRule(background, ink);
  const codeSurface = spec.codeSurface;
  const codeBlockSurface = spec.codeBlockSurface;
  const codeBlockInk = ensureContrast(spec.codeBlockInk, codeBlockSurface, BODY_TEXT_MIN_CONTRAST);
  const syntax = ensureSyntaxContrast(syntaxFromAnchors(spec.syntax), codeBlockSurface);
  const taskChecked = ensureContrast(spec.taskChecked, background, BODY_TEXT_MIN_CONTRAST);
  const taskUnchecked = ensureContrast(spec.taskUnchecked, background, BODY_TEXT_MIN_CONTRAST);
  const brokenLink = deriveBrokenLink(spec.taskUnchecked, linkColor, background);
  return {
    ink,
    secondaryInk,
    heading,
    secondaryHeading,
    link: linkColor,
    brokenLink,
    codeSurface,
    codeBlockSurface,
    codeBlockInk,
    rule,
    background,
    syntax,
    taskChecked,
    taskUnchecked,
    highContrast: false
  };
}

/** Derive a palette for a theme and system appearance inputs. */
export function derivePalette(
  foreground: Rgb,
  background: Rgb,
  accent: Rgb,
  highContrast: boolean,
  theme: ColorThemeId = 'automatic'
): ReadPalette {
  if (highContrast) return flattened(foreground, background);
  const descriptor = colorThemeDescriptor(theme);
  return descriptor.spec
    ? namedPalette(descriptor.spec)
    : automaticPalette(foreground, background, accent);
}

/** Resolve the ink color for a semantic text role. */
export function paletteInk(palette: ReadPalette, role: InkRole): Rgb {
  switch (role) {
    case 'primary':
      return palette.ink;
    case 'secondary':
      return palette.secondaryInk;
    case 'heading':
      return palette.heading;
    case 'heading-secondary':
      return palette.secondaryHeading;
  }
}

/** Convert a palette to CSS custom properties plus hex values for diagnostics. */
export function paletteToCssVariables(palette: ReadPalette): Record<string, string> {
  const hex = rgbToHex;
  return {
    '--cp-page-bg': hex(palette.background),
    '--cp-ink': hex(palette.ink),
    '--cp-secondary-ink': hex(palette.secondaryInk),
    '--cp-heading': hex(palette.heading),
    '--cp-heading-secondary': hex(palette.secondaryHeading),
    '--cp-link': hex(palette.link),
    '--cp-link-broken': hex(palette.brokenLink),
    '--cp-code-surface': hex(palette.codeSurface),
    '--cp-code-block-surface': hex(palette.codeBlockSurface),
    '--cp-code-block-ink': hex(palette.codeBlockInk),
    '--cp-rule': hex(palette.rule),
    '--cp-syntax-keyword': hex(palette.syntax.keyword),
    '--cp-syntax-type': hex(palette.syntax.typeName),
    '--cp-syntax-function': hex(palette.syntax.function),
    '--cp-syntax-string': hex(palette.syntax.string),
    '--cp-syntax-number': hex(palette.syntax.number),
    '--cp-syntax-comment': hex(palette.syntax.comment),
    '--cp-task-checked': hex(palette.taskChecked),
    '--cp-task-unchecked': hex(palette.taskUnchecked),
    '--cp-high-contrast': palette.highContrast ? '1' : '0'
  };
}
