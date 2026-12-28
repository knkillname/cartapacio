/**
 * App-wide color themes, polarity metadata, and static named theme palettes.
 * Tokens mirror the reference implementation's fifteen themes.
 */

import { rgb, type Rgb } from './color.js';

/** Documented `ThemePolarity` type alias. */
export type ThemePolarity = 'light' | 'dark';

/** Documented `SyntaxAnchorPalette` contract. */
export interface SyntaxAnchorPalette {
  /** Documented `keyword` property value. */
  keyword: Rgb;
  /** Documented `type_name` property value. */
  type_name: Rgb;
  /** Documented `function` property value. */
  function: Rgb;
  /** Documented `string` property value. */
  string: Rgb;
  /** Documented `number` property value. */
  number: Rgb;
  /** Documented `comment` property value. */
  comment: Rgb;
}

/** Static semantic colors for one named theme before contrast enforcement. */
export interface ThemeSpec {
  /** Documented `polarity` property value. */
  polarity: ThemePolarity;
  /** Documented `pageBackground` property value. */
  pageBackground: Rgb;
  /** Documented `pageInk` property value. */
  pageInk: Rgb;
  /** Documented `codeSurface` property value. */
  codeSurface: Rgb;
  /** Documented `codeBlockSurface` property value. */
  codeBlockSurface: Rgb;
  /** Documented `codeBlockInk` property value. */
  codeBlockInk: Rgb;
  /** Documented `heading` property value. */
  heading: Rgb;
  /** Documented `link` property value. */
  link: Rgb;
  /** Documented `taskChecked` property value. */
  taskChecked: Rgb;
  /** Documented `taskUnchecked` property value. */
  taskUnchecked: Rgb;
  /** Documented `syntax` property value. */
  syntax: SyntaxAnchorPalette;
}

/** Documented `ColorThemeId` type alias. */
export type ColorThemeId =
  | 'automatic'
  | 'dracula'
  | 'github-dark'
  | 'github-light'
  | 'gruvbox-dark'
  | 'gruvbox-light'
  | 'idle-dark'
  | 'idle-new'
  | 'monokai'
  | 'one-dark'
  | 'one-light'
  | 'solarized-dark'
  | 'solarized-light'
  | 'zim-dark'
  | 'zim-light';

/** Documented `ColorThemeDescriptor` contract. */
export interface ColorThemeDescriptor {
  /** Documented `id` property value. */
  id: ColorThemeId;
  /** Documented `label` property value. */
  label: string;
  /** Documented `polarity` property value. */
  polarity: ThemePolarity | null;
  /** Documented `spec` property value. */
  spec: ThemeSpec | null;
}

/** Documented `spec`. */
function spec(
  polarity: ThemePolarity,
  pageBackground: Rgb,
  pageInk: Rgb,
  codeSurface: Rgb,
  codeBlockSurface: Rgb,
  codeBlockInk: Rgb,
  heading: Rgb,
  link: Rgb,
  taskChecked: Rgb,
  taskUnchecked: Rgb,
  syntax: SyntaxAnchorPalette
): ThemeSpec {
  return {
    polarity,
    pageBackground,
    pageInk,
    codeSurface,
    codeBlockSurface,
    codeBlockInk,
    heading,
    link,
    taskChecked,
    taskUnchecked,
    syntax
  };
}

/** Documented `syn`. */
function syn(
  keyword: Rgb,
  type_name: Rgb,
  fn: Rgb,
  string: Rgb,
  number: Rgb,
  comment: Rgb
): SyntaxAnchorPalette {
  return { keyword, type_name, function: fn, string, number, comment };
}

