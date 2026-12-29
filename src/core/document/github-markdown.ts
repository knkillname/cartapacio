/**
 * Pure GitHub Markdown AST normalization for the opt-in plugin profile.
 *
 * The normalizer keeps parsing in the isomorphic core: it marks GFM autolink
 * literals, converts GitHub alert blockquotes, orders footnotes into an
 * endnotes node, sanitizes allowlisted raw HTML into safe AST nodes, and
 * replaces bundled offline emoji shortcodes in normal text. No Node, Electron,
 * Vue, DOM, or network APIs are used.
 */

import { resolveEmojiShortcode } from './emoji-shortcodes.js';

/** Minimal mutable mdast-compatible node shape used during normalization. */
interface AstNode {
  /** Documented `type` property value. */
  type: string;
  /** Documented `value` property value. */
  value?: string;
  /** Documented `identifier` property value. */
  identifier?: string;
  /** Documented `label` property value. */
  label?: string;
  /** Documented `url` property value. */
  url?: string;
  /** Documented `alertKind` property value. */
  alertKind?: string;
  /** Documented `footnoteNumber` property value. */
  footnoteNumber?: number;
  /** Documented `footnoteRefId` property value. */
  footnoteRefId?: string;
  /** Documented `footnoteRefCount` property value. */
  footnoteRefCount?: number;
  /** Documented `tag` property value. */
  tag?: string;
  /** Documented `attrs` property value. */
  attrs?: Record<string, boolean>;
  /** Documented `autolink` property value. */
  autolink?: boolean;
  /** Documented `shortcode` property value. */
  shortcode?: string;
  /** Documented `children` property value. */
  children?: AstNode[];
  /** Documented `position` property value. */
  position?: {
    /** Documented `start` property value. */
    start?: {
      /** Documented `offset` property value. */
      offset?: number;
    };
    /** Documented `end` property value. */
    end?: {
      /** Documented `offset` property value. */
      offset?: number;
    };
  };
  [key: string]: unknown;
}

const ALERT_MARKERS: Readonly<Record<string, string>> = {
  NOTE: 'NOTE',
  TIP: 'TIP',
  IMPORTANT: 'IMPORTANT',
  WARNING: 'WARNING',
  CAUTION: 'CAUTION'
};

const SAFE_HTML_TAGS = new Set([
  'details',
  'summary',
  'kbd',
  'mark',
  'sub',
  'sup',
  'br',
  'hr',
  'del',
  's',
  'ins',
  'em',
  'strong',
  'code',
  'p',
  'blockquote'
]);

const VOID_HTML_TAGS = new Set(['br', 'hr']);

/** Return the original source slice for a node when positions are available. */
function nodeSource(body: string, node: AstNode): string {
  const start = node.position?.start?.offset;
  const end = node.position?.end?.offset;
  return start !== undefined && end !== undefined ? body.slice(start, end) : '';
}

/** Mark links created by GFM autolink literals so rewrite/link policy can distinguish them. */
function markAutolinkLiterals(node: AstNode, body: string): void {
  if (node.type === 'link' && typeof node.url === 'string') {
    const child = node.children?.length === 1 ? node.children[0] : undefined;
    const source = nodeSource(body, node);
    if (
      child?.type === 'text' &&
      typeof child.value === 'string' &&
      source === child.value &&
      !source.startsWith('<') &&
      !source.includes('](') &&
      /^(?:https?:\/\/|mailto:)/iu.test(node.url)
    ) {
      node.autolink = true;
    }
  }
  for (const child of node.children ?? []) markAutolinkLiterals(child, body);
}

