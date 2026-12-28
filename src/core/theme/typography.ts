/** Semantic Read-view typography scale, roles, and spacing tokens. */

export const BODY_SCALE = 1.0;
/** Documented `H1_SCALE` constant. */
export const H1_SCALE = 1.75;
/** Documented `H2_SCALE` constant. */
export const H2_SCALE = 1.4;
/** Documented `H3_SCALE` constant. */
export const H3_SCALE = 1.2;
/** Documented `DEEP_HEADING_SCALE` constant. */
export const DEEP_HEADING_SCALE = 1.0;
/** Documented `CODE_SPAN_SCALE` constant. */
export const CODE_SPAN_SCALE = 0.9;
/** Documented `CODE_BLOCK_SCALE` constant. */
export const CODE_BLOCK_SCALE = 0.88;
/** Documented `BODY_LINE_HEIGHT` constant. */
export const BODY_LINE_HEIGHT = 1.5;
/** Documented `READ_MEASURE_WIDTH` constant. */
export const READ_MEASURE_WIDTH = 600;
/** Documented `READ_HORIZONTAL_MARGIN` constant. */
export const READ_HORIZONTAL_MARGIN = 28;
/** Documented `READ_VERTICAL_MARGIN` constant. */
export const READ_VERTICAL_MARGIN = 36;
/** Documented `DEFAULT_BODY_FONT_SIZE` constant. */
export const DEFAULT_BODY_FONT_SIZE = 16.0;
/** Documented `MATH_INLINE_SCALE` constant. */
export const MATH_INLINE_SCALE = 1.0;
/** Documented `MATH_DISPLAY_SCALE` constant. */
export const MATH_DISPLAY_SCALE = 1.15;

/** Documented `TextWeightName` type alias. */
export type TextWeightName = 'normal' | 'medium' | 'semibold' | 'bold';
/** Documented `TextWeight` contract. */
export interface TextWeight {
  /** Documented `name` property value. */
  name: TextWeightName;
  /** Documented `numeric` property value. */
  numeric: number;
}

/** Documented `TEXT_WEIGHTS` constant. */
export const TEXT_WEIGHTS: Record<TextWeightName, TextWeight> = {
  normal: { name: 'normal', numeric: 400 },
  medium: { name: 'medium', numeric: 500 },
  semibold: { name: 'semibold', numeric: 600 },
  bold: { name: 'bold', numeric: 700 }
};

/** Documented `HeadingStyle` contract. */
export interface HeadingStyle {
  /** Documented `scale` property value. */
  scale: number;
  /** Documented `weight` property value. */
  weight: TextWeight;
  /** Documented `ink` property value. */
  ink: 'heading' | 'heading-secondary';
}

/** Documented `ReadTypography` contract. */
export interface ReadTypography {
  /** Documented `bodyFontSize` property value. */
  bodyFontSize: number;
  /** Documented `headingScale` operation. */
  headingScale(level: number): number;
  /** Documented `headingStyle` operation. */
  headingStyle(level: number): HeadingStyle;
  /** Documented `headingPixelSize` operation. */
  headingPixelSize(level: number): number;
  /** Documented `codeSpanPixelSize` operation. */
  codeSpanPixelSize(): number;
  /** Documented `codeBlockPixelSize` operation. */
  codeBlockPixelSize(): number;
  /** Documented `lineHeight` operation. */
  lineHeight(): number;
  /** Documented `measure` operation. */
  measure(): number;
  /** Documented `horizontalMargin` operation. */
  horizontalMargin(): number;
  /** Documented `verticalMargin` operation. */
  verticalMargin(): number;
  /** Documented `spacingEm` operation. */
  spacingEm(em: number): number;
  /** Documented `headingSpacingAbove` operation. */
  headingSpacingAbove(level: number): number;
  /** Documented `headingSpacingBelow` operation. */
  headingSpacingBelow(level: number): number;
  /** Documented `paragraphSpacing` operation. */
  paragraphSpacing(): number;
  /** Documented `blockSpacing` operation. */
  blockSpacing(): number;
  /** Documented `ruleSpacing` operation. */
  ruleSpacing(): number;
  /** Documented `quoteIndent` operation. */
  quoteIndent(depth: number): number;
  /** Documented `listHangingIndent` operation. */
  listHangingIndent(): number;
  /** Documented `listLeftMargin` operation. */
  listLeftMargin(depth: number): number;
  /** Documented `blockInset` operation. */
  blockInset(): number;
  /** Documented `quoteRuleWidth` operation. */
  quoteRuleWidth(): number;
  /** Documented `ruleThickness` operation. */
  ruleThickness(highContrast: boolean): number;
  /** Documented `mathFontSize` operation. */
  mathFontSize(display: boolean): number;
}

