/**
 * Version-1 Trash entry store over a reserved storage area.
 *
 * The same implementation serves notebook-local hidden Trash
 * (`.cartapacio/trash/entries/<id>/`) and the legacy app-data area
 * (`trash/entries/<id>/`) retained for migration. Metadata/payload bytes use
 * the shared pure core trash codec.
 */

import { randomUUID } from 'node:crypto';
import type { DirEntry } from '../../../core/model/types.js';
import {
  parseTrashMeta,
  serializeTrashMeta,
  type StoredTrashEntry,
  type TrashEntry
} from '../../../core/storage/trash.js';

/** Reserved area operations needed by the Trash store. */
export interface TrashArea {
  /** List entries under a reserved relative path. */
  listDir(rel: string): Promise<DirEntry[]>;
  /** Read a UTF-8 file from the reserved area. */
  readText(rel: string): Promise<string>;
  /** Read exact bytes from the reserved area. */
  readBytes(rel: string): Promise<Uint8Array>;
  /** Atomically write bytes inside the reserved area. */
  writeAtomic(rel: string, bytes: Uint8Array, opts?: { createParents?: boolean }): Promise<void>;
  /** Create a directory inside the reserved area. */
  mkdir(rel: string, opts?: { recursive?: boolean }): Promise<void>;
  /** Remove a directory tree inside the reserved area. */
  removeTree(rel: string): Promise<void>;
}

function safeEntryId(id: string): boolean {
  return (
    id !== '' &&
    id !== '.' &&
    id !== '..' &&
    !id.includes('/') &&
    !id.includes('\\') &&
    !id.includes('\0')
  );
}

/** Persistent Trash entry operations over one reserved area and entries prefix. */
export class TrashStore {
  constructor(
    private readonly area: TrashArea,
    private readonly entriesPrefix = 'trash/entries'
  ) {}

  private entryDir(id: string): string {
    if (!safeEntryId(id)) throw new Error(`Invalid Trash entry id: ${JSON.stringify(id)}`);
    return `${this.entriesPrefix}/${id}`;
  }

  /** List valid entries newest first. */
  async list(): Promise<TrashEntry[]> {
    let entries: DirEntry[];
    try {
      entries = await this.area.listDir(this.entriesPrefix);
    } catch {
      return [];
    }
    const result: TrashEntry[] = [];
    for (const entry of entries) {
      if (entry.kind !== 'dir' || !safeEntryId(entry.name)) continue;
      try {
        const metaText = await this.area.readText(`${this.entriesPrefix}/${entry.name}/meta.conf`);
        const parsed = parseTrashMeta(metaText);
        if (parsed) result.push({ ...parsed.entry, id: entry.name });
      } catch {
        // malformed entries ignored
      }
    }
    return result.sort((a, b) => {
      const time = Date.parse(b.deletedAt) - Date.parse(a.deletedAt);
      return time !== 0 ? time : b.id.localeCompare(a.id);
    });
  }

  /** Persist an exact page snapshot and return its entry id. */
  async persistPage(
    notebookRoot: string,
    pageBase: string,
    contentBytes: Uint8Array | null,
    directories: readonly string[],
    files: { relativePath: string; bytes: Uint8Array }[],
    label: string,
    deletedAt: string
  ): Promise<string> {
    const id = `${Date.now()}-${randomUUID().slice(0, 8)}`;
    const stored: StoredTrashEntry = {
      entry: {
        id,
        kind: 'page',
        notebookRoot,
        pageBase,
        resourcePath: null,
        label,
        deletedAt
      },
      directories: directories.map(String),
      files: [
        ...(contentBytes ? [`${pageBase}.md`] : []),
        ...files.map((file) => String(file.relativePath))
      ]
    };
    await this.writeStoredEntry(id, stored, [
      ...(contentBytes ? [{ relativePath: `${pageBase}.md`, bytes: contentBytes }] : []),
      ...files
    ]);
    return id;
  }

  /** Persist one deleted resource's exact bytes and return its entry id. */
  async persistResource(
    notebookRoot: string,
    pageBase: string,
    resourcePath: string,
    bytes: Uint8Array,
    label: string,
    deletedAt: string
  ): Promise<string> {
    const id = `${Date.now()}-${randomUUID().slice(0, 8)}`;
    const stored: StoredTrashEntry = {
      entry: {
        id,
        kind: 'resource',
        notebookRoot,
        pageBase,
        resourcePath,
        label,
        deletedAt
      },
      directories: [],
      files: [String(resourcePath)]
    };
    await this.writeStoredEntry(id, stored, [{ relativePath: String(resourcePath), bytes }]);
    return id;
  }

  /** Import an existing stored entry verbatim (used by legacy migration). */
  async importEntry(
    stored: StoredTrashEntry,
    payloads: { relativePath: string; bytes: Uint8Array }[]
  ): Promise<void> {
    const id = stored.entry.id;
    await this.writeStoredEntry(id, stored, payloads);
  }

  private async writeStoredEntry(
    id: string,
    stored: StoredTrashEntry,
    payloads: { relativePath: string; bytes: Uint8Array }[]
  ): Promise<void> {
    const baseDir = this.entryDir(id);
    try {
      for (const file of payloads) {
        await this.area.writeAtomic(`${baseDir}/payload/${file.relativePath}`, file.bytes, {
          createParents: true
        });
      }
      for (const dir of stored.directories) {
        await this.area.mkdir(`${baseDir}/payload/${dir}`, { recursive: true });
      }
      await this.area.writeAtomic(
        `${baseDir}/meta.conf`,
        new TextEncoder().encode(serializeTrashMeta(stored)),
        { createParents: true }
      );
    } catch (error) {
      await this.area.removeTree(baseDir).catch(() => undefined);
      throw error;
    }
  }

  /** Load full metadata and payload paths for one entry. */
  async load(id: string): Promise<StoredTrashEntry | null> {
    if (!safeEntryId(id)) return null;
    try {
      const metaText = await this.area.readText(`${this.entriesPrefix}/${id}/meta.conf`);
      const parsed = parseTrashMeta(metaText);
      if (!parsed) return null;
      parsed.entry.id = id;
      return parsed;
    } catch {
      return null;
    }
  }

  /** Read exact payload bytes for one file path stored in an entry. */
  async readPayload(id: string, relativePath: string): Promise<Uint8Array> {
    return this.area.readBytes(`${this.entryDir(id)}/payload/${relativePath}`);
  }

  /** Remove one Trash entry permanently or after restore/undo. */
  async remove(id: string): Promise<void> {
    if (!safeEntryId(id)) return;
    await this.area.removeTree(`${this.entriesPrefix}/${id}`);
  }

  /** Empty all Trash entries. */
  async empty(): Promise<void> {
    try {
      await this.area.removeTree(this.entriesPrefix);
    } catch {
      // already empty
    }
  }
}
