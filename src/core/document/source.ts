/**
 * Raw-source styling model for the Edit view.
 *
 * The model produces semantic ranges over the exact Markdown body. CodeMirror
 * adapters apply decorations from these ranges without ever replacing text.
 */

import { parseMarkdown } from './markdown.js';
import { highlightCode, isSupportedLanguage } from './syntax.js';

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
  /** Documented `from` property value. */
  from: number;
  /** Documented `to` property value. */
  to: number;
  /** Documented `tag` property value. */
  tag: SourceTag;
  /** Documented `priority` property value. */
  priority: number;
}

/** Source model consumed by the editor adapter. */
export interface SourceDocument {
  /** Documented `ranges` property value. */
  ranges: SourceRange[];
  /** Documented `links` property value. */
  links: {
    /** Documented `destination` property value. */
    destination: string;
    /** Documented `from` property value. */
    from: number;
    /** Documented `to` property value. */
    to: number;
  }[];
}

/** Documented `AstNode` contract. */
interface AstNode {
  /** Documented `type` property value. */
  type: string;
  /** Documented `depth` property value. */
  depth?: number;
  /** Documented `ordered` property value. */
  ordered?: boolean;
  /** Documented `checked` property value. */
  checked?: boolean | null;
  /** Documented `url` property value. */
  url?: string;
  /** Documented `lang` property value. */
  lang?: string | null;
  /** Documented `value` property value. */
  value?: string;
  /** Documented `position` property value. */
  position?: {
    /** Documented `start` property value. */
    start: {
      /** Documented `offset` property value. */
      offset?: number;
    };
    /** Documented `end` property value. */
    end: {
      /** Documented `offset` property value. */
      offset?: number;
    };
  };
  /** Documented `children` property value. */
  children?: AstNode[];
}

/** Documented `hasClosingFence`. */
function hasClosingFence(slice: string, fence: string): boolean {
  const lines = slice.split('\n');
  if (lines.length < 2) return false;
  const char = fence[0]!;
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index]!.trim();
    if (line === '') continue;
    if (line.startsWith(char.repeat(fence.length)) && line.split('').every((c) => c === char)) {
      return true;
    }
  }
  return false;
}

