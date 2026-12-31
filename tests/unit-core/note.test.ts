import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  NOTE_MIME,
  classifySaveConflict,
  createNote,
  getTags,
  inspectNoteHeader,
  parseNote,
  serializeNote,
  setTags,
  splitFrontMatter
} from '../../src/core/document/note.js';

const FIXTURES = join(process.cwd(), 'tests', 'fixtures');
const NOW = '2026-12-26T00:00:00+00:00';

describe('note codec', () => {
  it('loads golden valid notes and inspects their marker header', () => {
    for (const file of ['home.md', 'note-format.md', 'rich-yaml.md']) {
      const contents = readFileSync(join(FIXTURES, 'notes', file), 'utf8');
      const header = inspectNoteHeader(contents);
      expect(header.kind, file).toBe('note');
      const note = parseNote(contents, 'Fallback', NOW, NOW);
      expect(note, file).not.toBeNull();
      expect(note?.metadata.mime).toBe(NOTE_MIME);
    }
  });

  it('rejects plain and malformed Markdown as non-notes', () => {
    for (const file of ['plain.md', 'malformed.md']) {
      const contents = readFileSync(join(FIXTURES, 'notes', file), 'utf8');
      expect(inspectNoteHeader(contents).kind, file).toBe('not-note');
      expect(parseNote(contents, 'Fallback', NOW, NOW), file).toBeNull();
    }
    expect(splitFrontMatter('---\nmime: x\n')).toBeNull();
  });

  it('preserves unknown metadata and handles tags safely', () => {
    const contents = readFileSync(join(FIXTURES, 'notes', 'rich-yaml.md'), 'utf8');
    const note = parseNote(contents, 'Fallback', NOW, NOW);
    expect(note).not.toBeNull();
    if (!note) return;
    expect(note.metadata.author).toEqual({ name: 'Ada' });
    expect(note.metadata['custom-list']).toEqual([1, 2, 3]);
    expect(getTags(note.metadata)).toEqual(['ideas', 'work']);
    expect(setTags(note, ['work'])).toBe(true);
    expect(getTags(note.metadata)).toEqual(['work']);
    const reserialized = serializeNote(note);
    const reparsed = parseNote(reserialized, 'Fallback', NOW, NOW);
    expect(reparsed?.metadata.author).toEqual({ name: 'Ada' });
    expect(reparsed?.metadata.title).toBeUndefined();
    expect(reserialized).not.toMatch(/^title:/mu);
    expect(reparsed?.body).toBe(note.body);
    const weird = { ...note.metadata, tags: 'not-a-list' };
    expect(getTags(weird)).toBeNull();
    const noteWeird = { ...note, metadata: weird };
    expect(setTags(noteWeird, ['x'])).toBe(false);
    expect(noteWeird.metadata.tags).toBe('not-a-list');
  });

  it('omits title metadata, writes marker, and sets timestamps on new notes', () => {
    const note = createNote('', '# Unnamed Page 1\n', NOW);
    const text = serializeNote(note);
    expect(text).toContain(`mime: ${NOTE_MIME}`);
    expect(text).not.toMatch(/^title:/mu);
    const parsed = parseNote(text, 'Fallback', NOW, NOW);
    expect(parsed?.metadata.title).toBeUndefined();
    expect(parsed?.body).toBe('# Unnamed Page 1\n');
  });

  it('classifies unchanged, modified, missing, and non-note baselines', () => {
    const baseline = '---\nmime: application/x-cartapacio-note\n---\nBody\n';
    expect(classifySaveConflict(baseline, baseline)).toBe('unchanged');
    expect(classifySaveConflict(null, baseline)).toBe('missing');
    expect(
      classifySaveConflict(
        '---\nmime: application/x-cartapacio-note\ntitle: Changed\n---\nBody\n',
        baseline
      )
    ).toBe('modified-note');
    expect(classifySaveConflict('# plain markdown', baseline)).toBe('non-note');
  });
});
