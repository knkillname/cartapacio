/** Task list extraction, notebook aggregation, and completion. */

import { extractTasks } from '../document/markdown.js';
import { parseNote, serializeNote } from '../document/note.js';
import { pageBaseFromContent, pageContentPath, type RelPath } from '../model/paths.js';
import type { PageNode } from '../model/types.js';
import type { StorageAdapter } from '../ports/storage.js';
import type { WorkspaceIndex } from '../notebook/workspace-index.js';
import { notePaths, pageDisplayTitle } from '../notebook/slug.js';

/** One pending task associated with its source page. */
export interface PendingTask {
  /** Documented `noteRelativePath` property value. */
  noteRelativePath: RelPath;
  /** Documented `noteTitle` property value. */
  noteTitle: string;
  /** Documented `text` property value. */
  text: string;
  /** Documented `markerStart` property value. */
  markerStart: number;
  /** Documented `markerEnd` property value. */
  markerEnd: number;
}

/** Aggregated pending tasks and skipped unreadable/malformed notes. */
export interface PendingTasks {
  /** Documented `tasks` property value. */
  tasks: PendingTask[];
  /** Documented `skippedNotes` property value. */
  skippedNotes: RelPath[];
}

/** Collect unchecked tasks from every readable marker-valid page. */
export async function collectPendingTasks(
  storage: StorageAdapter,
  pages: readonly PageNode[],
  options: {
    /** Documented `shouldCancel` property value. */
    shouldCancel?: () => boolean;
    /** Optional stat-invalidated workspace cache of lexical task summaries. */
    workspaceIndex?: WorkspaceIndex;
  } = {}
): Promise<PendingTasks> {
  const result: PendingTasks = { tasks: [], skippedNotes: [] };
  for (const relativePath of notePaths(pages)) {
    if (options.shouldCancel?.()) throw new Error('cancelled');
    const base = pageBaseFromContent(relativePath) ?? relativePath;
    const title = pageDisplayTitle(base);
    const cached = options.workspaceIndex?.taskEntries(base) ?? null;
    if (cached !== null) {
      for (const task of cached) {
        if (task.checked) continue;
        result.tasks.push({
          noteRelativePath: relativePath,
          noteTitle: title,
          text: task.text,
          markerStart: task.markerStart,
          markerEnd: task.markerEnd
        });
      }
      continue;
    }
    try {
      const text = await storage.readText(relativePath);
      const note = parseNote(text, '', '1970-01-01T00:00:00Z', '1970-01-01T00:00:00Z');
      if (!note) {
        result.skippedNotes.push(relativePath);
        continue;
      }
      for (const task of extractTasks(note.body)) {
        if (task.checked) continue;
        result.tasks.push({
          noteRelativePath: relativePath,
          noteTitle: title,
          text: task.text,
          markerStart: task.markerStart,
          markerEnd: task.markerEnd
        });
      }
    } catch {
      result.skippedNotes.push(relativePath);
    }
  }
  return result;
}

/** Mark one exact pending task marker done and save atomically with refreshed timestamp. */
export async function completeTask(
  storage: StorageAdapter,
  noteRelativePath: RelPath,
  markerStart: number,
  markerEnd: number,
  now: string
): Promise<void> {
  if (!noteRelativePath.endsWith('.md')) {
    throw new Error('invalid note path');
  }
  const text = await storage.readText(noteRelativePath);
  const note = parseNote(text, '', now, now);
  if (!note) throw new Error('invalid note');
  if (note.body.slice(markerStart, markerEnd) !== '[ ]') {
    throw new Error('task marker changed or is invalid');
  }
  note.body = `${note.body.slice(0, markerStart)}[x]${note.body.slice(markerEnd)}`;
  note.updated = now;
  const baseline = await storage.baseline(noteRelativePath);
  await storage.writeAtomic(noteRelativePath, new TextEncoder().encode(serializeNote(note)), {
    expected: baseline,
    preserveMode: true
  });
}

export { pageContentPath };
