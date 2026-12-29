/**
 * Strict CommonMark parsing and document model helpers.
 *
 * Baseline parsing enables CommonMark plus task-list markers. Table, math, and
 * GitHub Markdown extensions are enabled only when the caller's active
 * capability/plugin state requests them, so disabled syntax stays ordinary
 * Markdown or literal text.
 */

import type {
  Code,
  Heading,
  Image,
  Link,
  ListItem,
  Parent,
  PhrasingContent,
  Root,
  RootContent
} from 'mdast';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmAutolinkLiteralFromMarkdown } from 'mdast-util-gfm-autolink-literal';
import { gfmFootnoteFromMarkdown } from 'mdast-util-gfm-footnote';
import { gfmStrikethroughFromMarkdown } from 'mdast-util-gfm-strikethrough';
import { gfmTaskListItemFromMarkdown } from 'mdast-util-gfm-task-list-item';
import { gfmTableFromMarkdown } from 'mdast-util-gfm-table';
import { mathFromMarkdown } from 'mdast-util-math';
import { gfmAutolinkLiteral } from 'micromark-extension-gfm-autolink-literal';
import { gfmFootnote } from 'micromark-extension-gfm-footnote';
import { gfmStrikethrough } from 'micromark-extension-gfm-strikethrough';
import { gfmTaskListItem } from 'micromark-extension-gfm-task-list-item';
import { gfmTable } from 'micromark-extension-gfm-table';
import { math } from 'micromark-extension-math';
import type { Extension } from 'micromark-util-types';
import { normalizeGithubMarkdown } from './github-markdown.js';

/** Capability-driven parser switches. */
export interface MarkdownFeatures {
  /** Documented `tables` property value. */
  tables?: boolean;
  /** Documented `math` property value. */
  math?: boolean;
  /** Documented `githubMarkdown` property value. */
  githubMarkdown?: boolean;
}

/** Heading metadata used for TOC entries and heading navigation. */
export interface HeadingEntry {
  /** Documented `level` property value. */
  level: number;
  /** Documented `text` property value. */
  text: string;
  /** Documented `ordinal` property value. */
  ordinal: number;
  /** Documented `offset` property value. */
  offset: number;
}

/** Extracted link or image destination with source position. */
export interface LinkEntry {
  /** Documented `kind` property value. */
  kind: 'link' | 'image';
  /** Documented `destination` property value. */
  destination: string;
  /** Documented `title` property value. */
  title: string | null;
  /** Documented `start` property value. */
  start: number;
  /** Documented `end` property value. */
  end: number;
}

/** Task list marker found in a Markdown body. */
export interface TaskEntry {
  /** Documented `markerStart` property value. */
  markerStart: number;
  /** Documented `markerEnd` property value. */
  markerEnd: number;
  /** Documented `checked` property value. */
  checked: boolean;
  /** Documented `text` property value. */
  text: string;
}

/** Parse a note body with strict CommonMark and gated extensions. */
export function parseMarkdown(body: string, features: MarkdownFeatures = {}): Root {
  const micromarkExtensions: Extension[] = [gfmTaskListItem()];
  const mdastExtensions: unknown[] = [gfmTaskListItemFromMarkdown()];
  if (features.tables) {
    micromarkExtensions.push(gfmTable());
    mdastExtensions.push(gfmTableFromMarkdown());
  }
  if (features.math) {
    micromarkExtensions.push(math());
    mdastExtensions.push(mathFromMarkdown());
  }
  if (features.githubMarkdown) {
    micromarkExtensions.push(gfmStrikethrough(), gfmAutolinkLiteral(), gfmFootnote());
    mdastExtensions.push(
      gfmStrikethroughFromMarkdown(),
      gfmAutolinkLiteralFromMarkdown(),
      gfmFootnoteFromMarkdown()
    );
  }
  const root = fromMarkdown(body, {
    extensions: micromarkExtensions,
    mdastExtensions: mdastExtensions as never
  });
  if (features.math) normalizeMathNodes(root as unknown as AstNode, body);
  if (features.githubMarkdown) normalizeGithubMarkdown(root, body);
  else restoreFootnoteLikeReferences(root as unknown as AstNode, body);
  return root;
}

/** Keep disabled footnote-like references and definitions visible as literal source text. */
function restoreFootnoteLikeReferences(node: AstNode, body: string): void {
  if (!node.children) return;
  const next: AstNode[] = [];
  for (const child of node.children) {
    const identifier = typeof child.identifier === 'string' ? child.identifier : '';
    if (
      (child.type === 'linkReference' || child.type === 'definition') &&
      identifier.startsWith('^')
    ) {
      const start = child.position?.start.offset;
      const end = child.position?.end.offset;
      const fallback =
        child.type === 'definition'
          ? `[${child.label ?? identifier}]:`
          : `[${child.label ?? identifier}]`;
      const raw = start !== undefined && end !== undefined ? body.slice(start, end) : fallback;
      if (child.type === 'definition') {
        next.push({ type: 'paragraph', children: [{ type: 'text', value: raw }] });
      } else {
        next.push({ type: 'text', value: raw });
      }
      continue;
    }
    restoreFootnoteLikeReferences(child, body);
    next.push(child);
  }
  node.children = next;
}

