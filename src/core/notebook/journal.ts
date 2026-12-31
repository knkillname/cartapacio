/** Journal date paths and open-or-create planning. */

import { DEFAULT_JOURNAL_FOLDER } from '../config/toml.js';
import { createNote, parseNote, serializeNote } from '../document/note.js';
import { asRelPath, pageBaseFromContent, type RelPath } from '../model/paths.js';
import type { StorageAdapter } from '../ports/storage.js';
import type { DateParts } from './calendar.js';
import { pageDisplayTitle } from './slug.js';
import { NotebookError } from './types.js';

/** Format a date as zero-padded YYYY-MM-DD. */
export function formatDateParts(date: DateParts): string {
  return `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
}

/** Parse validated date parts from YYYY-MM-DD. */
export function parseDateParts(date: DateParts): string {
  return formatDateParts(date);
}

/** Return notebook-relative journal note path under the configured folder. */
export function journalRelativePath(folder: string, date: DateParts): RelPath {
  const normalizedFolder = folder.replace(/\/+$/u, '') || DEFAULT_JOURNAL_FOLDER;
  return asRelPath(
    `${normalizedFolder}/${String(date.year).padStart(4, '0')}/${String(date.month).padStart(2, '0')}/${formatDateParts(date)}.md`
  );
}

/** Return the ISO date title for a journal entry. */
export function journalTitle(date: DateParts): string {
  return formatDateParts(date);
}

/** Build new-page body with automatic H1 heading and optional template body. */
export function newPageBody(_title: string, base: RelPath, templateBody?: string | null): string {
  const heading = pageDisplayTitle(pageBaseFromContent(base) ?? base)
    .replace(/\s+/gu, ' ')
    .trim();
  const template = templateBody?.trim() ?? '';
  return template === '' ? `# ${heading}\n` : `# ${heading}\n\n${templateBody}`;
}

/** Result of opening or creating a journal entry. */
export interface JournalOpen {
  /** Documented `relativePath` property value. */
  relativePath: RelPath;
  /** Documented `created` property value. */
  created: boolean;
}

/** Open an existing marker-valid journal note or create a new one. */
export async function openJournalNote(
  storage: StorageAdapter,
  folder: string,
  date: DateParts,
  now: string,
  templateBody?: string | null
): Promise<JournalOpen> {
  const relativePath = journalRelativePath(folder, date);
  const stat = await storage.stat(relativePath);
  if (stat) {
    if (stat.kind !== 'file') {
      throw new NotebookError('blocked', 'Journal path is not a regular file', relativePath);
    }
    const text = await storage.readText(relativePath);
    if (!parseNote(text, journalTitle(date), now, now)) {
      throw new NotebookError('blocked', 'Journal path is not a Cartapacio note', relativePath);
    }
    return { relativePath, created: false };
  }
  const title = journalTitle(date);
  const note = createNote(title, newPageBody(title, relativePath, templateBody), now);
  await storage.writeExclusive(relativePath, new TextEncoder().encode(serializeNote(note)), {
    createParents: true
  });
  return { relativePath, created: true };
}
