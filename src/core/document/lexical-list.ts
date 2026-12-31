/**
 * Linear lexical Markdown list/task scanning with fenced-code state.
 * Shared by task aggregation and productivity list-block metadata so both use
 * one scanner without building a full Markdown AST for task collection.
 */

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

/** One scanned top-level list block with exact source spans. */
export interface ListItemBlock {
  /** Documented `blockStart` property value. */
  blockStart: number;
  /** Documented `blockEnd` property value. */
  blockEnd: number;
  /** Documented `lineNumber` property value. */
  lineNumber: number;
  /** Documented `marker` property value. */
  marker: string;
  /** Documented `task` property value. */
  task: boolean;
  /** Documented `checked` property value. */
  checked: boolean;
  /** Documented `markerStart` property value. */
  markerStart: number | null;
  /** Documented `markerEnd` property value. */
  markerEnd: number | null;
  /** Documented `content` property value. */
  content: string;
  /** Documented `blockText` property value. */
  blockText: string;
}

/** Source line with exact body offsets and stripped line content. */
interface SourceLine {
  /** Documented `start` property value. */
  start: number;
  /** Documented `end` property value. */
  end: number;
  /** Documented `next` property value. */
  next: number;
  /** Documented `text` property value. */
  text: string;
}

/** Split body into source lines retaining exact offsets and line endings. */
function sourceLines(body: string): SourceLine[] {
  const lines: SourceLine[] = [];
  let start = 0;
  while (start <= body.length) {
    const newline = body.indexOf('\n', start);
    const next = newline < 0 ? body.length : newline + 1;
    let end = newline < 0 ? body.length : newline;
    if (end > start && body[end - 1] === '\r') end -= 1;
    lines.push({ start, end, next, text: body.slice(start, end) });
    if (newline < 0) break;
    start = next;
  }
  return lines;
}

/** Count leading indentation columns (tabs count as four spaces). */
function indentation(text: string): number {
  let columns = 0;
  for (const character of text) {
    if (character === ' ') columns += 1;
    else if (character === '\t') columns += 4;
    else break;
  }
  return columns;
}

