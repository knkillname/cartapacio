import { describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import { NOTE_MIME, parseNote } from '../../src/core/document/index.js';
import { extractTasks } from '../../src/core/document/markdown.js';
import {
  createNoteWithTemplate,
  createUntitledNoteWithTemplate,
  deletePage,
  movePage,
  renamePage
} from '../../src/core/notebook/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-26T00:00:00+00:00';
const NEXT = '2026-12-27T00:00:00+00:00';

function noteText(title: string, body = `# ${title}\n`): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

describe('note management scenarios', () => {
  it('renames an implicit directory page and keeps it as a pending page', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedDir(asRelPath('Pending'));
    storage.seedFile(asRelPath('Pending/Child.md'), noteText('Child'));
    const change = await renamePage(storage, asRelPath('Pending'), 'Projects', NOW);
    expect(change).toEqual({ oldBase: 'Pending', newBase: 'projects' });
    expect(await storage.stat(asRelPath('projects'))).toMatchObject({ kind: 'dir' });
    expect(await storage.stat(asRelPath('Pending'))).toBeNull();
    expect(await storage.stat(asRelPath('projects.md'))).toBeNull();
    expect(await storage.stat(asRelPath('projects/Child.md'))).toMatchObject({ kind: 'file' });
  });

  it('keeps existing filename casing for case-only title slugs', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('Pending.md'), noteText('Pending', '# Pending\n'));
    const change = await renamePage(storage, asRelPath('Pending'), 'Pending', NOW);
    expect(change).toEqual({ oldBase: 'Pending', newBase: 'Pending' });
    expect(await storage.stat(asRelPath('Pending.md'))).toMatchObject({ kind: 'file' });
    expect(await storage.stat(asRelPath('pending.md'))).toBeNull();
  });

  it('keeps subpages and assets together when moving a page bundle', async () => {
    const storage = new MemoryStorageAdapter();
    await createNoteWithTemplate(storage, null, 'Target', NOW);
    await createNoteWithTemplate(storage, null, 'Parent', NOW);
    await createNoteWithTemplate(storage, asRelPath('parent'), 'Child', NOW);
    await storage.writeExclusive(
      asRelPath('parent/asset.bin'),
      new TextEncoder().encode('asset-bytes'),
      { createParents: true }
    );
    const moved = await movePage(storage, asRelPath('parent'), asRelPath('target'));
    expect(moved).toEqual({ oldBase: 'parent', newBase: 'target/parent' });
    expect(await storage.stat(asRelPath('parent.md'))).toBeNull();
    expect(await storage.stat(asRelPath('parent'))).toBeNull();
    expect(await storage.stat(asRelPath('target/parent.md'))).toMatchObject({ kind: 'file' });
    expect(await storage.readText(asRelPath('target/parent/child.md'))).not.toContain('title:');
    expect(await storage.readText(asRelPath('target/parent/child.md'))).toContain('# Child');
    expect(await storage.readText(asRelPath('target/parent/asset.bin'))).toBe('asset-bytes');
  });

  it('rejects a move collision without overwriting either page', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('source.md'), noteText('Source', '# Source\n'));
    storage.seedFile(asRelPath('target.md'), noteText('Target', '# Target\n'));
    storage.seedFile(
      asRelPath('target/source.md'),
      noteText('Source', '# Existing destination source\n')
    );
    const originalSource = await storage.readText(asRelPath('source.md'));
    const originalTarget = await storage.readText(asRelPath('target/source.md'));
    await expect(movePage(storage, asRelPath('source'), asRelPath('target'))).rejects.toMatchObject(
      { code: 'already-exists' }
    );
    expect(await storage.readText(asRelPath('source.md'))).toBe(originalSource);
    expect(await storage.readText(asRelPath('target/source.md'))).toBe(originalTarget);
    expect(await storage.stat(asRelPath('target/source'))).toBeNull();
  });

  it('reuses the lowest free untitled page number after deletion', async () => {
    const storage = new MemoryStorageAdapter();
    expect(await createUntitledNoteWithTemplate(storage, null, NOW)).toBe('unnamed-page-1.md');
    expect(await createUntitledNoteWithTemplate(storage, null, NOW)).toBe('unnamed-page-2.md');
    expect(await createUntitledNoteWithTemplate(storage, null, NOW)).toBe('unnamed-page-3.md');
    await deletePage(storage, asRelPath('unnamed-page-2'));
    const recreated = await createUntitledNoteWithTemplate(storage, null, NOW);
    expect(recreated).toBe('unnamed-page-2.md');
    expect(await storage.stat(asRelPath('unnamed-page-1.md'))).not.toBeNull();
    expect(await storage.stat(asRelPath('unnamed-page-3.md'))).not.toBeNull();
  });

  it('writes a visible placeholder heading when creating a subpage', async () => {
    const storage = new MemoryStorageAdapter();
    await createNoteWithTemplate(storage, null, 'Parent', NOW);
    const path = await createUntitledNoteWithTemplate(storage, asRelPath('parent'), NOW);
    expect(path).toBe('parent/unnamed-page-1.md');
    const text = await storage.readText(path);
    const parsed = parseNote(text, 'Fallback', NOW, NOW);
    expect(parsed?.body).toBe('# Unnamed Page 1\n');
    expect(text).not.toMatch(/^title:/mu);
  });

  it('leaves the body heading unchanged when renaming a page', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(
      asRelPath('old-title.md'),
      noteText('Old Title', '# Old Title\n\nBody paragraph.\n')
    );
    const change = await renamePage(storage, asRelPath('old-title'), 'New Title', NEXT);
    expect(change).toEqual({ oldBase: 'old-title', newBase: 'new-title' });
    const text = await storage.readText(asRelPath('new-title.md'));
    const parsed = parseNote(text, '', NEXT, NEXT);
    expect(parsed?.metadata.title).toBe('Old Title');
    expect(parsed?.body).toBe('# Old Title\n\nBody paragraph.\n');
    expect(parsed?.metadata.updated).toBe(NOW);
  });
});

describe('task tracking scenarios', () => {
  it('does not treat plain bullets, ordered items, or paragraph text as tasks', () => {
    const body = [
      'A paragraph mentioning [ ] inline text.',
      '',
      '- Plain bullet item',
      '* Another bullet item',
      '1. Ordered item',
      '> - [ ] Quoted example is still a task?'
    ].join('\n');
    expect(
      extractTasks(
        '- Plain bullet item\n* Another bullet item\n1. Ordered item\n\nParagraph [ ] text\n'
      )
    ).toEqual([]);
    const tasks = extractTasks(body);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ checked: false, text: 'Quoted example is still a task?' });
    expect(
      extractTasks('- [ ] Real task\n- [x] Done task\n').map((task) => [task.checked, task.text])
    ).toEqual([
      [false, 'Real task'],
      [true, 'Done task']
    ]);
  });
});
