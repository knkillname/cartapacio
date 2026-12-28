/**
 * Isolated crash-recovery snapshot format (version 1).
 *
 * Snapshots store a percent-encoded notebook root and relative Markdown path,
 * draft flag, capture timestamp, title length/body length, then exact UTF-8
 * title and body bytes after a blank line.
 */

import { decodePath, encodePath, snapshotKey } from './codec.js';

/** One unsaved page or draft snapshot recovered outside its notebook. */
export interface RecoverySnapshot {
  /** Documented `notebookRoot` property value. */
  notebookRoot: string;
  /** Documented `relativePath` property value. */
  relativePath: string;
  /** Documented `draft` property value. */
  draft: boolean;
  /** Documented `title` property value. */
  title: string;
  /** Documented `body` property value. */
  body: string;
  /** Documented `capturedAt` property value. */
  capturedAt: string;
}

/** Build the snapshot filename under the recovery directory. */
export function recoverySnapshotFileName(notebookRoot: string, relativePath: string): string {
  return `${snapshotKey(notebookRoot, relativePath)}.snapshot`;
}

/** Serialize a recovery snapshot to exact bytes. */
export function serializeRecoverySnapshot(snapshot: RecoverySnapshot): Uint8Array {
  const title = new TextEncoder().encode(snapshot.title);
  const body = new TextEncoder().encode(snapshot.body);
  const header = [
    'version=1',
    `notebook_root=${encodePath(snapshot.notebookRoot)}`,
    `relative_path=${encodePath(snapshot.relativePath)}`,
    `draft=${snapshot.draft}`,
    `captured_at=${snapshot.capturedAt}`,
    `title_len=${title.length}`,
    `body_len=${body.length}`,
    '',
    ''
  ].join('\n');
  const headerBytes = new TextEncoder().encode(header);
  const result = new Uint8Array(headerBytes.length + title.length + body.length);
  result.set(headerBytes, 0);
  result.set(title, headerBytes.length);
  result.set(body, headerBytes.length + title.length);
  return result;
}

/** Parse snapshot bytes; returns null for malformed/truncated/unsupported data. */
export function parseRecoverySnapshot(bytes: Uint8Array): RecoverySnapshot | null {
  const separator = findHeaderSeparator(bytes);
  if (separator < 0) return null;
  let header: string;
  try {
    header = new TextDecoder('utf-8', { fatal: true }).decode(bytes.slice(0, separator));
  } catch {
    return null;
  }
  const fields = new Map<string, string>();
  for (const line of header.split('\n')) {
    const equals = line.indexOf('=');
    if (equals < 0) return null;
    fields.set(line.slice(0, equals), line.slice(equals + 1));
  }
  if (fields.get('version') !== '1') return null;
  const draftRaw = fields.get('draft');
  if (draftRaw !== 'true' && draftRaw !== 'false') return null;
  const titleLenRaw = fields.get('title_len');
  const bodyLenRaw = fields.get('body_len');
  if (!titleLenRaw || !bodyLenRaw || !/^\d+$/u.test(titleLenRaw) || !/^\d+$/u.test(bodyLenRaw)) {
    return null;
  }
  const titleLen = Number(titleLenRaw);
  const bodyLen = Number(bodyLenRaw);
  const payload = bytes.slice(separator + 2);
  if (payload.length !== titleLen + bodyLen) return null;
  let title: string;
  let body: string;
  try {
    title = new TextDecoder('utf-8', { fatal: true }).decode(payload.slice(0, titleLen));
    body = new TextDecoder('utf-8', { fatal: true }).decode(payload.slice(titleLen));
  } catch {
    return null;
  }
  const notebookRoot = decodePath(fields.get('notebook_root') ?? '');
  const relativePath = decodePath(fields.get('relative_path') ?? '');
  const capturedAt = fields.get('captured_at') ?? '';
  if (notebookRoot === null || relativePath === null || capturedAt === '') return null;
  return {
    notebookRoot,
    relativePath,
    draft: draftRaw === 'true',
    title,
    body,
    capturedAt
  };
}

/** Documented `findHeaderSeparator`. */
function findHeaderSeparator(bytes: Uint8Array): number {
  for (let index = 0; index + 1 < bytes.length; index += 1) {
    if (bytes[index] === 0x0a && bytes[index + 1] === 0x0a) return index;
  }
  return -1;
}

/** Sort snapshots newest first with stable notebook/page tiebreaks. */
export function compareRecoverySnapshots(left: RecoverySnapshot, right: RecoverySnapshot): number {
  const time = Date.parse(right.capturedAt) - Date.parse(left.capturedAt);
  if (time !== 0) return time;
  if (left.notebookRoot !== right.notebookRoot)
    return left.notebookRoot < right.notebookRoot ? -1 : 1;
  return left.relativePath < right.relativePath
    ? -1
    : left.relativePath > right.relativePath
      ? 1
      : 0;
}
