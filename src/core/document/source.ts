/**
 * Raw-source styling model for the Edit view.
 *
 * The model produces non-overlapping semantic ranges over the exact Markdown
 * body. CodeMirror adapters apply decorations from these ranges without ever
 * replacing document text.
 */

import { parseMarkdown } from './markdown.js';

/** Semantic styling roles available to source decorations. */
export type SourceTag =
  | 'heading-1'
  | 'heading-2'
  | 'heading-3'
  | 'heading-4'
  | 'heading-5'
  | 'heading-6'
  | 'strong'
  | 'emphasis'
  | 'code-span'
  | 'code-block'
  | 'quote'
  | 'list-marker'
  | 'task-marker'
  | 'link-label'
  | 'link-destination'
  | 'thematic-break'
  | 'markup'
  | 'syntax-keyword'
  | 'syntax-type'
  | 'syntax-function'
  | 'syntax-string'
  | 'syntax-number'
  | 'syntax-comment';

/** One styled range; offsets are UTF-16 indices into the raw body. */
export interface SourceRange {
  from: number;
  to: number;
  tag: SourceTag;
  priority: number;
}

/** Source model consumed by the editor adapter. */
export interface SourceDocument {
  ranges: SourceRange[];
  links: { destination: string; from: number; to: number }[];
}

interface AstNode {
  type: string;
  depth?: number;
  ordered?: boolean;
  checked?: boolean | null;
  url?: string;
  position?: { start: { offset?: number }; end: { offset?: number } };
  children?: AstNode[];
}

/** Compute source styling ranges for a raw Markdown body. */
export function buildSourceDocument(body: string): SourceDocument {
  const root = parseMarkdown(body);
  const ranges: SourceRange[] = [];
  const links: { destination: string; from: number; to: number }[] = [];

  const add = (from: number, to: number, tag: SourceTag, priority = 1): void => {
    if (to > from) ranges.push({ from, to, tag, priority });
  };

  const walk = (node: AstNode): void => {
    const start = node.position?.start.offset ?? 0;
    const end = node.position?.end.offset ?? 0;
    switch (node.type) {
      case 'heading': {
        const depth = Math.min(6, Math.max(1, node.depth ?? 1));
        add(start, end, `heading-${depth}` as SourceTag, 0);
        const markerEnd = body.indexOf(' ', start);
        if (markerEnd >= 0 && markerEnd < end) add(start, markerEnd + 1, 'markup', 5);
        break;
      }
      case 'strong':
        add(start, end, 'strong', 2);
        break;
      case 'emphasis':
        add(start, end, 'emphasis', 2);
        break;
      case 'inlineCode':
        add(start, end, 'code-span', 2);
        break;
      case 'code':
        add(start, end, 'code-block', 1);
        break;
      case 'blockquote':
        add(start, end, 'quote', 0);
        break;
      case 'listItem':
        if (node.checked !== null && node.checked !== undefined) {
          const slice = body.slice(start, end);
          const match = /\[[ xX]\]/u.exec(slice);
          if (match?.index !== undefined)
            add(start + match.index, start + match.index + 3, 'task-marker', 4);
        }
        break;
      case 'link': {
        const labelEnd = body.indexOf('](', start);
        if (labelEnd >= 0 && labelEnd < end) {
          add(start + 1, labelEnd, 'link-label', 3);
          const destStart = body.indexOf('(', labelEnd) + 1;
          const destEnd = body.indexOf(')', destStart);
          if (destStart > 0 && destEnd > destStart) {
            add(destStart, destEnd, 'link-destination', 3);
            links.push({ destination: node.url ?? '', from: destStart, to: destEnd });
          }
        }
        break;
      }
      case 'thematicBreak':
        add(start, end, 'thematic-break', 1);
        break;
      default:
        break;
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(root as unknown as AstNode);
  ranges.sort((a, b) => a.from - b.from || b.priority - a.priority || a.to - b.to);
  return { ranges, links };
}

/** Resolve overlapping source ranges by higher priority then earlier range. */
export function nonOverlappingRanges(ranges: SourceRange[]): SourceRange[] {
  const sorted = [...ranges].sort(
    (a, b) => b.priority - a.priority || a.from - b.from || a.to - b.to
  );
  const accepted: SourceRange[] = [];
  for (const candidate of sorted) {
    const overlaps = accepted.some((r) => candidate.from < r.to && candidate.to > r.from);
    if (!overlaps) accepted.push(candidate);
  }
  return accepted.sort((a, b) => a.from - b.from);
}