/** Documented `roundSpacing`. */
function roundSpacing(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.max(0, Math.round(value));
}

/** Create typography tokens from an effective body font size. */
export function createReadTypography(
  bodyFontSize: number = DEFAULT_BODY_FONT_SIZE
): ReadTypography {
  const size =
    Number.isFinite(bodyFontSize) && bodyFontSize > 0 ? bodyFontSize : DEFAULT_BODY_FONT_SIZE;
  const spacingEm = (em: number): number => roundSpacing(size * em);
  return {
    bodyFontSize: size,
    /** Documented `headingScale` operation. */
    headingScale(level: number): number {
      return level === 1
        ? H1_SCALE
        : level === 2
          ? H2_SCALE
          : level === 3
            ? H3_SCALE
            : DEEP_HEADING_SCALE;
    },
    /** Documented `headingStyle` operation. */
    headingStyle(level: number): HeadingStyle {
      const scale = this.headingScale(level);
      if (level >= 1 && level <= 4) {
        return {
          scale,
          weight: level <= 3 ? TEXT_WEIGHTS.bold : TEXT_WEIGHTS.semibold,
          ink: 'heading'
        };
      }
      if (level === 5) return { scale, weight: TEXT_WEIGHTS.semibold, ink: 'heading-secondary' };
      return { scale, weight: TEXT_WEIGHTS.medium, ink: 'heading-secondary' };
    },
    /** Documented `headingPixelSize` operation. */
    headingPixelSize(level: number): number {
      return size * this.headingScale(level);
    },
    codeSpanPixelSize: () => size * CODE_SPAN_SCALE,
    codeBlockPixelSize: () => size * CODE_BLOCK_SCALE,
    lineHeight: () => BODY_LINE_HEIGHT,
    measure: () => READ_MEASURE_WIDTH,
    horizontalMargin: () => READ_HORIZONTAL_MARGIN,
    verticalMargin: () => READ_VERTICAL_MARGIN,
    spacingEm,
    /** Documented `headingSpacingAbove` operation. */
    headingSpacingAbove(level: number): number {
      return spacingEm(
        level === 1
          ? 1.6
          : level === 2
            ? 1.35
            : level === 3
              ? 1.15
              : level === 4
                ? 1.0
                : level === 5
                  ? 0.9
                  : 0.8
      );
    },
    /** Documented `headingSpacingBelow` operation. */
    headingSpacingBelow(level: number): number {
      return spacingEm(
        level === 1
          ? 0.6
          : level === 2
            ? 0.5
            : level === 3
              ? 0.4
              : level === 4
                ? 0.35
                : level === 5
                  ? 0.3
                  : 0.25
      );
    },
    paragraphSpacing: () => spacingEm(0.35),
    blockSpacing: () => spacingEm(0.6),
    ruleSpacing: () => spacingEm(0.9),
    quoteIndent: (depth: number) => spacingEm(1.25) * Math.max(0, depth),
    listHangingIndent: () => spacingEm(1.25),
    listLeftMargin: (depth: number) => spacingEm(1.5) * Math.max(0, depth) + spacingEm(1.25),
    blockInset: () => spacingEm(0.85),
    quoteRuleWidth: () => Math.min(4, Math.max(2, roundSpacing(Math.round(size * 0.2)))),
    ruleThickness: (highContrast: boolean) => (highContrast ? 2 : 1),
    mathFontSize: (display: boolean) => size * (display ? MATH_DISPLAY_SCALE : MATH_INLINE_SCALE)
  };
}

/** Convert typography tokens to CSS custom properties. */
export function typographyToCssVariables(typography: ReadTypography): Record<string, string> {
  return {
    '--cp-body-size': `${typography.bodyFontSize}px`,
    '--cp-body-line-height': String(typography.lineHeight()),
    '--cp-read-measure': `${typography.measure()}px`,
    '--cp-h1-size': `${typography.headingPixelSize(1)}px`,
    '--cp-h2-size': `${typography.headingPixelSize(2)}px`,
    '--cp-h3-size': `${typography.headingPixelSize(3)}px`,
    '--cp-code-span-size': `${typography.codeSpanPixelSize()}px`,
    '--cp-code-block-size': `${typography.codeBlockPixelSize()}px`,
    '--cp-heading-space-above': `${typography.headingSpacingAbove(2)}px`,
    '--cp-heading-space-below': `${typography.headingSpacingBelow(2)}px`,
    '--cp-paragraph-space': `${typography.paragraphSpacing()}px`,
    '--cp-block-space': `${typography.blockSpacing()}px`
  };
}
