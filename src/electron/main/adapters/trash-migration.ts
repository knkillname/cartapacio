/**
 * Idempotent migration of legacy app-data Trash entries into notebook-local
 * hidden Trash. Copies and verifies payload bytes before removing legacy
 * entries; orphans and failures remain untouched in app data.
 */

import {
  serializeTrashMeta,
  type StoredTrashEntry,
  type TrashEntry
} from '../../../core/storage/trash.js';
import type { TrashStore } from './trash-store.js';

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

async function loadPayloads(
  store: TrashStore,
  id: string,
  stored: StoredTrashEntry
): Promise<{ relativePath: string; bytes: Uint8Array }[]> {
  const payloads: { relativePath: string; bytes: Uint8Array }[] = [];
  for (const file of stored.files) {
    payloads.push({ relativePath: file, bytes: await store.readPayload(id, file) });
  }
  return payloads;
}

async function storedMatches(
  store: TrashStore,
  id: string,
  expected: StoredTrashEntry,
  payloads: { relativePath: string; bytes: Uint8Array }[]
): Promise<boolean> {
  const current = await store.load(id);
  if (!current) return false;
  if (serializeTrashMeta(current) !== serializeTrashMeta(expected)) return false;
  if (current.files.length !== expected.files.length) return false;
  for (const payload of payloads) {
    try {
      const actual = await store.readPayload(id, payload.relativePath);
      if (!sameBytes(actual, payload.bytes)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

/** Migrate matching legacy entries for one canonical notebook root. */
export async function migrateLegacyTrash(input: {
  legacy: TrashStore;
  target: TrashStore;
  notebookRoot: string;
  entries?: readonly TrashEntry[];
}): Promise<{ migrated: number; failed: number }> {
  let migrated = 0;
  let failed = 0;
  const entries =
    input.entries ??
    (await input.legacy.list()).filter((entry) => entry.notebookRoot === input.notebookRoot);
  for (const entry of entries) {
    if (entry.notebookRoot !== input.notebookRoot) continue;
    let stored: StoredTrashEntry | null = null;
    try {
      stored = await input.legacy.load(entry.id);
      if (!stored) continue;
      const payloads = await loadPayloads(input.legacy, entry.id, stored);
      if (await input.target.load(entry.id)) {
        if (await storedMatches(input.target, entry.id, stored, payloads)) {
          await input.legacy.remove(entry.id);
          migrated += 1;
        } else {
          failed += 1;
        }
        continue;
      }
      await input.target.importEntry(stored, payloads);
      if (await storedMatches(input.target, entry.id, stored, payloads)) {
        await input.legacy.remove(entry.id);
        migrated += 1;
      } else {
        await input.target.remove(entry.id).catch(() => undefined);
        failed += 1;
      }
    } catch {
      if (stored && !(await input.target.load(entry.id))) {
        // importEntry cleans up partial writes; avoid touching legacy data.
      }
      failed += 1;
    }
  }
  return { migrated, failed };
}