/** Convert supported GitHub alert blockquotes into typed alert nodes. */
function normalizeAlerts(node: AstNode): void {
  for (const child of node.children ?? []) normalizeAlerts(child);
  if (node.type !== 'blockquote' || !node.children?.length) return;
  const first = node.children[0];
  if (first?.type !== 'paragraph' || !first.children?.length) return;
  const textNode = first.children[0];
  if (textNode?.type !== 'text' || typeof textNode.value !== 'string') return;
  const match = /^\[!([A-Z]+)\](?:[ \t]*(?:\r?\n|$))/u.exec(textNode.value);
  if (!match) return;
  const marker = match[1] ?? '';
  const kind = ALERT_MARKERS[marker];
  if (!kind) return;
  const rest = textNode.value.slice(match[0].length);
  if (rest === '' && first.children.length > 1 && !/[\r\n]$/u.test(match[0])) return;
  if (rest === '') first.children.shift();
  else textNode.value = rest;
  if (first.children.length === 0) node.children.shift();
  node.type = 'githubAlert';
  node.alertKind = kind;
}

/** Normalize GFM footnotes into numbered references and a first-reference-ordered endnotes section. */
function normalizeFootnotes(root: AstNode, body: string): void {
  const definitions = new Map<string, AstNode>();
  const collectDefinitions = (node: AstNode): void => {
    if (node.type === 'footnoteDefinition' && typeof node.identifier === 'string') {
      if ((node.children?.length ?? 0) > 0 && !definitions.has(node.identifier)) {
        definitions.set(node.identifier, node);
      }
      return;
    }
    for (const child of node.children ?? []) collectDefinitions(child);
  };
  collectDefinitions(root);

  const numbers = new Map<string, number>();
  const referenceCounts = new Map<string, number>();
  let nextNumber = 1;
  const walkReferences = (node: AstNode): void => {
    if (node.type === 'footnoteDefinition') return;
    if (node.type === 'footnoteReference' && typeof node.identifier === 'string') {
      const id = node.identifier;
      if (!definitions.has(id)) {
        node.type = 'text';
        node.value = `[^${node.label ?? id}]`;
        delete node.identifier;
        delete node.label;
        return;
      }
      let number = numbers.get(id);
      if (number === undefined) {
        number = nextNumber;
        nextNumber += 1;
        numbers.set(id, number);
      }
      const count = (referenceCounts.get(id) ?? 0) + 1;
      referenceCounts.set(id, count);
      node.footnoteNumber = number;
      node.footnoteRefId = `footnote-ref-${number}-${count}`;
      return;
    }
    for (const child of node.children ?? []) walkReferences(child);
  };
  walkReferences(root);

  const footnoteDefinitions: AstNode[] = [];
  const stripDefinitions = (node: AstNode): void => {
    if (!node.children) return;
    const next: AstNode[] = [];
    for (const child of node.children) {
      if (child.type === 'footnoteDefinition' && typeof child.identifier === 'string') {
        const primary = definitions.get(child.identifier) === child;
        const number = numbers.get(child.identifier);
        if (primary && number !== undefined) {
          child.footnoteNumber = number;
          child.footnoteRefCount = referenceCounts.get(child.identifier) ?? 1;
          stripDefinitions(child);
          footnoteDefinitions.push(child);
        } else {
          const raw = nodeSource(body, child);
          const fallback = `[^${child.label ?? child.identifier}]:`;
          next.push({ type: 'paragraph', children: [{ type: 'text', value: raw || fallback }] });
        }
        continue;
      }
      stripDefinitions(child);
      next.push(child);
    }
    node.children = next;
  };
  stripDefinitions(root);

  footnoteDefinitions.sort(
    (left, right) => (left.footnoteNumber ?? 0) - (right.footnoteNumber ?? 0)
  );
  if (footnoteDefinitions.length > 0) {
    root.children?.push({ type: 'githubFootnotes', children: footnoteDefinitions });
  }
}