/** Theme descriptors keyed by id. */
export const THEME_DESCRIPTORS: Record<ColorThemeId, ColorThemeDescriptor> = {
  automatic: { id: 'automatic', label: 'Automatic', polarity: null, spec: null },
  dracula: {
    id: 'dracula',
    label: 'Dracula',
    polarity: 'dark',
    spec: spec(
      'dark',
      rgb(0x28, 0x2a, 0x36),
      rgb(0xf8, 0xf8, 0xf2),
      rgb(0x39, 0x3a, 0x45),
      rgb(0x21, 0x22, 0x2c),
      rgb(0xf8, 0xf8, 0xf2),
      rgb(0x8b, 0xe9, 0xfd),
      rgb(0x8b, 0xe9, 0xfd),
      rgb(0x50, 0xfa, 0x7b),
      rgb(0xff, 0x55, 0x55),
      syn(
        rgb(0xff, 0x79, 0xc6),
        rgb(0x8b, 0xe9, 0xfd),
        rgb(0x50, 0xfa, 0x7b),
        rgb(0xf1, 0xfa, 0x8c),
        rgb(0xbd, 0x93, 0xf9),
        rgb(0x62, 0x72, 0xa4)
      )
    )
  },
  'github-dark': {
    id: 'github-dark',
    label: 'GitHub Dark',
    polarity: 'dark',
    spec: spec(
      'dark',
      rgb(0x0d, 0x11, 0x17),
      rgb(0xe6, 0xed, 0xf3),
      rgb(0x1f, 0x26, 0x30),
      rgb(0x16, 0x1b, 0x22),
      rgb(0xe6, 0xed, 0xf3),
      rgb(0x58, 0xa6, 0xff),
      rgb(0x58, 0xa6, 0xff),
      rgb(0x3f, 0xb9, 0x50),
      rgb(0xf8, 0x51, 0x49),
      syn(
        rgb(0xff, 0x7b, 0x72),
        rgb(0xff, 0xa6, 0x57),
        rgb(0xd2, 0xa8, 0xff),
        rgb(0xa5, 0xd6, 0xff),
        rgb(0x79, 0xc0, 0xff),
        rgb(0x8b, 0x94, 0x9e)
      )
    )
  },
  'github-light': {
    id: 'github-light',
    label: 'GitHub Light',
    polarity: 'light',
    spec: spec(
      'light',
      rgb(0xff, 0xff, 0xff),
      rgb(0x1f, 0x23, 0x28),
      rgb(0xea, 0xee, 0xf2),
      rgb(0xf6, 0xf8, 0xfa),
      rgb(0x1f, 0x23, 0x28),
      rgb(0x09, 0x69, 0xda),
      rgb(0x09, 0x69, 0xda),
      rgb(0x1a, 0x7f, 0x37),
      rgb(0xcf, 0x22, 0x2e),
      syn(
        rgb(0xcf, 0x22, 0x2e),
        rgb(0x95, 0x38, 0x00),
        rgb(0x82, 0x50, 0xdf),
        rgb(0x0a, 0x30, 0x69),
        rgb(0x05, 0x50, 0xae),
        rgb(0x6e, 0x77, 0x81)
      )
    )
  },
  'gruvbox-dark': {
    id: 'gruvbox-dark',
    label: 'Gruvbox Dark',
    polarity: 'dark',
    spec: spec(
      'dark',
      rgb(0x28, 0x28, 0x28),
      rgb(0xeb, 0xdb, 0xb2),
      rgb(0x38, 0x36, 0x33),
      rgb(0x1d, 0x20, 0x21),
      rgb(0xeb, 0xdb, 0xb2),
      rgb(0x83, 0xa5, 0x98),
      rgb(0x83, 0xa5, 0x98),
      rgb(0xb8, 0xbb, 0x26),
      rgb(0xfb, 0x49, 0x34),
      syn(
        rgb(0xfb, 0x49, 0x34),
        rgb(0xfa, 0xbd, 0x2f),
        rgb(0x83, 0xa5, 0x98),
        rgb(0xb8, 0xbb, 0x26),
        rgb(0xd3, 0x86, 0x9b),
        rgb(0x92, 0x83, 0x74)
      )
    )
  },
  'gruvbox-light': {
    id: 'gruvbox-light',
    label: 'Gruvbox Light',
    polarity: 'light',
    spec: spec(
      'light',
      rgb(0xfb, 0xf1, 0xc7),
      rgb(0x3c, 0x38, 0x36),
      rgb(0xfd, 0xf5, 0xcf),
      rgb(0xf2, 0xe5, 0xbc),
      rgb(0x3c, 0x38, 0x36),
      rgb(0x07, 0x66, 0x78),
      rgb(0x07, 0x66, 0x78),
      rgb(0x79, 0x74, 0x0e),
      rgb(0x9d, 0x00, 0x06),
      syn(
        rgb(0x9d, 0x00, 0x06),
        rgb(0xb5, 0x76, 0x14),
        rgb(0x07, 0x66, 0x78),
        rgb(0x79, 0x74, 0x0e),
        rgb(0x8f, 0x3f, 0x71),
        rgb(0x92, 0x83, 0x74)
      )
    )
  },
  'idle-dark': {
    id: 'idle-dark',
    label: 'IDLE Dark',
    polarity: 'dark',
    spec: spec(
      'dark',
      rgb(0x00, 0x22, 0x40),
      rgb(0xff, 0xff, 0xff),
      rgb(0x16, 0x3e, 0x4a),
      rgb(0x00, 0x1a, 0x33),
      rgb(0xff, 0xff, 0xff),
      rgb(0x5e, 0x5e, 0xff),
      rgb(0x5e, 0x5e, 0xff),
      rgb(0x02, 0xff, 0x02),
      rgb(0xff, 0x4d, 0x4d),
      syn(
        rgb(0xff, 0x80, 0x00),
        rgb(0xff, 0x00, 0xff),
        rgb(0x5e, 0x5e, 0xff),
        rgb(0x02, 0xff, 0x02),
        rgb(0xff, 0xb3, 0xb3),
        rgb(0xdd, 0x00, 0x00)
      )
    )
  },
  'idle-new': {
    id: 'idle-new',
    label: 'IDLE New',
    polarity: 'light',
    spec: spec(
      'light',
      rgb(0xff, 0xff, 0xff),
      rgb(0x00, 0x00, 0x00),
      rgb(0xec, 0xec, 0xec),
      rgb(0xf7, 0xf7, 0xf7),
      rgb(0x00, 0x00, 0x00),
      rgb(0x00, 0x00, 0xff),
      rgb(0x00, 0x00, 0xff),
      rgb(0x00, 0xaa, 0x00),
      rgb(0xdd, 0x00, 0x00),
      syn(
        rgb(0xff, 0x77, 0x00),
        rgb(0x90, 0x00, 0x90),
        rgb(0x00, 0x00, 0xff),
        rgb(0x00, 0xaa, 0x00),
        rgb(0x77, 0x00, 0x00),
        rgb(0xdd, 0x00, 0x00)
      )
    )
  },
  monokai: {
    id: 'monokai',
    label: 'Monokai',
    polarity: 'dark',
    spec: spec(
      'dark',
      rgb(0x27, 0x28, 0x22),
      rgb(0xf8, 0xf8, 0xf2),
      rgb(0x38, 0x39, 0x33),
      rgb(0x1e, 0x1f, 0x1a),
      rgb(0xf8, 0xf8, 0xf2),
      rgb(0x66, 0xd9, 0xef),
      rgb(0x66, 0xd9, 0xef),
      rgb(0xa6, 0xe2, 0x2e),
      rgb(0xf9, 0x26, 0x72),
      syn(
        rgb(0xf9, 0x26, 0x72),
        rgb(0x66, 0xd9, 0xef),
        rgb(0xa6, 0xe2, 0x2e),
        rgb(0xe6, 0xdb, 0x74),
        rgb(0xae, 0x81, 0xff),
        rgb(0x75, 0x71, 0x5e)
      )
    )
  },
  'one-dark': {
    id: 'one-dark',
    label: 'One Dark',
    polarity: 'dark',
    spec: spec(
      'dark',
      rgb(0x28, 0x2c, 0x34),
      rgb(0xab, 0xb2, 0xbf),
      rgb(0x32, 0x37, 0x3f),
      rgb(0x21, 0x25, 0x2b),
      rgb(0xab, 0xb2, 0xbf),
      rgb(0x61, 0xaf, 0xef),
      rgb(0x61, 0xaf, 0xef),
      rgb(0x98, 0xc3, 0x79),
      rgb(0xe0, 0x6c, 0x75),
      syn(
        rgb(0xc6, 0x78, 0xdd),
        rgb(0xe5, 0xc0, 0x7b),
        rgb(0x61, 0xaf, 0xef),
        rgb(0x98, 0xc3, 0x79),
        rgb(0xd1, 0x9a, 0x66),
        rgb(0x5c, 0x63, 0x70)
      )
    )
  },
  'one-light': {
    id: 'one-light',
    label: 'One Light',
    polarity: 'light',
    spec: spec(
      'light',
      rgb(0xfa, 0xfa, 0xfa),
      rgb(0x38, 0x3a, 0x42),
      rgb(0xe7, 0xe7, 0xe7),
      rgb(0xf0, 0xf0, 0xf0),
      rgb(0x38, 0x3a, 0x42),
      rgb(0x40, 0x78, 0xf2),
      rgb(0x40, 0x78, 0xf2),
      rgb(0x50, 0xa1, 0x4f),
      rgb(0xe4, 0x56, 0x49),
      syn(
        rgb(0xa6, 0x26, 0xa4),
        rgb(0x01, 0x84, 0xbc),
        rgb(0x40, 0x78, 0xf2),
        rgb(0x50, 0xa1, 0x4f),
        rgb(0x98, 0x68, 0x01),
        rgb(0xa0, 0xa1, 0xa7)
      )
    )
  },
  'solarized-dark': {
    id: 'solarized-dark',
    label: 'Solarized Dark',
    polarity: 'dark',
    spec: spec(
      'dark',
      rgb(0x00, 0x2b, 0x36),
      rgb(0x93, 0xa1, 0xa1),
      rgb(0x00, 0x1d, 0x26),
      rgb(0x07, 0x36, 0x42),
      rgb(0x93, 0xa1, 0xa1),
      rgb(0x26, 0x8b, 0xd2),
      rgb(0x26, 0x8b, 0xd2),
      rgb(0x85, 0x99, 0x00),
      rgb(0xdc, 0x32, 0x2f),
      syn(
        rgb(0x85, 0x99, 0x00),
        rgb(0x6c, 0x71, 0xc4),
        rgb(0x26, 0x8b, 0xd2),
        rgb(0x2a, 0xa1, 0x98),
        rgb(0xd3, 0x36, 0x82),
        rgb(0x58, 0x6e, 0x75)
      )
    )
  },
  'solarized-light': {
    id: 'solarized-light',
    label: 'Solarized Light',
    polarity: 'light',
    spec: spec(
      'light',
      rgb(0xfd, 0xf6, 0xe3),
      rgb(0x58, 0x6e, 0x75),
      rgb(0xff, 0xfb, 0xea),
      rgb(0xee, 0xe8, 0xd5),
      rgb(0x58, 0x6e, 0x75),
      rgb(0x26, 0x8b, 0xd2),
      rgb(0x26, 0x8b, 0xd2),
      rgb(0x85, 0x99, 0x00),
      rgb(0xdc, 0x32, 0x2f),
      syn(
        rgb(0x85, 0x99, 0x00),
        rgb(0x6c, 0x71, 0xc4),
        rgb(0x26, 0x8b, 0xd2),
        rgb(0x2a, 0xa1, 0x98),
        rgb(0xd3, 0x36, 0x82),
        rgb(0x93, 0xa1, 0xa1)
      )
    )
  },
  'zim-dark': {
    id: 'zim-dark',
    label: 'Zim Dark',
    polarity: 'dark',
    spec: spec(
      'dark',
      rgb(0x2e, 0x34, 0x36),
      rgb(0xee, 0xee, 0xec),
      rgb(0x3d, 0x42, 0x44),
      rgb(0x23, 0x28, 0x2a),
      rgb(0xd3, 0xd7, 0xcf),
      rgb(0x73, 0xd2, 0x16),
      rgb(0x72, 0x9f, 0xcf),
      rgb(0x73, 0xd2, 0x16),
      rgb(0xef, 0x29, 0x29),
      syn(
        rgb(0xef, 0x29, 0x29),
        rgb(0xad, 0x7f, 0xa8),
        rgb(0xfc, 0xaf, 0x3e),
        rgb(0x8a, 0xe2, 0x34),
        rgb(0x72, 0x9f, 0xcf),
        rgb(0xba, 0xbd, 0xb6)
      )
    )
  },
  'zim-light': {
    id: 'zim-light',
    label: 'Zim Light',
    polarity: 'light',
    spec: spec(
      'light',
      rgb(0xff, 0xff, 0xff),
      rgb(0x2e, 0x34, 0x36),
      rgb(0xf1, 0xf1, 0xef),
      rgb(0xe5, 0xe5, 0xe2),
      rgb(0x2e, 0x34, 0x36),
      rgb(0x4e, 0x9a, 0x06),
      rgb(0x34, 0x65, 0xa4),
      rgb(0x4e, 0x9a, 0x06),
      rgb(0xcc, 0x00, 0x00),
      syn(
        rgb(0xa4, 0x00, 0x00),
        rgb(0x75, 0x50, 0x7b),
        rgb(0xce, 0x5c, 0x00),
        rgb(0x4e, 0x9a, 0x06),
        rgb(0x34, 0x65, 0xa4),
        rgb(0x55, 0x57, 0x53)
      )
    )
  }
};

