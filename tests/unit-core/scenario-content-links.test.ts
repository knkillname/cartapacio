import { describe, expect, it } from 'vitest';
import { asRelPath, type RelPath } from '../../src/core/model/index.js';
import type { WriteOptions, WriteResult } from '../../src/core/model/types.js';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { rewriteLinks } from '../../src/core/links/index.js';
import { renamePage } from '../../src/core/notebook/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-26T00:00:00+00:00';

function note(title: string, body: string): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

class FailingWriteStorage extends MemoryStorageAdapter {
  failPath: string | null = null;

  override writeAtomic(rel: RelPath, bytes: Uint8Array, opts: WriteOptions): Promise<WriteResult> {
    if (this.failPath === rel) {
      return Promise.reject(new Error(`EACCES: cannot write ${rel}`));
    }
    return super.writeAtomic(rel, bytes, opts);
  }
}

describe('markdown link rewriting scenarios', () => {
  it('rewrites ../b.md to ../archive/b.md when b.md moves to archive/b.md', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('notes/c.md'), note('C', 'Before [B](../b.md) after.\n'));
    storage.seedFile(asRelPath('b.md'), note('B', '# B\n'));
    const errors = await rewriteLinks(storage, asRelPath('b'), asRelPath('archive/b'), NOW);
    expect(errors).toEqual([]);
    const text = await storage.readText(asRelPath('notes/c.md'));
    expect(text).toContain('Before [B](../archive/b.md) after.');
    expect(text).not.toContain('[B](../b.md)');
  });

  it('rewrites links to a pending projects.md when the implicit parent page is renamed to work', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('a.md'), note('A', '[Projects](projects.md)\n'));
    storage.seedDir(asRelPath('projects'));
    storage.seedFile(asRelPath('projects/Child.md'), note('Child', '# Child\n'));
    const change = await renamePage(storage, asRelPath('projects'), 'Work', NOW);
    expect(change).toEqual({ oldBase: 'projects', newBase: 'work' });
    expect(await storage.stat(asRelPath('work/Child.md'))).not.toBeNull();
    expect(await storage.stat(asRelPath('projects/Child.md'))).toBeNull();

    const errors = await rewriteLinks(storage, change.oldBase, change.newBase, NOW);
    expect(errors).toEqual([]);
    expect(await storage.readText(asRelPath('a.md'))).toContain('[Projects](work.md)');
  });

  it('reports a rewrite failure and leaves the referencing note unchanged while the rename applies', async () => {
    const storage = new FailingWriteStorage();
    const original = note('A', 'Keep [B](b.md) intact.\n');
    storage.seedFile(asRelPath('a.md'), original);
    storage.seedFile(asRelPath('b.md'), note('B', '# B\n'));
    const change = await renamePage(storage, asRelPath('b'), 'Beta', NOW);
    expect(change).toEqual({ oldBase: 'b', newBase: 'beta' });
    expect(await storage.stat(asRelPath('beta.md'))).not.toBeNull();
    expect(await storage.stat(asRelPath('b.md'))).toBeNull();

    storage.failPath = 'a.md';
    const errors = await rewriteLinks(storage, change.oldBase, change.newBase, NOW);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.notePath).toBe('a.md');
    expect(errors[0]?.message).toContain('EACCES');
    expect(await storage.readText(asRelPath('a.md'))).toBe(original);
    expect(await storage.stat(asRelPath('beta.md'))).not.toBeNull();
  });
});
