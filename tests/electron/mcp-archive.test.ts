import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import {
  encodeZipEntry,
  extractZipEntry,
  readZipArchive,
  writeZipArchive
} from '../../src/electron/main/adapters/zip-codec.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';
import { AuthorizedRoots } from '../../src/mcp/roots.js';
import { McpRuntime } from '../../src/mcp/runtime.js';

const NOW = '2026-12-29T00:00:00+00:00';
const temps: string[] = [];
function tempDir(label = 'mcp-archive'): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `cartapacio-${label}-`)));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body = `# ${title}\n`): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

function makeRuntime(base: string): McpRuntime {
  const paths = new NodePlatformPaths({
    platform: 'linux',
    env: {
      XDG_CONFIG_HOME: join(base, 'xdg-config'),
      XDG_STATE_HOME: join(base, 'xdg-state'),
      XDG_DATA_HOME: join(base, 'xdg-data'),
      XDG_CACHE_HOME: join(base, 'xdg-cache')
    },
    home: base
  });
  return new McpRuntime({
    service: new NotebookService({
      registry: new WorkspaceRegistry(),
      paths,
      jobRunner: new InlineJobRunner(),
      persistGuiState: false
    })
  });
}

function writeArchive(path: string, files: Record<string, string>): void {
  writeFileSync(
    path,
    writeZipArchive(
      Object.entries(files).map(([name, content]) =>
        encodeZipEntry(name, new TextEncoder().encode(content))
      )
    )
  );
}

function lockPathFor(path: string): string {
  return join(dirname(path), `.${basename(path)}.cartapacio-lock`);
}

function zipEntry(path: string, name: string): string | null {
  const entry = readZipArchive(readFileSync(path)).find((item) => item.name === name);
  return entry ? extractZipEntry(entry).toString() : null;
}

function archiveNames(path: string): string[] {
  return readZipArchive(readFileSync(path)).map((entry) => entry.name);
}

describe('MCP authorized archive roots', () => {
  it('accepts folders and valid .zip notebooks with strict validation', () => {
    const base = tempDir();
    const folder = join(base, 'Folder');
    mkdirSync(folder);
    const archivePath = join(base, 'Travel.zip');
    writeArchive(archivePath, { 'Travel.md': note('Travel') });
    const roots = new AuthorizedRoots(base);
    const folderRoot = roots.add(folder);
    const archiveRoot = roots.add('Travel.zip');
    expect(folderRoot).toMatchObject({ root: folder, name: 'Folder', kind: 'folder' });
    expect(archiveRoot).toMatchObject({ root: archivePath, name: 'Travel', kind: 'archive' });
    expect(archiveRoot.workspaceId).not.toBe(folderRoot.workspaceId);
    expect(roots.resolveRelative(archiveRoot.workspaceId, 'Travel.md').absolute).toBeNull();
    expect(roots.resolveRelative(folderRoot.workspaceId, 'Page.md').relativePath).toBe('Page.md');
    for (const bad of ['../escape.md', '/etc/passwd', '.hidden', 'Travel/.cartapacio']) {
      expect(() => roots.resolveRelative(archiveRoot.workspaceId, bad), bad).toThrow();
    }
    expect(() => roots.add(archivePath)).toThrow(/already authorized/iu);
  });

  it('rejects malformed, encrypted, hidden, symlinked, and non-file .zip roots', () => {
    const base = tempDir();
    const validPath = join(base, 'Valid.zip');
    writeArchive(validPath, { 'Home.md': note('Home') });
    const malformed = join(base, 'Broken.zip');
    writeFileSync(malformed, 'not a zip');
    const encrypted = join(base, 'Encrypted.zip');
    const bytes = writeZipArchive([encodeZipEntry('Home.md', Buffer.from('# Home\n'))]);
    const centralOffset = bytes.readUInt32LE(bytes.length - 6);
    bytes.writeUInt16LE(0x0001, centralOffset + 8);
    writeFileSync(encrypted, bytes);
    const hidden = join(base, '.Hidden.zip');
    writeFileSync(hidden, readFileSync(validPath));
    const badPaths = [malformed, encrypted, hidden];
    if (process.platform !== 'win32') {
      const link = join(base, 'Link.zip');
      symlinkSync(validPath, link);
      badPaths.push(link);
    }
    const fakeDirectory = join(base, 'Folder.zip');
    mkdirSync(fakeDirectory);
    badPaths.push(fakeDirectory);
    const roots = new AuthorizedRoots(base);
    for (const bad of badPaths) {
      expect(() => roots.add(bad), bad).toThrow(/invalid|hidden|symlink|archive/iu);
    }
    expect(roots.all()).toEqual([]);
  });
});