/** All supported color themes in canonical alphabetical order. */
export const COLOR_THEMES: readonly ColorThemeId[] = [
  'automatic',
  'dracula',
  'github-dark',
  'github-light',
  'gruvbox-dark',
  'gruvbox-light',
  'idle-dark',
  'idle-new',
  'monokai',
  'one-dark',
  'one-light',
  'solarized-dark',
  'solarized-light',
  'zim-dark',
  'zim-light'
];

/** Resolve a stored theme id or legacy alias. */
export function colorThemeFromId(value: string): ColorThemeId | null {
  if (value === 'colorblind-safe') return 'automatic';
  if (value === 'idle-classic') return 'idle-new';
  return (COLOR_THEMES as readonly string[]).includes(value) ? (value as ColorThemeId) : null;
}

/** Return descriptor for a theme id. */
export function colorThemeDescriptor(id: ColorThemeId): ColorThemeDescriptor {
  return THEME_DESCRIPTORS[id];
}

/** Return label for a theme id. */
export function colorThemeLabel(id: ColorThemeId): string {
  return THEME_DESCRIPTORS[id].label;
}

/** Return fixed light/dark polarity for named themes, null for Automatic. */
export function colorThemePolarity(id: ColorThemeId): ThemePolarity | null {
  return THEME_DESCRIPTORS[id].polarity;
}

/** Return named theme specs sorted by localized/display label. */
export function themesSortedByLabel(
  labels: Partial<Record<ColorThemeId, string>> = {}
): ColorThemeId[] {
  return [...COLOR_THEMES].sort((left, right) => {
    const a = labels[left] ?? colorThemeLabel(left);
    const b = labels[right] ?? colorThemeLabel(right);
    return a.localeCompare(b);
  });
}