/** Tokenized raw HTML event used while rebuilding a safe HTML AST. */
type HtmlEvent =
  | {
      /** Documented `kind` property value. */
      kind: 'open';
      /** Documented `tag` property value. */
      tag: string;
      /** Documented `attrs` property value. */
      attrs: Record<string, boolean>;
      /** Documented `selfClosing` property value. */
      selfClosing: boolean;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'close';
      /** Documented `tag` property value. */
      tag: string;
      /** Documented `raw` property value. */
      raw: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'void';
      /** Documented `tag` property value. */
      tag: string;
      /** Documented `attrs` property value. */
      attrs: Record<string, boolean>;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'text';
      /** Documented `value` property value. */
      value: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'raw';
      /** Documented `raw` property value. */
      raw: string;
    };

/** Decode a small safe set of HTML entities into plain text nodes. */
function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/giu, (whole, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower === 'amp') return '&';
    if (lower === 'lt') return '<';
    if (lower === 'gt') return '>';
    if (lower === 'quot') return '"';
    if (lower === 'apos') return "'";
    if (lower === 'nbsp') return '\u00a0';
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    return whole;
  });
}

/** Find the closing `>` of one tag while respecting quoted attribute values. */
function findTagEnd(raw: string, start: number): number {
  let index = start + 1;
  while (index < raw.length) {
    const char = raw[index] ?? '';
    if (char === '"' || char === "'") {
      index += 1;
      while (index < raw.length && raw[index] !== char) index += 1;
      if (index < raw.length) index += 1;
      continue;
    }
    if (char === '>') return index;
    index += 1;
  }
  return -1;
}

/** Parse one raw HTML string into allowlisted events and escaped literal fragments. */
function tokenizeHtml(raw: string): HtmlEvent[] {
  const events: HtmlEvent[] = [];
  let textBuffer = '';
  const flushText = (): void => {
    if (textBuffer !== '') {
      events.push({ kind: 'text', value: decodeEntities(textBuffer) });
      textBuffer = '';
    }
  };
  let index = 0;
  while (index < raw.length) {
    const nextTag = raw.indexOf('<', index);
    if (nextTag < 0) {
      textBuffer += raw.slice(index);
      break;
    }
    if (nextTag > index) {
      textBuffer += raw.slice(index, nextTag);
      index = nextTag;
    }
    if (raw.startsWith('<!--', index)) {
      const commentEnd = raw.indexOf('-->', index + 4);
      const end = commentEnd < 0 ? raw.length : commentEnd + 3;
      flushText();
      events.push({ kind: 'raw', raw: raw.slice(index, end) });
      index = end;
      continue;
    }
    const opening = /^<(\/?)\s*([A-Za-z][A-Za-z0-9-]*)([\s\S]*)$/u.exec(raw.slice(index));
    const tagEnd = opening ? findTagEnd(raw, index) : -1;
    if (!opening || tagEnd < 0) {
      textBuffer += '<';
      index += 1;
      continue;
    }
    const rawTag = raw.slice(index, tagEnd + 1);
    const closing = opening[1] === '/';
    const tag = (opening[2] ?? '').toLowerCase();
    flushText();
    if (!SAFE_HTML_TAGS.has(tag)) {
      events.push({ kind: 'raw', raw: rawTag });
      index = tagEnd + 1;
      continue;
    }
    if (closing) {
      if (!/^<\/\s*[A-Za-z][A-Za-z0-9-]*\s*>$/u.test(rawTag)) {
        events.push({ kind: 'raw', raw: rawTag });
      } else {
        events.push({ kind: 'close', tag, raw: rawTag });
      }
      index = tagEnd + 1;
      continue;
    }
    const inner = raw.slice(index + 1, tagEnd);
    const selfClosing = /\/\s*$/u.test(inner);
    const attrs: Record<string, boolean> = {};
    if (tag === 'details') {
      const attrSource = inner.slice(inner.indexOf(tag) + tag.length);
      if (/(?:^|\s)open(?:\s|=|\/|$)/iu.test(attrSource)) attrs.open = true;
    }
    if (VOID_HTML_TAGS.has(tag)) {
      events.push({ kind: 'void', tag, attrs });
    } else {
      events.push({ kind: 'open', tag, attrs, selfClosing });
    }
    index = tagEnd + 1;
  }
  flushText();
  return events;
}

