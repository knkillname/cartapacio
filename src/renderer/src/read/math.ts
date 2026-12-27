/** Cached KaTeX formula rendering keyed by TeX, display mode, color, size, and scale. */

import katex from 'katex';

export interface MathRenderResult {
  key: string;
  html: string | null;
  error: string | null;
}

const cache = new Map<string, MathRenderResult>();
let renderCount = 0;

/** Build the stable cache key for one formula rendering context. */
export function mathCacheKey(
  tex: string,
  display: boolean,
  color: string,
  fontSize: number,
  scale: number
): string {
  const roundedSize = Math.round(fontSize * 100) / 100;
  const roundedScale = Math.round(scale * 100) / 100;
  return `${display ? 'display' : 'inline'}|${tex}|${color}|${roundedSize}|${roundedScale}`;
}

/** Render one formula with safe KaTeX settings and cache successful output. */
export function renderMath(
  tex: string,
  display: boolean,
  color: string,
  fontSize: number,
  scale: number
): MathRenderResult {
  const key = mathCacheKey(tex, display, color, fontSize, scale);
  const existing = cache.get(key);
  if (existing) return existing;
  renderCount += 1;
  try {
    const html = katex.renderToString(tex, {
      displayMode: display,
      throwOnError: true,
      trust: false,
      strict: 'ignore',
      output: 'htmlAndMathml'
    });
    const result: MathRenderResult = { key, html, error: null };
    cache.set(key, result);
    return result;
  } catch (error) {
    return {
      key,
      html: null,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

/** Diagnostics used by tests to verify cache reuse and fresh renders. */
export function mathRenderStats(): { renders: number; cacheSize: number } {
  return { renders: renderCount, cacheSize: cache.size };
}

/** Return cached keys in insertion order (used by tests/diagnostics). */
export function mathCacheKeys(): string[] {
  return [...cache.keys()];
}

/** Clear cached renderings and diagnostics counters (used by tests). */
export function clearMathCache(): void {
  cache.clear();
  renderCount = 0;
}