/** Documented `isDoubleDollarMath`. */
function isDoubleDollarMath(body: string, node: AstNode): boolean {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  if (start === undefined || end === undefined) return false;
  const source = body.slice(start, end).trim();
  return source.startsWith('$$') && source.endsWith('$$');
}

/** Convert same-line $$...$$ paragraphs to block math nodes and mark inline display math. */
function normalizeMathNodes(node: AstNode, body: string): void {
  if (node.type === 'paragraph' && node.children && node.children.length === 1) {
    const child = node.children[0]!;
    if (child.type === 'inlineMath' && isDoubleDollarMath(body, child)) {
      node.type = 'math';
      node.value = child.value;
      delete node.children;
      return;
    }
  }
  if (node.type === 'inlineMath' && isDoubleDollarMath(body, node)) {
    node.mathDisplay = true;
  }
  for (const child of node.children ?? []) normalizeMathNodes(child, body);
}

/** Recursively visit mdast nodes depth-first. */
interface AstNode {
  /** Documented `type` property value. */
  type: string;
  /** Documented `children` property value. */
  children?: AstNode[];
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
  [key: string]: unknown;
}

/** Documented `visit`. */
function visit(node: AstNode, callback: (node: AstNode) => void): void {
  callback(node);
  for (const child of node.children ?? []) visit(child, callback);
}

/** Read plain textual content from one mdast node. */
export function nodeText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const candidate = node as AstNode;
  if (typeof candidate.value === 'string') return candidate.value;
  return (candidate.children ?? []).map(nodeText).join('');
}

/** Collect headings with text, level, document-order ordinal, and offset. */
export function collectHeadings(root: Root): HeadingEntry[] {
  const headings: HeadingEntry[] = [];
  visit(root as unknown as AstNode, (node) => {
    if (node.type !== 'heading') return;
    const heading = node as unknown as Heading;
    const text = nodeText(heading).replace(/\s+/gu, ' ').trim();
    headings.push({
      level: heading.depth,
      text,
      ordinal: headings.length,
      offset: heading.position?.start.offset ?? 0
    });
  });
  return headings;
}

/** Collect link and image destinations with source ranges. */
export function extractLinks(root: Root): LinkEntry[] {
  const links: LinkEntry[] = [];
  visit(root as unknown as AstNode, (node) => {
    if (node.type !== 'link' && node.type !== 'image') return;
    const entry = node as unknown as Link | Image;
    links.push({
      kind: node.type === 'link' ? 'link' : 'image',
      destination: entry.url ?? '',
      title: entry.title ?? null,
      start: entry.position?.start.offset ?? 0,
      end: entry.position?.end.offset ?? 0
    });
  });
  return links;
}

/** Extract task markers from parsed list items; code blocks are naturally ignored. */
export function extractTasks(body: string, root?: Root): TaskEntry[] {
  const document = root ?? parseMarkdown(body);
  const tasks: TaskEntry[] = [];
  visit(document as unknown as AstNode, (node) => {
    if (node.type !== 'listItem') return;
    const item = node as unknown as ListItem;
    if (item.checked === null || item.checked === undefined) return;
    const start = item.position?.start.offset ?? 0;
    const end = item.position?.end.offset ?? body.length;
    const slice = body.slice(start, end);
    const match = /\[[ xX]\]/u.exec(slice);
    if (!match || match.index === undefined) return;
    const markerStart = start + match.index;
    const markerEnd = markerStart + 3;
    const lineEnd = body.indexOf('\n', markerEnd);
    const text = body.slice(markerEnd, lineEnd < 0 ? body.length : lineEnd).trim();
    tasks.push({ markerStart, markerEnd, checked: item.checked, text });
  });
  return tasks;
}

/** Walk top-level block children, exported for preview/source renderers. */
export function blockChildren(root: Root): RootContent[] {
  return root.children;
}

/** Return whether an mdast node is a parent with children. */
export function isParent(node: unknown): node is Parent {
  return Boolean(node && typeof node === 'object' && Array.isArray((node as Parent).children));
}

/** Return phrasing text plain content for a node list. */
export function inlineText(nodes: PhrasingContent[]): string {
  return nodes.map(nodeText).join('');
}

/** Extract fenced/indented code blocks with language info. */
export function extractCodeBlocks(root: Root): {
  /** Documented `value` property value. */
  value: string;
  /** Documented `language` property value. */
  language: string | null;
}[] {
  const blocks: {
    /** Documented `value` property value. */
    value: string;
    /** Documented `language` property value. */
    language: string | null;
  }[] = [];
  visit(root as unknown as AstNode, (node) => {
    if (node.type !== 'code') return;
    const code = node as unknown as Code;
    blocks.push({ value: code.value, language: code.lang ?? null });
  });
  return blocks;
}