/** Rebuild a container's children while nesting allowlisted HTML tokens across siblings. */
function normalizeHtmlContainer(container: AstNode): void {
  const children = container.children;
  if (!children?.length) return;
  const events: ({ kind: 'node'; node: AstNode } | HtmlEvent)[] = [];
  for (const child of children) {
    if (child.type === 'html' && typeof child.value === 'string') {
      for (const event of tokenizeHtml(child.value)) events.push(event);
      continue;
    }
    if (!['code', 'inlineCode', 'html', 'rawHtml'].includes(child.type)) {
      normalizeHtmlContainer(child);
    }
    events.push({ kind: 'node', node: child });
  }
  const output: AstNode[] = [];
  const stack: { tag: string; node: AstNode }[] = [];
  const target = (): AstNode[] =>
    stack.length > 0 ? (stack[stack.length - 1]!.node.children ??= []) : output;
  for (const event of events) {
    if (event.kind === 'node') {
      target().push(event.node);
    } else if (event.kind === 'text') {
      if (event.value !== '') target().push({ type: 'text', value: event.value });
    } else if (event.kind === 'raw') {
      target().push({ type: 'rawHtml', value: event.raw });
    } else if (event.kind === 'void') {
      target().push({ type: 'safeHtml', tag: event.tag, attrs: event.attrs, children: [] });
    } else if (event.kind === 'open') {
      const safeNode: AstNode = {
        type: 'safeHtml',
        tag: event.tag,
        attrs: event.attrs,
        children: []
      };
      target().push(safeNode);
      if (!event.selfClosing) stack.push({ tag: event.tag, node: safeNode });
    } else {
      const top = stack[stack.length - 1];
      if (top?.tag === event.tag) {
        stack.pop();
      } else {
        target().push({ type: 'rawHtml', value: event.raw });
      }
    }
  }
  children.splice(0, children.length, ...output);
}

/** Replace known emoji shortcodes in normal text nodes without touching URLs or code. */
function normalizeEmoji(node: AstNode): void {
  if (!node.children) return;
  if (['code', 'inlineCode', 'html', 'rawHtml', 'emoji'].includes(node.type)) return;
  if (node.type === 'link' && node.autolink) return;
  const next: AstNode[] = [];
  for (const child of node.children) {
    if (child.type === 'text' && typeof child.value === 'string') {
      const value = child.value;
      const pattern = /(?:[a-z][a-z0-9+.-]*:\/\/|www\.)[^\s<>()]*|:([a-z0-9_+-]+):/giu;
      let last = 0;
      const pieces: AstNode[] = [];
      let matched = false;
      for (const match of value.matchAll(pattern)) {
        const name = match[1];
        if (!name) continue;
        const emoji = resolveEmojiShortcode(name);
        if (!emoji) continue;
        matched = true;
        const index = match.index ?? 0;
        if (index > last) pieces.push({ type: 'text', value: value.slice(last, index) });
        pieces.push({ type: 'emoji', value: emoji, shortcode: name.toLowerCase() });
        last = index + match[0].length;
      }
      if (!matched) {
        next.push(child);
      } else {
        if (last < value.length) pieces.push({ type: 'text', value: value.slice(last) });
        next.push(...pieces);
      }
      continue;
    }
    normalizeEmoji(child);
    next.push(child);
  }
  node.children = next;
}

/** Apply the active GitHub Markdown AST profile to a parsed document. */
export function normalizeGithubMarkdown(root: unknown, body: string): void {
  const document = root as AstNode;
  markAutolinkLiterals(document, body);
  normalizeAlerts(document);
  normalizeFootnotes(document, body);
  normalizeHtmlContainer(document);
  normalizeEmoji(document);
}
