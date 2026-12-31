import { describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/note.js';
import { asRelPath, type RelPath } from '../../src/core/model/index.js';
import { findPage, scanNotebook } from '../../src/core/notebook/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

function note(title: string, body = `# ${title}\n`): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: 2026-12-30T12:00:00+00:00\nupdated: 2026-12-30T12:00:00+00:00\n---\n${body}`;
}

class UnsafeEntryStorage extends MemoryStorageAdapter {
  override async listDir(rel: RelPath | null) {
    const entries = await super.listDir(rel);
    if ((rel === null || String(rel) === 'Nested') && !entries.some((e) => e.name === 'Link.md')) {
      entries.push({ name: 'Link.md', kind: 'symlink' });
      entries.push({ name: 'Odd.bin', kind: 'other' });
      entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    }
    return entries;
  }
}

describe('deterministic indexed notebook discovery', () => {
  it('indexes large flat and nested trees once with deterministic hierarchy and exclusions', async () => {
    const storage = new UnsafeEntryStorage();
    for (let index = 0; index < 120; index += 1) {
      const name = `Page-${String(index).padStart(3, '0')}`;
      storage.seedFile(asRelPath(`${name}.md`), note(name));
      if (index % 3 === 0) {
        storage.seedDir(asRelPath(name));
        storage.seedFile(asRelPath(`${name}/Child B.md`), note('Child B'));
        storage.seedFile(asRelPath(`${name}/Child A.md`), note('Child A'));
      }
    }
    storage.seedDir(asRelPath('Pending'));
    storage.seedFile(asRelPath('Pending/Inner.md'), note('Inner'));
    storage.seedFile(asRelPath('Ignored/Skip.md'), note('Skip'));
    storage.seedFileRaw('.Hidden.md', note('Hidden'));
    storage.seedFile(asRelPath('Malformed.md'), '# plain markdown');
    storage.seedFile(asRelPath('asset.png'), 'png');
    const ignored = [asRelPath('Ignored')];
    const first = await scanNotebook(storage, ignored);
    const second = await scanNotebook(storage, ignored);
    expect(first).toEqual(second);
    expect(first).toHaveLength(121);
    expect(first.map((page) => page.name)).toEqual(
      [...first.map((page) => page.name)].sort((a, b) => {
        const left = a.toLowerCase();
        const right = b.toLowerCase();
        return left !== right ? (left < right ? -1 : 1) : a < b ? -1 : a > b ? 1 : 0;
      })
    );
    const bundle = findPage(first, asRelPath('Page-000'));
    expect(bundle).toMatchObject({ hasContentFile: true });
    expect(bundle?.subpages.map((page) => page.name)).toEqual(['Child A', 'Child B']);
    expect(findPage(first, asRelPath('Pending'))).toMatchObject({ hasContentFile: false });
    expect(findPage(first, asRelPath('Ignored'))).toBeNull();
    expect(findPage(first, asRelPath('Hidden'))).toBeNull();
    expect(findPage(first, asRelPath('Malformed'))).toBeNull();
    expect(findPage(first, asRelPath('Link'))).toBeNull();
    expect(findPage(first, asRelPath('Odd.bin'))).toBeNull();
    expect(findPage(first, asRelPath('asset.png'))).toBeNull();
  });
});
