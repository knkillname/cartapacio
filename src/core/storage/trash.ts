/**
 * Notebook-scoped persistent trash metadata format (version 1).
 *
 * Entries live under the hidden reserved `.cartapacio/trash/entries/<id>/`
 * subtree of a notebook workspace. Each entry has ordered percent-encoded
 * metadata lines and exact payload files; this module owns pure
 * serialization/parsing and restore collision planning while storage adapters
 * perform byte I/O.
 */

import { decodeBytes, decodePath, encodeBytes, encodePath } from './codec.js';

/** Reserved hidden Trash root inside a notebook workspace. */
export const NOTEBOOK_TRASH_DIR = '.cartapacio/trash';

/** Reserved hidden Trash entries directory inside a notebook workspace. */
export const NOTEBOOK_TRASH_ENTRIES_DIR = '.cartapacio/trash/entries';

/**
 * Build the hidden reserved directory for one Trash entry id.
 * The id is treated as a single path segment and must not contain separators.
 */
export function notebookTrashEntryDir(id: string): string {
  if (
    id === '' ||
    id.includes('/') ||
    id.includes('\\') ||
    id.includes('\0') ||
    id === '.' ||
    id === '..'
  ) {
    throw new Error(`Invalid trash entry id: ${JSON.stringify(id)}`);
  }
  return `${NOTEBOOK_TRASH_ENTRIES_DIR}/${id}`;
}

/** Kind of item retained in app-wide trash. */
export type TrashKind = 'page' | 'resource';

/** Parsed trash entry metadata. */
export interface TrashEntry {
  /** Documented `id` property value. */
  id: string;
  /** Documented `kind` property value. */
  kind: TrashKind;
  /** Documented `notebookRoot` property value. */
  notebookRoot: string;
  /** Documented `pageBase` property value. */
  pageBase: string;
  /** Documented `resourcePath` property value. */
  resourcePath: string | null;
  /** Documented `label` property value. */
  label: string;
  /** Documented `deletedAt` property value. */
  deletedAt: string;
}

/** Complete metadata plus relative directory/file payload paths. */
export interface StoredTrashEntry {
  /** Documented `entry` property value. */
  entry: TrashEntry;
  /** Documented `directories` property value. */
  directories: string[];
  /** Documented `files` property value. */
  files: string[];
}

/** Result of planning a restore collision check. */
export interface TrashRestorePlan {
  /** Documented `directories` property value. */
  directories: string[];
  /** Documented `files` property value. */
  files: string[];
  /** Documented `conflicts` property value. */
  conflicts: string[];
}

/** Serialize trash metadata in the canonical line order. */
export function serializeTrashMeta(stored: StoredTrashEntry): string {
  const lines = [
    'version=1',
    `kind=${stored.entry.kind}`,
    `notebook_root=${encodePath(stored.entry.notebookRoot)}`,
    `page_base=${encodePath(stored.entry.pageBase)}`,
    `resource_path=${stored.entry.resourcePath === null ? '' : encodePath(stored.entry.resourcePath)}`,
    `label=${encodeBytes(new TextEncoder().encode(stored.entry.label))}`,
    `deleted_at=${stored.entry.deletedAt}`
  ];
  for (const directory of stored.directories) lines.push(`dir=${encodePath(directory)}`);
  for (const file of stored.files) lines.push(`file=${encodePath(file)}`);
  return `${lines.join('\n')}\n`;
}

/** Parse trash metadata text; returns null for malformed/unsupported input. */
export function parseTrashMeta(contents: string): StoredTrashEntry | null {
  let version: string | null = null;
  let kind: TrashKind | null = null;
  let notebookRoot: string | null = null;
  let pageBase: string | null = null;
  let resourcePath: string | null = null;
  let resourceSet = false;
  let label: string | null = null;
  let deletedAt: string | null = null;
  const directories: string[] = [];
  const files: string[] = [];
  for (const line of contents.split('\n')) {
    if (line === '') continue;
    const equals = line.indexOf('=');
    if (equals < 0) return null;
    const key = line.slice(0, equals);
    const value = line.slice(equals + 1);
    switch (key) {
      case 'version':
        version = value;
        break;
      case 'kind':
        if (value !== 'page' && value !== 'resource') return null;
        kind = value;
        break;
      case 'notebook_root':
        notebookRoot = decodePath(value);
        if (notebookRoot === null) return null;
        break;
      case 'page_base':
        pageBase = decodePath(value);
        if (pageBase === null) return null;
        break;
      case 'resource_path':
        resourceSet = true;
        if (value === '') resourcePath = null;
        else {
          resourcePath = decodePath(value);
          if (resourcePath === null) return null;
        }
        break;
      case 'label': {
        const bytes = decodeBytes(value);
        if (!bytes) return null;
        try {
          label = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch {
          return null;
        }
        break;
      }
      case 'deleted_at':
        deletedAt = value;
        break;
      case 'dir': {
        const decoded = decodePath(value);
        if (decoded === null) return null;
        directories.push(decoded);
        break;
      }
      case 'file': {
        const decoded = decodePath(value);
        if (decoded === null) return null;
        files.push(decoded);
        break;
      }
      default:
        break;
    }
  }
  if (
    version !== '1' ||
    kind === null ||
    notebookRoot === null ||
    pageBase === null ||
    !resourceSet ||
    label === null ||
    deletedAt === null
  ) {
    return null;
  }
  return {
    entry: {
      id: '',
      kind,
      notebookRoot,
      pageBase,
      resourcePath: kind === 'resource' ? resourcePath : null,
      label,
      deletedAt
    },
    directories,
    files
  };
}

/** Plan a trash restore, reporting every occupied target and descendant. */
export function planTrashRestore(
  stored: StoredTrashEntry,
  exists: (relativePath: string) => boolean
): TrashRestorePlan {
  const targets = [...stored.directories, ...stored.files];
  return {
    directories: [...stored.directories],
    files: [...stored.files],
    conflicts: targets.filter((target) => exists(target))
  };
}

/** Sort trash entries newest first with id tiebreak. */
export function compareTrashEntries(left: TrashEntry, right: TrashEntry): number {
  const time = Date.parse(right.deletedAt) - Date.parse(left.deletedAt);
  if (time !== 0) return time;
  return left.id < right.id ? 1 : left.id > right.id ? -1 : 0;
}
