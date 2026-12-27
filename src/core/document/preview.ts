/**
 * UI-independent preview types and link presentation states shared by Read
 * view and capabilities.
 */

import type { Root } from 'mdast';
import { collectHeadings, type HeadingEntry } from './markdown.js';

/** Link presentation state shown in Read/Edit views. */
export type LinkState =
  { kind: 'available' } | { kind: 'broken'; reason: string; description: string };

/** Build an available link state. */
export function availableLink(): LinkState {
  return { kind: 'available' };
}

/** Build a broken link state with a short accessible description. */
export function brokenLink(reason: string, description: string): LinkState {
  return { kind: 'broken', reason, description };
}

/** Return whether a link state is broken. */
export function isBrokenLink(state: LinkState): boolean {
  return state.kind === 'broken';
}

/** Preview headings for a parsed document. */
export function previewHeadings(root: Root): HeadingEntry[] {
  return collectHeadings(root);
}