/** Report whether a line is a fenced code delimiter (opening or closing). */
function fenceDelimiter(text: string): {
  /** Documented `character` property value. */
  character: string;
  /** Documented `length` property value. */
  length: number;
} | null {
  const match = /^ {0,3}(`{3,}|~{3,})/u.exec(text);
  if (!match) return null;
  const marker = match[1]!;
  return { character: marker[0]!, length: marker.length };
}

/** Scan top-level list blocks, ignoring fenced code and nested items. */
export function scanTopLevelListItems(body: string): ListItemBlock[] {
  const lines = sourceLines(body);
  const items: ListItemBlock[] = [];
  let fence: {
    /** Documented `character` property value. */
    character: string;
    /** Documented `length` property value. */
    length: number;
  } | null = null;
  let index = 0;
  while (index < lines.length) {
    const line = lines[index]!;
    const delimiter = fenceDelimiter(line.text);
    if (fence) {
      if (
        delimiter &&
        delimiter.character === fence.character &&
        delimiter.length >= fence.length &&
        line.text.trim() === delimiter.character.repeat(delimiter.length)
      ) {
        fence = null;
      }
      index += 1;
      continue;
    }
    if (delimiter) {
      fence = delimiter;
      index += 1;
      continue;
    }
    const indent = indentation(line.text);
    const match = /^([ \t]*)([-*+]|\d+[.)])([ \t]+)(.*)$/u.exec(line.text);
    if (!match || indent > 1) {
      index += 1;
      continue;
    }
    const content = match[4] ?? '';
    const contentOffset =
      line.start + (match[1]?.length ?? 0) + (match[2]?.length ?? 0) + (match[3]?.length ?? 0);
    let lastIncluded = index;
    let probe = index + 1;
    while (probe < lines.length) {
      const candidate = lines[probe]!;
      if (candidate.text.trim() === '') {
        let lookahead = probe + 1;
        while (lookahead < lines.length && lines[lookahead]!.text.trim() === '') lookahead += 1;
        if (lookahead < lines.length && indentation(lines[lookahead]!.text) > indent) {
          lastIncluded = lookahead;
          probe = lookahead + 1;
          continue;
        }
        break;
      }
      if (indentation(candidate.text) > indent) {
        lastIncluded = probe;
        probe += 1;
        continue;
      }
      break;
    }
    const task = /^\[([ xX])\](?:[ \t]+|$)/u.exec(content);
    let markerStart: number | null = null;
    let markerEnd: number | null = null;
    let taskContent = content;
    if (task) {
      markerStart = contentOffset;
      markerEnd = contentOffset + 3;
      taskContent = content.slice(task[0].length);
    }
    const blockStart = line.start;
    const blockEnd = lines[lastIncluded]!.next;
    items.push({
      blockStart,
      blockEnd,
      lineNumber: index + 1,
      marker: match[2]!,
      task: task !== null,
      checked: task ? task[1] === 'x' || task[1] === 'X' : false,
      markerStart,
      markerEnd,
      content: task ? taskContent.trim() : content.trim(),
      blockText: body.slice(blockStart, blockEnd).replace(/\n$/u, '')
    });
    index = lastIncluded + 1;
  }
  return items;
}

/** Fast linear probe used to skip notes with no possible task checkbox. */
export function hasTaskMarkerProbe(body: string): boolean {
  return body.includes('[ ]') || body.includes('[x]') || body.includes('[X]');
}

/** Strip blockquote markers and return content with consumed offset/depth. */
function stripBlockquotes(text: string): {
  /** Documented `content` property value. */
  content: string;
  /** Documented `offset` property value. */
  offset: number;
  /** Documented `depth` property value. */
  depth: number;
} {
  let content = text;
  let offset = 0;
  let depth = 0;
  while (true) {
    const match = /^ {0,3}> ?/u.exec(content);
    if (!match) break;
    depth += 1;
    offset += match[0].length;
    content = content.slice(match[0].length);
  }
  return { content, offset, depth };
}

/**
 * Scan Markdown task markers linearly across nested lists and blockquotes,
 * skipping fenced code blocks and treating deep indents as code unless nested.
 */
export function scanTaskEntries(body: string): TaskEntry[] {
  if (!hasTaskMarkerProbe(body)) return [];
  const lines = sourceLines(body);
  const tasks: TaskEntry[] = [];
  let fence: {
    /** Documented `character` property value. */
    character: string;
    /** Documented `length` property value. */
    length: number;
    /** Documented `depth` property value. */
    depth: number;
  } | null = null;
  const listStack: { indent: number; contentColumn: number }[] = [];
  let listQuoteDepth = 0;
  for (const line of lines) {
    const stripped = stripBlockquotes(line.text);
    if (stripped.depth !== listQuoteDepth) {
      listStack.length = 0;
      listQuoteDepth = stripped.depth;
    }
    const delimiter = fenceDelimiter(stripped.content);
    if (fence) {
      if (stripped.depth === fence.depth) {
        if (
          delimiter &&
          delimiter.character === fence.character &&
          delimiter.length >= fence.length &&
          stripped.content.trim() === delimiter.character.repeat(delimiter.length)
        ) {
          fence = null;
        }
        continue;
      }
      fence = null;
    }
    if (delimiter) {
      fence = {
        character: delimiter.character,
        length: delimiter.length,
        depth: stripped.depth
      };
      continue;
    }
    const match = /^([ \t]*)([-*+]|\d+[.)])([ \t]+)(.*)$/u.exec(stripped.content);
    if (!match) {
      if (stripped.content.trim() !== '' && indentation(stripped.content) === 0) {
        listStack.length = 0;
      }
      continue;
    }
    const indent = indentation(match[1] ?? '');
    const markerWidth = (match[1]?.length ?? 0) + (match[2]?.length ?? 0) + (match[3]?.length ?? 0);
    const contentColumn = indent + (match[2]?.length ?? 0) + indentation(match[3] ?? '');
    let parent: { indent: number; contentColumn: number } | undefined;
    for (let index = listStack.length - 1; index >= 0; index -= 1) {
      if (listStack[index]!.indent < indent) {
        parent = listStack[index];
        break;
      }
    }
    if (
      indent > 3 &&
      (!parent || indent < parent.contentColumn || indent >= parent.contentColumn + 4)
    ) {
      continue;
    }
    while (listStack.length > 0 && listStack[listStack.length - 1]!.indent >= indent) {
      listStack.pop();
    }
    listStack.push({ indent, contentColumn });
    const content = match[4] ?? '';
    const marker = /^\[([ xX])\][ \t]+(?=\S)/u.exec(content);
    if (!marker) continue;
    const markerStart = line.start + stripped.offset + markerWidth;
    const markerEnd = markerStart + 3;
    const lineEnd = body.indexOf('\n', markerEnd);
    tasks.push({
      markerStart,
      markerEnd,
      checked: marker[1] === 'x' || marker[1] === 'X',
      text: body.slice(markerEnd, lineEnd < 0 ? body.length : lineEnd).trim()
    });
  }
  return tasks;
}
