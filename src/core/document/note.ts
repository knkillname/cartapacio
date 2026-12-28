/**
 * Pure Cartapacio note codec.
 *
 * Files are UTF-8 Markdown with YAML front matter delimited by exact `---`
 * lines and managed `mime`, optional `title`, `created`, and `updated` fields.
 * Unknown metadata is preserved; non-marker or malformed files are non-notes
 * and are never overwritten by this codec.
 */

import { Document, parseDocument } from 'yaml';

/** Exact YAML marker required in every Cartapacio note header. */
export const NOTE_MIME = 'application/x-cartapacio-note';

/** Maximum header bytes inspected by header-only scans (64 KiB). */
export const MAX_HEADER_BYTES = 64 * 1024;

/** Parsed Cartapacio note with managed fields and preserved metadata. */
export interface Note {
  /** Documented `title` property value. */
  title: string;
  /** Documented `created` property value. */
  created: string;
  /** Documented `updated` property value. */
  updated: string;
  /** Documented `body` property value. */
  body: string;
  /** Documented `metadata` property value. */
  metadata: Record<string, unknown>;
}

/** Header-only information for marker-valid notes. */
export interface NoteHeader {
  /** Documented `title` property value. */
  title: string | null;
  /** Documented `created` property value. */
  created: string | null;
  /** Documented `updated` property value. */
  updated: string | null;
  /** Documented `metadata` property value. */
  metadata: Record<string, unknown>;
}

/** Result of inspecting a Markdown document header. */
export type HeaderInspection =
  | {
      /** Documented `kind` property value. */
      kind: 'note';
      /** Documented `header` property value. */
      header: NoteHeader;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'not-note';
    };

/** Conflict classification against a loaded baseline. */
export type NoteSaveConflict = 'unchanged' | 'modified-note' | 'missing' | 'non-note';

/** Split a note into optional raw YAML front matter and exact body text. */
export function splitFrontMatter(contents: string): {
  /** Documented `yaml` property value. */
  yaml: string;
  /** Documented `body` property value. */
  body: string;
} | null {
  const firstEnd = contents.indexOf('\n');
  if (firstEnd < 0) return null;
  const firstLine = stripCr(contents.slice(0, firstEnd));
  if (firstLine !== '---') return null;
  let offset = firstEnd + 1;
  while (offset <= contents.length) {
    const nextEnd = contents.indexOf('\n', offset);
    const lineEnd = nextEnd < 0 ? contents.length : nextEnd;
    const line = stripCr(contents.slice(offset, lineEnd));
    if (line === '---') {
      const bodyStart = nextEnd < 0 ? contents.length : nextEnd + 1;
      return { yaml: contents.slice(firstEnd + 1, offset), body: contents.slice(bodyStart) };
    }
    if (nextEnd < 0) break;
    offset = nextEnd + 1;
  }
  return null;
}

/** Remove a trailing carriage return for delimiter comparison. */
function stripCr(line: string): string {
  return line.endsWith('\r') ? line.slice(0, -1) : line;
}