describe('MCP ZIP notebook runtime', () => {
  it('reads archive notebooks without modifying archive entries or app state', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Readonly.zip');
    writeArchive(archivePath, {
      'Readonly.md': note('Readonly', '# Readonly\n\nSearchable archive body [Other](Other.md).\n'),
      'Other.md': note('Other', '# Other\n\n- [ ] Archive task\n'),
      'Readonly/diagram.svg': '<svg/>',
      'Unknown.bin': 'unmanaged'
    });
    const before = readFileSync(archivePath);
    const runtime = makeRuntime(base);
    await runtime.start([archivePath]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;
    expect(runtime.listNotebooks()).toEqual({
      notebooks: [
        {
          workspaceId,
          root: archivePath,
          name: 'Readonly',
          pageCount: 2
        }
      ]
    });
    expect(runtime.listPages(workspaceId).pages.map((page) => page.path)).toEqual([
      'Other',
      'Readonly'
    ]);
    const read = await runtime.readPage(workspaceId, 'Readonly');
    expect(read.body).toContain('Searchable archive body');
    expect((await runtime.searchPages(workspaceId, 'searchable')).results[0]?.title).toBe(
      'Readonly'
    );
    expect((await runtime.listPendingTasks(workspaceId)).tasks).toHaveLength(1);
    expect(
      (await runtime.listResources(workspaceId, 'Readonly')).resources.map((r) => r.name)
    ).toEqual(['diagram.svg']);
    expect(readFileSync(archivePath).equals(before)).toBe(true);
    expect(existsSync(join(base, 'xdg-state', 'cartapacio', 'state.conf'))).toBe(false);
    expect(existsSync(lockPathFor(archivePath))).toBe(true);
    runtime.close();
    expect(existsSync(lockPathFor(archivePath))).toBe(false);
    expect(readFileSync(archivePath).equals(before)).toBe(true);
  });

  it('renames a page to its escaped slug when update_page changes the title', async () => {
    const base = tempDir();
    const root = join(base, 'Rename Title');
    mkdirSync(root);
    const runtime = makeRuntime(base);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;
    const created = await runtime.createPage(workspaceId, { title: 'Old Page', body: 'Body text' });
    expect(created.path).toBe('old-page');
    const read = await runtime.readPage(workspaceId, String(created.path));
    const updated = await runtime.updatePage(workspaceId, {
      path: String(created.path),
      expectedHash: String(read.contentHash),
      title: 'Nueva Idea!'
    });
    expect(updated.path).toBe('nueva-idea');
    expect(updated.title).toBe('Nueva idea');
    expect(existsSync(join(root, 'nueva-idea.md'))).toBe(true);
    expect(existsSync(join(root, 'old-page.md'))).toBe(false);
    const text = readFileSync(join(root, 'nueva-idea.md'), 'utf8');
    expect(text).not.toMatch(/^title:/mu);
    expect(text).toContain('Body text');
    runtime.close();
  });

  it('writes pages and resources atomically inside archives and keeps unknown entries', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Editable.zip');
    writeArchive(archivePath, {
      'Editable.md': note('Editable', '# Editable\n\nOriginal.\n'),
      'Unknown.bin': 'preserve-me'
    });
    const runtime = makeRuntime(base);
    await runtime.start([archivePath]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;
    const read = await runtime.readPage(workspaceId, 'Editable');
    const updated = await runtime.updatePage(workspaceId, {
      path: 'Editable',
      expectedHash: String(read.contentHash),
      body: '# Editable\n\nUpdated through MCP.\n'
    });
    expect(updated.body).toContain('Updated through MCP.');
    const created = await runtime.createPage(workspaceId, {
      title: 'Child Page',
      parentPath: 'Editable',
      body: 'Child body.'
    });
    expect(created.path).toBe('Editable/child-page');
    expect(String(created.body)).toContain('Child body.');
    const moved = await runtime.movePage(workspaceId, String(created.path), null);
    expect(moved.path).toBe('child-page');
    const renamed = await runtime.renamePage(workspaceId, 'child-page', 'Renamed Child');
    expect(renamed.path).toBe('renamed-child');
    const added = await runtime.addResource(workspaceId, {
      path: 'Editable',
      name: 'note.txt',
      text: 'resource-bytes'
    });
    expect(added.resources.map((resource) => resource.name)).toContain('note.txt');
    await expect(
      runtime.updatePage(workspaceId, {
        path: 'Editable',
        expectedHash: String(read.contentHash),
        body: '# Stale\n'
      })
    ).rejects.toMatchObject({ code: 'conflict' });
    runtime.close();
    expect(zipEntry(archivePath, 'Editable.md')).toContain('Updated through MCP.');
    expect(zipEntry(archivePath, 'renamed-child.md')).toContain('# Child page');
    expect(zipEntry(archivePath, 'renamed-child.md')).not.toContain('title:');
    expect(zipEntry(archivePath, 'Editable/note.txt')).toBe('resource-bytes');
    expect(zipEntry(archivePath, 'Unknown.bin')).toBe('preserve-me');
    expect(archiveNames(archivePath)).not.toContain('child-page.md');
  });

  it('stores archive Trash and config inside the ZIP and enforces plugin gating', async () => {
    const base = tempDir();
    const archivePath = join(base, 'TrashConfig.zip');
    const config = '# Keep this comment\n[plugins]\ntrash = true\n[trash]\nretention = "7d"\n';
    writeArchive(archivePath, {
      'TrashConfig.md': note('TrashConfig', '# TrashConfig\n'),
      'Page.md': note('Page', '# Page\n\nExact bytes.\n'),
      'Other.md': note('Other', '# Other\n'),
      'cartapacio.toml': config
    });
    const disabledPath = join(base, 'Disabled.zip');
    writeArchive(disabledPath, {
      'Disabled.md': note('Disabled', '# Disabled\n'),
      'cartapacio.toml': '[plugins]\ntrash = false\n'
    });
    const runtime = makeRuntime(base);
    await runtime.start([archivePath, disabledPath]);
    const notebooks = runtime.listNotebooks().notebooks;
    const activeId = notebooks.find((entry) => entry.name === 'TrashConfig')!.workspaceId;
    const disabledId = notebooks.find((entry) => entry.name === 'Disabled')!.workspaceId;

    const updatedConfig = await runtime.updateNotebookConfig(activeId, {
      kind: 'set-trash-retention',
      retention: '1d'
    });
    expect(updatedConfig.config.trashRetention).toBe('1d');
    const configText = zipEntry(archivePath, 'cartapacio.toml') ?? '';
    expect(configText).toContain('# Keep this comment');
    expect(configText).toContain('retention = "1d"');

    const deleted = await runtime.deletePage(activeId, 'Page');
    const trash = await runtime.listTrash(activeId);
    expect(trash.entries).toEqual([
      expect.objectContaining({
        id: deleted.trashId,
        kind: 'page',
        notebookRoot: archivePath,
        pageBase: 'Page'
      })
    ]);
    expect(
      archiveNames(archivePath).some((name) =>
        name.startsWith(`.cartapacio/trash/entries/${deleted.trashId}/`)
      )
    ).toBe(true);
    await runtime.restoreTrashEntry(activeId, deleted.trashId);
    expect(zipEntry(archivePath, 'Page.md')).toContain('Exact bytes.');
    const deletedAgain = await runtime.deletePage(activeId, 'Page');
    await expect(
      runtime.deleteTrashEntry(activeId, deletedAgain.trashId, false)
    ).rejects.toMatchObject({ code: 'confirmation-required' });
    expect(await runtime.deleteTrashEntry(activeId, deletedAgain.trashId, true)).toEqual({
      ok: true
    });
    const deletedThird = await runtime.deletePage(activeId, 'Other');
    expect(deletedThird.trashId).toEqual(expect.any(String));
    expect(await runtime.emptyTrash(activeId, true)).toEqual({ ok: true });
    expect(archiveNames(archivePath).some((name) => name.includes('/payload/'))).toBe(false);

    const disabledBefore = readFileSync(disabledPath);
    await expect(runtime.listTrash(disabledId)).rejects.toMatchObject({ code: 'plugin-inactive' });
    await expect(runtime.deletePage(disabledId, 'Disabled')).rejects.toMatchObject({
      code: 'plugin-inactive'
    });
    expect(readFileSync(disabledPath).equals(disabledBefore)).toBe(true);
    runtime.close();
  });

  it('rejects concurrent writers and releases or rolls back archive locks', async () => {
    const base = tempDir();
    const firstPath = join(base, 'First.zip');
    const secondPath = join(base, 'Second.zip');
    writeArchive(firstPath, { 'First.md': note('First') });
    writeArchive(secondPath, { 'Second.md': note('Second') });
    const first = makeRuntime(base);
    await first.start([secondPath]);
    const second = makeRuntime(base);
    await expect(second.start([firstPath, secondPath])).rejects.toMatchObject({
      code: 'invalid-root'
    });
    expect(existsSync(lockPathFor(firstPath))).toBe(false);
    expect(existsSync(lockPathFor(secondPath))).toBe(true);
    const retry = makeRuntime(base);
    await expect(retry.start([secondPath])).rejects.toMatchObject({ code: 'invalid-root' });
    first.close();
    expect(existsSync(lockPathFor(secondPath))).toBe(false);
    const third = makeRuntime(base);
    await third.start([secondPath]);
    expect(third.listNotebooks().notebooks[0]?.name).toBe('Second');
    third.close();
    expect(readdirSync(base).filter((name) => name.includes('.tmp-'))).toEqual([]);
  });

  it('surfaces a strict conflict when an external tool replaces the archive', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Conflict.zip');
    writeArchive(archivePath, { 'Conflict.md': note('Conflict', '# Conflict\n\nOriginal.\n') });
    const runtime = makeRuntime(base);
    await runtime.start([archivePath]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;
    const read = await runtime.readPage(workspaceId, 'Conflict');
    writeArchive(archivePath, {
      'Conflict.md': note('Conflict', '# Conflict\n\nExternal replacement.\n')
    });
    const externalBytes = readFileSync(archivePath);
    await expect(
      runtime.updatePage(workspaceId, {
        path: 'Conflict',
        expectedHash: String(read.contentHash),
        body: '# Conflict\n\nLocal overwrite.\n'
      })
    ).rejects.toMatchObject({ code: 'conflict' });
    expect(readFileSync(archivePath).equals(externalBytes)).toBe(true);
    expect(zipEntry(archivePath, 'Conflict.md')).toContain('External replacement.');
    runtime.close();
  });
});
