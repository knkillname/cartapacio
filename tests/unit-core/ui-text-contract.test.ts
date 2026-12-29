import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, files);
    else if (/\.(?:ts|vue)$/u.test(entry)) files.push(full);
  }
  return files;
}

function userFacingMessages(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const file of [
    ...walk(join(ROOT, 'src/renderer/src')),
    ...walk(join(ROOT, 'src/electron/main'))
  ]) {
    const relativePath = file.slice(ROOT.length + 1);
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\b(?:t|tn|tf|tnf)\(\s*['"]([^'"]+)['"]/gu)) {
      const msgid = match[1]!;
      const sources = found.get(msgid) ?? [];
      if (!sources.includes(relativePath)) sources.push(relativePath);
      found.set(msgid, sources);
    }
  }
  return found;
}

describe('UI text contract', () => {
  const messages = userFacingMessages();

  it('keeps single-sentence user-facing messages free of trailing periods', () => {
    const offenders: string[] = [];
    for (const msgid of messages.keys()) {
      if (!msgid.endsWith('.')) continue;
      const sentenceEnds = (msgid.match(/[.!?](?=\s|$)/gu) ?? []).length;
      if (sentenceEnds < 2) offenders.push(msgid);
    }
    expect(offenders).toEqual([]);
  });

  it('uses page terminology instead of note or folder wording in content-facing UI', () => {
    const noteOffenders: string[] = [];
    const folderOffenders: string[] = [];
    const allowedFolderMessages = [
      'Journal Folder',
      'Choose Journal Folder',
      'Add Ignored Folder',
      '%1$s — Link target is in an ignored folder',
      'Folder…',
      'New Folder Notebook…',
      'Choose whether the notebook is a folder or a ZIP file',
      'Choose whether to create the notebook in a folder or as a ZIP file'
    ];
    // GitHub alert marker `[!NOTE]` uses the standardized GitHub title "Note".
    const allowedNoteMessages = ['Note'];
    for (const msgid of messages.keys()) {
      if (
        /\b(?:note|notes)\b/iu.test(msgid) &&
        !allowedNoteMessages.some((allowed) => msgid === allowed)
      ) {
        noteOffenders.push(msgid);
      }
      if (
        /\bfolder\b/iu.test(msgid) &&
        !allowedFolderMessages.some((allowed) => msgid === allowed)
      ) {
        folderOffenders.push(msgid);
      }
    }
    expect(noteOffenders).toEqual([]);
    expect(folderOffenders).toEqual([]);
  });

  it('keeps the About dialog copy and placeholders page-oriented', () => {
    const about = readFileSync(join(ROOT, 'src/renderer/src/components/AboutDialog.vue'), 'utf8');
    expect(about).toContain("t('About Cartapacio')");
    expect(about).toContain("tf('Version %1$s', [version])");
    expect(about).not.toMatch(/\b(?:note|notes)\b/iu);
    const noNotebook = readFileSync(
      join(ROOT, 'src/renderer/src/components/NoNotebookPlaceholder.vue'),
      'utf8'
    );
    expect(noNotebook).toContain(
      'Choose a notebook of Markdown pages or create a new local-first notebook'
    );
  });
});
