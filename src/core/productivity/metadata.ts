/**
 * Pure productivity Markdown metadata: project frontmatter parsing, top-level
 * list-block scanning with fenced-code/nesting exclusions, locale-neutral
 * action annotations, diagnostics, and byte-preserving span edits.
 */

export const PROJECT_STATUSES = ['active', 'someday', 'done'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const ENERGY_LEVELS = ['low', 'medium', 'high'] as const;
export type EnergyLevel = (typeof ENERGY_LEVELS)[number];

export interface ProjectMetadata {
  outcome: string;
  status: ProjectStatus;
}

export interface ActionMetadata {
  contexts: string[];
  minutes: number | null;
  energy: EnergyLevel | null;
  waiting: boolean;
  followUp: string | null;
  scheduled: string | null;
}

export type ProductivityDiagnosticCode =
  | 'invalid-project-metadata'
  | 'invalid-annotation'
  | 'duplicate-annotation'
  | 'conflicting-annotation'
  | 'follow-without-waiting';

export interface ProductivityDiagnostic {
  code: ProductivityDiagnosticCode;
  token?: string;
  field?: string;
}

export interface ParsedProjectMetadata {
  project: ProjectMetadata | null;
  diagnostic: ProductivityDiagnostic | null;
}

export interface ParsedTaskText {
  text: string;
  metadata: ActionMetadata;
  tokens: Set<string>;
  diagnostics: ProductivityDiagnostic[];
}

export interface ListItemBlock {
  blockStart: number;
  blockEnd: number;
  lineNumber: number;
  marker: string;
  task: boolean;
  checked: boolean;
  markerStart: number | null;
  markerEnd: number | null;
  content: string;
  blockText: string;
}

interface SourceLine {
  start: number;
  end: number;
  next: number;
  text: string;
}

/** Empty action metadata. */
export function emptyActionMetadata(): ActionMetadata {
  return {
    contexts: [],
    minutes: null,
    energy: null,
    waiting: false,
    followUp: null,
    scheduled: null
  };
}

/** Parse the `productivity` frontmatter mapping without mutating metadata. */
export function parseProjectMetadata(metadata: Record<string, unknown>): ParsedProjectMetadata {
  const raw = metadata.productivity;
  if (raw === undefined) return { project: null, diagnostic: null };
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      project: null,
      diagnostic: { code: 'invalid-project-metadata', field: 'productivity' }
    };
  }
  const record = raw as Record<string, unknown>;
  const outcome = record.outcome;
  const status = record.status;
  if (
    typeof outcome !== 'string' ||
    outcome.trim() === '' ||
    typeof status !== 'string' ||
    !(PROJECT_STATUSES as readonly string[]).includes(status)
  ) {
    return {
      project: null,
      diagnostic: { code: 'invalid-project-metadata', field: 'productivity' }
    };
  }
  return {
    project: { outcome: outcome.trim(), status: status as ProjectStatus },
    diagnostic: null
  };
}

/** Validate a YYYY-MM-DD calendar date. */
export function isValidDateKey(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** Validate a local YYYY-MM-DD or YYYY-MM-DDTHH:mm schedule value. */
export function isValidScheduleValue(value: string): boolean {
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?$/u.exec(value);
  if (!match || !isValidDateKey(match[1]!)) return false;
  if (match[2] === undefined || match[3] === undefined) return true;
  const hours = Number(match[2]);
  const minutes = Number(match[3]);
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

/** Parse action annotations from task text and return cleaned display text. */
export function parseTaskText(text: string): ParsedTaskText {
  const metadata = emptyActionMetadata();
  const diagnostics: ProductivityDiagnostic[] = [];
  const tokens = new Set<string>();
  const tokenPattern = /#([^\s#]+)/gu;
  let cleaned = '';
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(text)) !== null) {
    const whole = match[0];
    const body = match[1] ?? '';
    const start = match.index;
    const handled = parseToken(body, metadata, diagnostics);
    if (!handled) continue;
    tokens.add(whole);
    cleaned += text.slice(cursor, start);
    cursor = start + whole.length;
  }
  cleaned += text.slice(cursor);
  if (metadata.waiting && metadata.scheduled !== null) {
    diagnostics.push({ code: 'conflicting-annotation' });
  }
  if (metadata.followUp !== null && !metadata.waiting) {
    diagnostics.push({ code: 'follow-without-waiting' });
  }
  return {
    text: cleaned.replace(/\s+/gu, ' ').trim(),
    metadata,
    tokens,
    diagnostics
  };
}