/** Parse YAML metadata, treating blank/null as an empty mapping. */
function parseMetadata(yaml: string): Record<string, unknown> | null {
  if (yaml.trim() === '') return {};
  try {
    const value: unknown = parseDocument(yaml, { uniqueKeys: true }).toJS();
    if (value === null || value === undefined) return {};
    if (typeof value !== 'object' || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Validate an RFC 3339 timestamp string accepted by the managed schema. */
export function isValidTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

/** Validate optional managed timestamp metadata fields. */
function parseOptionalTimestamp(
  metadata: Record<string, unknown>,
  field: 'created' | 'updated'
):
  | {
      /** Documented `ok` property value. */
      ok: true;
      /** Documented `value` property value. */
      value: string | null;
    }
  | {
      /** Documented `ok` property value. */
      ok: false;
    } {
  const value = metadata[field];
  if (value === undefined) return { ok: true, value: null };
  return isValidTimestamp(value) ? { ok: true, value } : { ok: false };
}

/** Inspect a note string's header for validCartapacio marker and managed fields. */
export function inspectNoteHeader(contents: string): HeaderInspection {
  const split = splitFrontMatter(contents);
  if (!split) return { kind: 'not-note' };
  const metadata = parseMetadata(split.yaml);
  if (!metadata || metadata.mime !== NOTE_MIME) return { kind: 'not-note' };
  const titleRaw = metadata.title;
  if (titleRaw !== undefined && typeof titleRaw !== 'string') return { kind: 'not-note' };
  const created = parseOptionalTimestamp(metadata, 'created');
  const updated = parseOptionalTimestamp(metadata, 'updated');
  if (!created.ok || !updated.ok) return { kind: 'not-note' };
  return {
    kind: 'note',
    header: {
      title: typeof titleRaw === 'string' ? titleRaw : null,
      created: created.value,
      updated: updated.value,
      metadata
    }
  };
}

/** Classify current disk bytes against the exact loaded baseline bytes. */
export function classifySaveConflict(
  current: Uint8Array | string | null,
  baseline: Uint8Array | string
): NoteSaveConflict {
  if (current === null) return 'missing';
  const same =
    typeof current === 'string' && typeof baseline === 'string'
      ? current === baseline
      : equalBytes(toBytes(current), toBytes(baseline));
  if (same) return 'unchanged';
  const text = new TextDecoder().decode(toBytes(current));
  return inspectNoteHeader(text).kind === 'note' ? 'modified-note' : 'non-note';
}

/** Convert a string or bytes value to bytes without mutating inputs. */
function toBytes(value: Uint8Array | string): Uint8Array {
  return typeof value === 'string' ? new TextEncoder().encode(value) : value;
}

/** Compare two byte arrays for exact equality. */
function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

/** Create a new marker-valid note with managed timestamps. */
export function createNote(title: string, body: string, now: string): Note {
  return {
    title,
    created: now,
    updated: now,
    body,
    metadata: { mime: NOTE_MIME }
  };
}

/** Create an in-memory draft; timestamps are placeholders until saved. */
export function draftNote(title: string, body: string, now: string): Note {
  return createNote(title, body, now);
}

/** Parse note contents requiring valid marker front matter. */
export function parseNote(
  contents: string,
  fallbackTitle: string,
  fallbackCreated: string,
  fallbackUpdated: string
): Note | null {
  const split = splitFrontMatter(contents);
  if (!split) return null;
  const metadata = parseMetadata(split.yaml);
  if (!metadata || metadata.mime !== NOTE_MIME) return null;
  if (metadata.title !== undefined && typeof metadata.title !== 'string') return null;
  const created = metadata.created;
  if (created !== undefined && !isValidTimestamp(created)) return null;
  const updated = metadata.updated;
  if (updated !== undefined && !isValidTimestamp(updated)) return null;
  const title = typeof metadata.title === 'string' ? metadata.title : fallbackTitle;
  return {
    title,
    created: typeof created === 'string' ? created : fallbackCreated,
    updated: typeof updated === 'string' ? updated : fallbackUpdated,
    body: split.body,
    metadata
  };
}

/** Return editable tags when absent or a sequence of strings; null for other shapes. */
export function getTags(metadata: Record<string, unknown>): string[] | null {
  const tags = metadata.tags;
  if (tags === undefined) return [];
  if (!Array.isArray(tags)) return null;
  return tags.every((item): item is string => typeof item === 'string') ? [...tags] : null;
}

/** Replace editable tags while preserving unexpected tag shapes untouched. */
export function setTags(note: Note, tags: string[]): boolean {
  if (getTags(note.metadata) === null) return false;
  if (tags.length === 0) delete note.metadata.tags;
  else note.metadata.tags = [...tags];
  return true;
}

/** Serialize a note with canonical managed fields followed by its body. */
export function serializeNote(note: Note): string {
  const yamlDocument = new Document({ ...note.metadata });
  yamlDocument.set('created', note.created);
  yamlDocument.set('updated', note.updated);
  yamlDocument.set('mime', NOTE_MIME);
  if (note.title === '') yamlDocument.delete('title');
  else yamlDocument.set('title', note.title);
  const yaml = yamlDocument.toString({ lineWidth: 0 });
  const suffix = yaml.endsWith('\n') ? '' : '\n';
  return `---\n${yaml}${suffix}---\n${note.body}`;
}

/** Build a fallback title for a file stem, keeping unnamed placeholders empty. */
export function fallbackTitleForStem(stem: string): string {
  return /^unnamed-page-\d+$/u.test(stem) ? '' : stem;
}
