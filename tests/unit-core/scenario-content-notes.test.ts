import { describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import {
  NOTE_MIME,
  createNote,
  isValidTimestamp,
  parseNote,
  serializeNote
} from '../../src/core/document/index.js';
import { createNoteWithTemplate, renamePage } from '../../src/core/notebook/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-26T00:00:00+00:00';
const LATER = '2026-12-27T08:30:00+00:00';

describe('markdown note metadata and heading preservation', () => {
  it('writes title and valid created/updated timestamps in new note metadata', async () => {
    const note = createNote('Welcome', '# Welcome\n', NOW);
    expect(note.title).toBe('Welcome');
    expect(isValidTimestamp(note.created)).toBe(true);
    expect(isValidTimestamp(note.updated)).toBe(true);
    const serialized = serializeNote(note);
    expect(serialized).toContain(`mime: ${NOTE_MIME}`);
    expect(serialized).toMatch(/^title: Welcome$/mu);
    expect(serialized).toContain(`created: ${NOW}`);
    expect(serialized).toContain(`updated: ${NOW}`);
    const parsed = parseNote(serialized, '', NOW, NOW);
    expect(parsed?.title).toBe('Welcome');
    expect(parsed?.created).toBe(NOW);
    expect(parsed?.updated).toBe(NOW);

    const storage = new MemoryStorageAdapter();
    const path = await createNoteWithTemplate(storage, null, 'Welcome', NOW);
    expect(path).toBe('welcome.md');
    const fileText = await storage.readText(path);
    const fileNote = parseNote(fileText, '', NOW, NOW);
    expect(fileNote?.title).toBe('Welcome');
    expect(fileNote?.created).toBe(NOW);
    expect(fileNote?.updated).toBe(NOW);
    expect(isValidTimestamp(fileNote?.created)).toBe(true);
    expect(isValidTimestamp(fileNote?.updated)).toBe(true);
    expect(fileNote?.body).toBe('# Welcome\n');
  });

  it('keeps the original body heading when a note is renamed', async () => {
    const storage = new MemoryStorageAdapter();
    const original = `---\nmime: ${NOTE_MIME}\ntitle: Previous Title\ncreated: ${NOW}\nupdated: ${NOW}\n---\n# Previous Title\n\nBody stays.\n`;
    storage.seedFile(asRelPath('previous-title.md'), original);
    const change = await renamePage(storage, asRelPath('previous-title'), 'Renamed Page', LATER);
    expect(change).toEqual({ oldBase: 'previous-title', newBase: 'renamed-page' });
    expect(await storage.stat(asRelPath('previous-title.md'))).toBeNull();
    const updatedText = await storage.readText(asRelPath('renamed-page.md'));
    const updatedNote = parseNote(updatedText, '', LATER, LATER);
    expect(updatedNote?.title).toBe('Renamed Page');
    expect(updatedNote?.body).toBe('# Previous Title\n\nBody stays.\n');
    expect(updatedNote?.body.startsWith('# Previous Title')).toBe(true);
    expect(updatedNote?.updated).toBe(LATER);
  });
});