/** Compute source styling ranges for a raw Markdown body. */
export function buildSourceDocument(body: string): SourceDocument {
  const root = parseMarkdown(body);
  const ranges: SourceRange[] = [];
  const links: {
    /** Documented `destination` property value. */
    destination: string;
    /** Documented `from` property value. */
    from: number;
    /** Documented `to` property value. */
    to: number;
  }[] = [];

  const add = (from: number, to: number, tag: SourceTag, priority = 1): void => {
    if (to > from) ranges.push({ from, to, tag, priority });
  };

  const walk = (node: AstNode): void => {
    const start = node.position?.start.offset ?? 0;
    const end = node.position?.end.offset ?? 0;
    const slice = body.slice(start, end);
    switch (node.type) {
      case 'heading': {
        const depth = Math.min(6, Math.max(1, node.depth ?? 1));
        add(start, end, `heading-${depth}` as SourceTag, 0);
        const markerEnd = body.indexOf(' ', start);
        if (markerEnd >= 0 && markerEnd < end) add(start, markerEnd + 1, 'markup', 5);
        break;
      }
      case 'strong': {
        const delimiter = slice.startsWith('**') ? '**' : slice.startsWith('__') ? '__' : null;
        if (delimiter && slice.endsWith(delimiter) && end - start > delimiter.length * 2) {
          add(start, start + delimiter.length, 'markup', 5);
          add(start + delimiter.length, end - delimiter.length, 'strong', 2);
          add(end - delimiter.length, end, 'markup', 5);
        } else {
          add(start, end, 'strong', 2);
        }
        break;
      }
      case 'emphasis': {
        const delimiter = slice.startsWith('*') ? '*' : slice.startsWith('_') ? '_' : null;
        if (delimiter && slice.endsWith(delimiter) && end - start > 2) {
          add(start, start + 1, 'markup', 5);
          add(start + 1, end - 1, 'emphasis', 2);
          add(end - 1, end, 'markup', 5);
        } else {
          add(start, end, 'emphasis', 2);
        }
        break;
      }
      case 'inlineCode': {
        const match = /^(`+)/u.exec(slice);
        const delimiter = match?.[1] ?? '`';
        if (slice.endsWith(delimiter) && end - start > delimiter.length * 2) {
          add(start, start + delimiter.length, 'markup', 5);
          add(start + delimiter.length, end - delimiter.length, 'code-span', 2);
          add(end - delimiter.length, end, 'markup', 5);
        } else {
          add(start, end, 'code-span', 2);
        }
        break;
      }
      case 'code': {
        const fenceMatch = /^ {0,3}(`{3,}|~{3,})/u.exec(slice);
        if (fenceMatch) {
          const fence = fenceMatch[1]!;
          if (!hasClosingFence(slice, fence)) break;
          add(start, end, 'code-block', 1);
          const firstLineEnd = body.indexOf('\n', start);
          if (firstLineEnd >= 0 && firstLineEnd < end) {
            add(start, firstLineEnd + 1, 'markup', 5);
          }
          const lastFenceStart = Math.max(start, body.lastIndexOf(charOf(fence), end - 1));
          const lastLineStart = body.lastIndexOf('\n', lastFenceStart - 1) + 1;
          if (lastLineStart > start && lastLineStart < end) {
            add(lastLineStart, end, 'markup', 5);
          }
          const value = node.value ?? '';
          const language = node.lang?.trim() ?? '';
          if (value !== '' && language !== '' && isSupportedLanguage(language)) {
            const valueStart = slice.indexOf(value);
            if (valueStart >= 0) {
              for (const token of highlightCode(value, language)) {
                add(
                  start + valueStart + token.from,
                  start + valueStart + token.to,
                  `syntax-${token.role}` as SourceTag,
                  3
                );
              }
            }
          }
        } else {
          add(start, end, 'code-block', 1);
          let cursor = start;
          for (const line of slice.split('\n')) {
            if (line.startsWith('    ')) add(cursor, cursor + 4, 'markup', 5);
            cursor += line.length + 1;
          }
        }
        break;
      }
      case 'blockquote': {
        add(start, end, 'quote', 0);
        let offset = start;
        for (const line of slice.split('\n')) {
          const marker = /^\s*>/u.exec(line);
          if (marker) add(offset + marker.index, offset + marker[0].length, 'markup', 5);
          offset += line.length + 1;
        }
        break;
      }
      case 'listItem': {
        const marker = /^(\s*)([-+*]|\d+[.)])(\s+)/u.exec(slice);
        if (marker) {
          const markerStart = start + (marker[1]?.length ?? 0);
          add(markerStart, markerStart + (marker[2]?.length ?? 1), 'list-marker', 4);
        }
        if (node.checked !== null && node.checked !== undefined) {
          const match = /\[[ xX]\]/u.exec(slice);
          if (match?.index !== undefined)
            add(start + match.index, start + match.index + 3, 'task-marker', 4);
        }
        break;
      }
      case 'link': {
        const labelEnd = body.indexOf('](', start);
        if (labelEnd >= 0 && labelEnd < end) {
          add(start, start + 1, 'markup', 5);
          add(start + 1, labelEnd, 'link-label', 3);
          add(labelEnd, labelEnd + 2, 'markup', 5);
          const destStart = body.indexOf('(', labelEnd) + 1;
          const destEnd = body.indexOf(')', destStart);
          if (destStart > 0 && destEnd > destStart) {
            add(destStart, destEnd, 'link-destination', 3);
            if (destEnd + 1 <= end) add(destEnd, destEnd + 1, 'markup', 5);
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

/** Documented `charOf`. */
function charOf(fence: string): string {
  return fence[0] ?? '`';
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