/** Parse one `#` token into action metadata; true when it is a recognized token. */
function parseToken(
  body: string,
  metadata: ActionMetadata,
  diagnostics: ProductivityDiagnostic[]
): boolean {
  if (body === 'waiting') {
    if (metadata.waiting) diagnostics.push({ code: 'duplicate-annotation', token: '#waiting' });
    metadata.waiting = true;
    return true;
  }
  const slash = body.indexOf('/');
  if (slash < 0) return false;
  const kind = body.slice(0, slash);
  const value = body.slice(slash + 1);
  if (kind === 'ctx') {
    if (!/^[\p{L}\p{N}_-]+$/u.test(value)) {
      diagnostics.push({ code: 'invalid-annotation', token: `#${body}` });
      return false;
    }
    if (!metadata.contexts.includes(value)) metadata.contexts.push(value);
    return true;
  }
  if (kind === 'time') {
    const match = /^(\d+)m$/u.exec(value);
    if (!match || Number(match[1]) <= 0) {
      diagnostics.push({ code: 'invalid-annotation', token: `#${body}` });
      return false;
    }
    if (metadata.minutes !== null) {
      diagnostics.push({ code: 'duplicate-annotation', token: `#${body}` });
      return true;
    }
    metadata.minutes = Number(match[1]);
    return true;
  }
  if (kind === 'energy') {
    if (!(ENERGY_LEVELS as readonly string[]).includes(value)) {
      diagnostics.push({ code: 'invalid-annotation', token: `#${body}` });
      return false;
    }
    if (metadata.energy !== null) {
      diagnostics.push({ code: 'duplicate-annotation', token: `#${body}` });
      return true;
    }
    metadata.energy = value as EnergyLevel;
    return true;
  }
  if (kind === 'follow') {
    if (!isValidDateKey(value)) {
      diagnostics.push({ code: 'invalid-annotation', token: `#${body}` });
      return false;
    }
    if (metadata.followUp !== null) {
      diagnostics.push({ code: 'duplicate-annotation', token: `#${body}` });
      return true;
    }
    metadata.followUp = value;
    return true;
  }
  if (kind === 'scheduled') {
    if (!isValidScheduleValue(value)) {
      diagnostics.push({ code: 'invalid-annotation', token: `#${body}` });
      return false;
    }
    if (metadata.scheduled !== null) {
      diagnostics.push({ code: 'duplicate-annotation', token: `#${body}` });
      return true;
    }
    metadata.scheduled = value;
    return true;
  }
  return false;
}

/** Render canonical locale-neutral annotations in stable order. */
export function formatTaskAnnotations(input: Partial<ActionMetadata>): string {
  const tokens: string[] = [];
  for (const context of input.contexts ?? []) {
    const value = context.trim();
    if (/^[\p{L}\p{N}_-]+$/u.test(value)) tokens.push(`#ctx/${value}`);
  }
  if (typeof input.minutes === 'number' && Number.isInteger(input.minutes) && input.minutes > 0) {
    tokens.push(`#time/${input.minutes}m`);
  }
  if (input.energy && (ENERGY_LEVELS as readonly string[]).includes(input.energy)) {
    tokens.push(`#energy/${input.energy}`);
  }
  if (input.waiting) tokens.push('#waiting');
  if (input.followUp && isValidDateKey(input.followUp)) tokens.push(`#follow/${input.followUp}`);
  if (input.scheduled && isValidScheduleValue(input.scheduled)) {
    tokens.push(`#scheduled/${input.scheduled}`);
  }
  return tokens.join(' ');
}

/** Build a canonical unchecked task line with optional annotations. */
export function buildTaskLine(text: string, annotations: Partial<ActionMetadata> = {}): string {
  const tokens = formatTaskAnnotations(annotations);
  return `- [ ] ${text.trim().replace(/\s+/gu, ' ')}${tokens === '' ? '' : ` ${tokens}`}`;
}

/** Convert raw capture text into one top-level bullet with indented continuations. */
export function formatCaptureBlock(text: string): string {
  const normalized = text.replace(/\r\n?/gu, '\n').trim();
  if (normalized === '') throw new Error('capture text is empty');
  const lines = normalized.split('\n');
  const first = lines[0]!.trimEnd();
  const rest = lines.slice(1).map((line) => `  ${line.trimEnd()}`);
  return [first.startsWith('- ') || first.startsWith('* ') ? first : `- ${first}`, ...rest].join(
    '\n'
  );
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
function fenceDelimiter(text: string): { character: string; length: number } | null {
  const match = /^ {0,3}(`{3,}|~{3,})/u.exec(text);
  if (!match) return null;
  const marker = match[1]!;
  return { character: marker[0]!, length: marker.length };
}

/** Scan top-level list blocks, ignoring fenced code and nested items. */
export function scanTopLevelListItems(body: string): ListItemBlock[] {
  const lines = sourceLines(body);
  const items: ListItemBlock[] = [];
  let fence: { character: string; length: number } | null = null;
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

/** Replace an exact source span; all bytes outside the span are preserved. */
export function replaceSpan(body: string, start: number, end: number, replacement: string): string {
  return `${body.slice(0, start)}${replacement}${body.slice(end)}`;
}

/** Remove a scanned list block, including its terminating newline when present. */
export function removeListBlock(
  body: string,
  block: { blockStart: number; blockEnd: number }
): string {
  return body.slice(0, block.blockStart) + body.slice(block.blockEnd);
}

/** Append one list block at the end of a note body with minimal whitespace changes. */
export function appendListBlock(
  body: string,
  blockText: string
): { body: string; start: number; end: number; blockText: string } {
  const prefix = body !== '' && !body.endsWith('\n') ? '\n' : '';
  const start = body.length + prefix.length;
  const appended = `${prefix}${blockText}\n`;
  const end = start + blockText.length + 1;
  return {
    body: body + appended,
    start,
    end,
    blockText
  };
}

/** Locate exactly one occurrence of a block text when offsets shifted. */
export function findUniqueBlock(
  body: string,
  blockText: string
): { start: number; end: number } | null {
  const first = body.indexOf(blockText);
  if (first < 0) return null;
  const second = body.indexOf(blockText, first + 1);
  if (second >= 0) return null;
  const rawEnd = first + blockText.length;
  const end = body[rawEnd] === '\n' ? rawEnd + 1 : rawEnd;
  return { start: first, end };
}
