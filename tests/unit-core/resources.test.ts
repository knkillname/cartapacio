import { describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import { NOTE_MIME } from '../../src/core/document/index.js';
import {
  addPageResources,
  ensurePageMaterialized,
  listPageResources,
  removeResourceFile,
  renameResourceFile,
  snapshotResourceFile,
  validateResourceName
} from '../../src/core/notebook/resources.js';
import { scanNotebook } from '../../src/core/notebook/scan.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-26T00:00:00+00:00';

function noteText(title: string, body = `# ${title}\n`): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

function seeded(): MemoryStorageAdapter {
  const storage = new MemoryStorageAdapter();
  storage.seedFile(asRelPath('X.md'), noteText('X'));
  storage.seedFile(asRelPath('X/foo.jpg'), 'jpeg-bytes');
  storage.seedFile(asRelPath('X/diagrams/flow.svg'), '<svg/>');
  storage.seedFile(asRelPath('X/notes.md'), '# not a note\n');
  storage.seedFile(asRelPath('X/Plan.md'), noteText('Plan'));
  storage.seedFile(asRelPath('X/Plan/budget.csv'), '1,2');
  storage.seedFile(asRelPath('X/Plan.md.bak'), 'asset');
  storage.seedFile(asRelPath('X.jpg'), 'loose');
  storage.seedFile(asRelPath('pictures/pic.png'), 'loose-folder');
  storage.seedFileRaw('X/.hidden.png', 'hidden');
  return storage;
}

describe('page resource ownership and listing', () => {
  it('lists nested and non-note assets while excluding subpages, bundles, hidden, and loose files', async () => {
    const storage = seeded();
    const pages = await scanNotebook(storage);
    const resources = await listPageResources(storage, asRelPath('X'), {
      ignoredFolders: [],
      pages
    });
    expect(resources.map((resource) => String(resource.relativePath))).toEqual([
      'Plan.md.bak',
      'diagrams/flow.svg',
      'foo.jpg',
      'notes.md'
    ]);
    const foo = resources.find((resource) => resource.name === 'foo.jpg')!;
    expect(foo.kind).toBe('image');
    expect(foo.filePath).toBe('X/foo.jpg');
    expect(resources.find((resource) => resource.name === 'notes.md')?.kind).toBe('file');
    expect(resources.map((resource) => String(resource.relativePath))).not.toContain('foo.jpg.');
  });

  it('excludes valid subpage content files and subpage bundles using the scanned page tree', async () => {
    const storage = seeded();
    const resources = await listPageResources(storage, asRelPath('X'), {
      ignoredFolders: []
    });
    expect(resources.map((resource) => String(resource.relativePath))).toEqual([
      'Plan.md.bak',
      'diagrams/flow.svg',
      'foo.jpg',
      'notes.md'
    ]);
    expect(resources.some((resource) => resource.relativePath === 'Plan.md')).toBe(false);
    expect(resources.some((resource) => resource.relativePath === 'Plan/budget.csv')).toBe(false);
    const plan = await listPageResources(storage, asRelPath('X/Plan'));
    expect(plan.map((resource) => String(resource.relativePath))).toEqual(['budget.csv']);
  });

  it('ignores ignored folders inside a bundle and returns empty for missing bundles', async () => {
    const storage = seeded();
    const pages = await scanNotebook(storage);
    const resources = await listPageResources(storage, asRelPath('X'), {
      pages,
      ignoredFolders: [asRelPath('X/diagrams')]
    });
    expect(resources.map((resource) => String(resource.relativePath))).toEqual([
      'Plan.md.bak',
      'foo.jpg',
      'notes.md'
    ]);
    expect(await listPageResources(storage, asRelPath('Missing'), { pages: [] })).toEqual([]);
  });
});

describe('resource add, materialize, rename, and snapshot', () => {
  it('materializes pending pages and adds files with collision-safe names', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedDir(asRelPath('Pending'));
    storage.seedFile(asRelPath('Pending/asset.txt'), 'existing');
    expect(await ensurePageMaterialized(storage, asRelPath('Pending'), 'Pending Ideas', NOW)).toBe(
      true
    );
    expect(await ensurePageMaterialized(storage, asRelPath('Pending'), 'Pending Ideas', NOW)).toBe(
      false
    );
    const noteText = await storage.readText(asRelPath('Pending.md'));
    expect(noteText).toContain(`mime: ${NOTE_MIME}`);
    expect(noteText).toContain('title: Pending Ideas');
    expect(noteText).toContain('# Pending Ideas');

    const added = await addPageResources(
      storage,
      asRelPath('Pending'),
      [
        { name: 'photo.png', bytes: new TextEncoder().encode('one') },
        { name: 'photo.png', bytes: new TextEncoder().encode('two') }
      ],
      { now: NOW, pages: [], ignoredFolders: [] }
    );
    expect(added.map((resource) => String(resource.relativePath))).toEqual([
      'asset.txt',
      'photo-2.png',
      'photo.png'
    ]);
    const second = added.find((resource) => resource.relativePath === 'photo-2.png')!;
    expect(await storage.readText(second.filePath)).toBe('two');
    expect(await storage.readText(asRelPath('Pending/photo.png'))).toBe('one');

    await expect(
      addPageResources(
        storage,
        asRelPath('Pending'),
        [{ name: '.hidden', bytes: new Uint8Array([1]) }],
        { now: NOW, pages: [] }
      )
    ).rejects.toThrow(/Invalid resource name/u);
    expect(() => validateResourceName('..')).toThrow(/Invalid resource name/u);
  });

  it('renames without overwriting, validates names, snapshots exact bytes, and removes files', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('X/photo.png'), 'one');
    storage.seedFile(asRelPath('X/other.png'), 'two');
    const renamed = await renameResourceFile(storage, asRelPath('X/photo.png'), 'renamed.png');
    expect(renamed).toEqual({ oldPath: 'X/photo.png', newPath: 'X/renamed.png' });
    expect(await storage.readText(asRelPath('X/renamed.png'))).toBe('one');
    await expect(
      renameResourceFile(storage, asRelPath('X/renamed.png'), 'other.png')
    ).rejects.toThrow(/already exists/u);
    expect(await storage.readText(asRelPath('X/renamed.png'))).toBe('one');
    for (const bad of ['', '.hidden', 'a/b', '../escape', ' trailing']) {
      expect(() => validateResourceName(bad)).toThrow(/Invalid resource name/u);
    }
    const same = await renameResourceFile(storage, asRelPath('X/renamed.png'), 'renamed.png');
    expect(same.oldPath).toBe('X/renamed.png');
    const bytes = await snapshotResourceFile(storage, asRelPath('X/renamed.png'));
    expect(new TextDecoder().decode(bytes)).toBe('one');
    await removeResourceFile(storage, asRelPath('X/renamed.png'));
    expect(await storage.stat(asRelPath('X/renamed.png'))).toBeNull();
    await expect(snapshotResourceFile(storage, asRelPath('X/renamed.png'))).rejects.toThrow(
      /not found/u
    );
  });
});
