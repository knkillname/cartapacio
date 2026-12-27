/** Persistent app-wide trash store using the versioned trash metadata format. */

import { randomUUID } from 'node:crypto';
import { asRelPath } from '../../../core/model/paths.js';
import type { RelPath } from '../../../core/model/paths.js';
import {
  parseTrashMeta,
  serializeTrashMeta,
  type StoredTrashEntry,
  type TrashEntry
} from '../../../core/storage/trash.js';
import type { NodeStorageAdapter } from './node-storage.js';

/** Persistent trash under app data root/trash/entries/<id>. */
export class TrashStore {
  constructor(private readonly storage: NodeStorageAdapter) {}

  private entryDir(id: string): RelPath {
    return asRelPath(`trash/entries/${id}`);
  }

  /** List valid entries newest first. */
  async list(): Promise<TrashEntry[]> {
    let entries;
    try {
      entries = await this.storage.listDir(asRelPath('trash/entries'));
    } catch {
      return [];
    }
    const result: TrashEntry[] = [];
    for (const entry of entries) {
      if (entry.kind !== 'dir') continue;
      try {
        const metaText = await this.storage.readText(
          asRelPath(`trash/entries/${entry.name}/meta.conf`)
        );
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
    pageBase: RelPath,
    contentBytes: Uint8Array | null,
    directories: RelPath[],
    files: { relativePath: RelPath; bytes: Uint8Array }[],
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
    const baseDir = this.entryDir(id);
    try {
      if (contentBytes) {
        await this.storage.writeAtomic(
          asRelPath(`${baseDir}/payload/${pageBase}.md`),
          contentBytes,
          { createParents: true }
        );
      }
      for (const file of files) {
        await this.storage.writeAtomic(
          asRelPath(`${baseDir}/payload/${file.relativePath}`),
          file.bytes,
          { createParents: true }
        );
      }
      // Ensure empty directories are captured too.
      for (const dir of directories) {
        await this.storage.mkdir(asRelPath(`${baseDir}/payload/${dir}`), { recursive: true });
      }
      await this.storage.writeAtomic(
        asRelPath(`${baseDir}/meta.conf`),
        new TextEncoder().encode(serializeTrashMeta(stored)),
        { createParents: true }
      );
      return id;
    } catch (error) {
      await this.storage.removeTree(baseDir).catch(() => undefined);
      throw error;
    }
  }

  /** Persist one deleted resource's exact bytes and return its entry id. */
  async persistResource(
    notebookRoot: string,
    pageBase: RelPath,
    resourcePath: RelPath,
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
    const baseDir = this.entryDir(id);
    try {
      await this.storage.writeAtomic(asRelPath(`${baseDir}/payload/${resourcePath}`), bytes, {
        createParents: true
      });
      await this.storage.writeAtomic(
        asRelPath(`${baseDir}/meta.conf`),
        new TextEncoder().encode(serializeTrashMeta(stored)),
        { createParents: true }
      );
      return id;
    } catch (error) {
      await this.storage.removeTree(baseDir).catch(() => undefined);
      throw error;
    }
  }

  /** Load full metadata and payload paths for one entry. */
  async load(id: string): Promise<StoredTrashEntry | null> {
    try {
      const metaText = await this.storage.readText(asRelPath(`trash/entries/${id}/meta.conf`));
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
    return this.storage.readBytes(asRelPath(`trash/entries/${id}/payload/${relativePath}`));
  }

  /** Remove one trash entry permanently or after restore/undo. */
  async remove(id: string): Promise<void> {
    await this.storage.removeTree(this.entryDir(id));
  }

  /** Empty all trash entries. */
  async empty(): Promise<void> {
    try {
      await this.storage.removeTree(asRelPath('trash/entries'));
    } catch {
      // already empty
    }
  }
}
