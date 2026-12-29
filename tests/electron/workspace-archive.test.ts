import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { executeJob } from '../../src/electron/main/jobs/job-core.js';
import {
  NotebookService,
  type NotebookServiceOptions
} from '../../src/electron/main/notebook/service.js';
import {
  encodeZipEntry,
  extractZipEntry,
  readZipArchive,
  writeZipArchive
} from '../../src/electron/main/adapters/zip-codec.js';
import { ZipStorageAdapter } from '../../src/electron/main/adapters/zip-storage.js';

const NOW = '2026-12-29T00:00:00+00:00';
const temps: string[] = [];
function tempDir(label = 'zip-workspace'): string {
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
function makeService(base: string, options: Partial<NotebookServiceOptions> = {}): NotebookService {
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
  return new NotebookService({
    registry: new WorkspaceRegistry(),
    paths,
    jobRunner: new InlineJobRunner(),
    ...options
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
async function waitFor(predicate: () => boolean, timeoutMs = 1500): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error('waitFor timeout');
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}

describe('ZIP notebook workspaces', () => {
  it('creates a new ZIP notebook without overwriting existing paths, opens it, edits, and reopens', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Travel.zip');
    const service = makeService(base);
    await service.init();
    const created = await service.openNotebookPath(archivePath, 'new');
    expect(existsSync(archivePath)).toBe(true);
    expect(created.snapshot.rootName).toBe('Travel');
    const archiveEntries = readZipArchive(readFileSync(archivePath));
    expect(archiveEntries.map((entry) => entry.name).sort()).toEqual([
      'cartapacio.toml',
      'travel.md'
    ]);
    const configEntry = archiveEntries.find((entry) => entry.name === 'cartapacio.toml')!;
    const configText = extractZipEntry(configEntry).toString();
    expect(configText).toContain('[journal]');
    expect(configText).toContain('folder = "Journal"');
    expect(configText).toContain('ignored_folders = []');
    expect(await service.listRecent()).toEqual([{ root: archivePath, name: 'Travel' }]);
    expect(created.opened).toMatchObject({ contentPath: 'travel.md', draft: true });
    expect(created.notices).toEqual([]);
    expect(configText).not.toMatch(/^\[(?:capabilities|plugins|productivity|trash)\]/mu);
    const ws = service.requireWorkspace(created.snapshot.workspaceId);
    const page = await service.readPage(ws, 'travel.md');
    expect(page.kind).toBe('content');
    if (page.kind !== 'content') return;
    const saved = await service.savePage(ws, {
      contentPath: 'travel.md',
      title: 'Travel',
      body: '# Travel\n\nUpdated.\n',
      baseline: page.baseline
    });
    expect(saved.status).toBe('saved');
    service.close(ws);
    const reopenService = makeService(base);
    await reopenService.init();
    const reopened = await reopenService.openNotebookPath(archivePath, 'open');
    expect(reopened.snapshot.rootName).toBe('Travel');
    const reopenedWs = reopenService.requireWorkspace(reopened.snapshot.workspaceId);
    expect(await reopenedWs.storage.readText('travel.md' as never)).toContain('Updated.');
    const existingBytes = readFileSync(archivePath);
    await expect(reopenService.openNotebookPath(archivePath, 'new')).rejects.toMatchObject({
      code: 'already-exists'
    });
    expect(readFileSync(archivePath).equals(existingBytes)).toBe(true);
    expect(reopenService.currentWorkspace()?.root).toBe(archivePath);
    reopenService.close(reopenedWs);
  });

  it('opens an existing archive without creating configuration or rewriting it', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Existing.zip');
    writeArchive(archivePath, { 'Existing.md': note('Existing') });
    const before = readFileSync(archivePath);
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    expect(opened.opened).toMatchObject({ contentPath: 'Existing.md', draft: false });
    expect(readZipArchive(readFileSync(archivePath)).map((entry) => entry.name)).toEqual([
      'Existing.md'
    ]);
    expect(readFileSync(archivePath).equals(before)).toBe(true);
    expect(opened.snapshot.pageCount).toBe(1);
    service.close(service.requireWorkspace(opened.snapshot.workspaceId));
  });

  it('preserves existing archive configuration and prefers the configured initial page', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Configured.zip');
    writeArchive(archivePath, {
      'Configured.md': note('Configured', '# Configured namesake\n'),
      'Home.md': note('Home', '# Home configured\n'),
      'cartapacio.toml': 'initial_page = "Home.md"\nignored_folders = []\n'
    });
    const before = readFileSync(archivePath);
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    expect(opened.opened).toMatchObject({ contentPath: 'Home.md', draft: false });
    expect(
      extractZipEntry(
        readZipArchive(readFileSync(archivePath)).find((entry) => entry.name === 'cartapacio.toml')!
      ).toString()
    ).toBe('initial_page = "Home.md"\nignored_folders = []\n');
    expect(readFileSync(archivePath).equals(before)).toBe(true);
    service.close(service.requireWorkspace(opened.snapshot.workspaceId));
  });

  it('opens pending namesake folders as drafts and never overwrites malformed namesakes', async () => {
    const base = tempDir();
    const pendingPath = join(base, 'Pending.zip');
    writeArchive(pendingPath, {
      'Pending/Child.md': note('Child', '# Child\n'),
      'Other.md': note('Other', '# Other\n')
    });
    const service = makeService(base);
    await service.init();
    const pending = await service.openNotebookPath(pendingPath, 'open');
    expect(pending.opened).toMatchObject({ contentPath: 'Pending.md', draft: true });
    expect(readZipArchive(readFileSync(pendingPath)).map((entry) => entry.name)).not.toContain(
      'Pending.md'
    );
    service.close(service.requireWorkspace(pending.snapshot.workspaceId));

    const malformedPath = join(base, 'Broken.zip');
    writeArchive(malformedPath, {
      'Broken.md': '# Missing marker\n',
      'Other.md': note('Other', '# Other\n')
    });
    const malformedBefore = readFileSync(malformedPath);
    const broken = await service.openNotebookPath(malformedPath, 'open');
    expect(broken.opened).toBeNull();
    expect(broken.notices).toContain('create-failed');
    expect(readFileSync(malformedPath).equals(malformedBefore)).toBe(true);
    service.close(service.requireWorkspace(broken.snapshot.workspaceId));
  });

  it('restores the last archive and last page on startup and reports unavailable archives', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Restored.zip');
    writeArchive(archivePath, {
      'Restored.md': note('Restored', '# Restored\n'),
      'Other.md': note('Other', '# Other\n')
    });
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    expect((await service.readPage(ws, 'Other.md')).kind).toBe('content');
    service.close(ws);

    const restoredService = makeService(base);
    await restoredService.init();
    const restored = await restoredService.initialView();
    expect(restored?.snapshot?.rootName).toBe('Restored');
    expect(restored?.opened?.contentPath).toBe('Other.md');
    expect(await restoredService.listRecent()).toEqual([{ root: archivePath, name: 'Restored' }]);
    if (restored?.snapshot) {
      restoredService.close(restoredService.requireWorkspace(restored.snapshot.workspaceId));
    }

    const base2 = tempDir();
    const brokenPath = join(base2, 'Unavailable.zip');
    writeArchive(brokenPath, { 'Unavailable.md': note('Unavailable') });
    const first = makeService(base2);
    await first.init();
    const firstOpened = await first.openNotebookPath(brokenPath, 'open');
    first.close(first.requireWorkspace(firstOpened.snapshot.workspaceId));
    writeFileSync(brokenPath, 'not a zip anymore');
    const second = makeService(base2);
    await second.init();
    const unavailable = await second.initialView();
    expect(unavailable).toMatchObject({ snapshot: null, notices: ['last-notebook-unavailable'] });
    expect(readFileSync(brokenPath, 'utf8')).toBe('not a zip anymore');
  });

  it('excludes hidden and ignored archive entries and keeps reserved Trash out of jobs', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Hierarchy.zip');
    writeArchive(archivePath, {
      'cartapacio.toml': 'ignored_folders = ["Archive"]\n',
      'Hierarchy.md': note('Hierarchy', '# Hierarchy\n'),
      'Visible.md': note('Visible', '# Visible\n'),
      'Archive.md': note('Archive', '# Archive\n'),
      'Archive/Skip.md': note('Skip', '# Skip\n'),
      '.Hidden.md': note('Hidden', '# Hidden\n'),
      '.cartapacio/trash/entries/e1/payload/Trashed.md': note(
        'Trashed',
        '# Trashed\n\nSecretsearchword\n\n- [ ] Trash task\n'
      )
    });
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    const titles: string[] = [];
    const walk = (nodes: typeof opened.snapshot.pages): void => {
      for (const node of nodes) {
        titles.push(node.title);
        walk(node.subpages);
      }
    };
    walk(opened.snapshot.pages);
    expect(titles).toEqual(['Hierarchy', 'Visible']);
    expect(opened.snapshot.config.ignoredFolders).toEqual(['Archive']);
    const scan = await executeJob({
      requestId: 'scan-hidden',
      kind: 'scan',
      workspaceId: 'ws' as never,
      input: {
        root: archivePath,
        workspaceKind: 'archive',
        workspaceKey: 'hidden-key',
        ignoredFolders: ['Archive']
      }
    });
    expect((scan as { pageCount: number }).pageCount).toBe(2);
    const search = await executeJob({
      requestId: 'search-hidden',
      kind: 'search',
      workspaceId: 'ws' as never,
      input: {
        root: archivePath,
        workspaceKind: 'archive',
        query: 'Secretsearchword',
        generation: 1,
        ignoredFolders: ['Archive']
      }
    });
    expect(search).toEqual({ count: 0 });
    const tasks = await executeJob({
      requestId: 'tasks-hidden',
      kind: 'tasks',
      workspaceId: 'ws' as never,
      input: {
        root: archivePath,
        workspaceKind: 'archive',
        ignoredFolders: ['Archive']
      }
    });
    expect((tasks as { tasks: unknown[] }).tasks).toEqual([]);
    service.close(service.requireWorkspace(opened.snapshot.workspaceId));
  });

  it('rejects malformed, unsafe, or encrypted archives without changing the active notebook', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Good.zip');
    const folder = join(base, 'Folder');
    mkdirSync(folder);
    writeFileSync(join(folder, 'Home.md'), note('Home'));
    writeArchive(archivePath, {
      'Home.md': note('Home'),
      'cartapacio.toml': 'ignored_folders=[]\n'
    });
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    const bad = join(base, 'Bad.zip');
    writeFileSync(bad, 'not a zip');
    await expect(service.openNotebookPath(bad, 'open')).rejects.toMatchObject({
      code: 'invalid-path'
    });
    const traversal = join(base, 'Traversal.zip');
    const bytes = writeZipArchive([
      encodeZipEntry('Home.md', new TextEncoder().encode('# Home\n'))
    ]);
    bytes.write('../../escape.txt', 30);
    writeFileSync(traversal, bytes);
    await expect(service.openNotebookPath(traversal, 'open')).rejects.toThrow();
    const encrypted = join(base, 'Encrypted.zip');
    const encryptedBytes = writeZipArchive([
      encodeZipEntry('Home.md', new TextEncoder().encode('# Home\n'))
    ]);
    const centralOffset = encryptedBytes.readUInt32LE(encryptedBytes.length - 6);
    encryptedBytes.writeUInt16LE(0x0001, centralOffset + 8);
    writeFileSync(encrypted, encryptedBytes);
    await expect(service.openNotebookPath(encrypted, 'open')).rejects.toMatchObject({
      code: 'invalid-path'
    });
    expect(service.snapshot(service.requireWorkspace(opened.snapshot.workspaceId)).rootName).toBe(
      'Good'
    );
  });

  it('keeps strict root layout and does not auto-unwrap a wrapper directory', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Wrapped.zip');
    writeArchive(archivePath, {
      'Wrapped/Home.md': note('Home'),
      'Wrapped/cartapacio.toml': 'ignored_folders = ["Archive"]\n'
    });
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    const titles: string[] = [];
    const walk = (nodes: typeof opened.snapshot.pages): void => {
      for (const node of nodes) {
        titles.push(node.title);
        walk(node.subpages);
      }
    };
    walk(opened.snapshot.pages);
    expect(titles).toEqual(['Wrapped', 'Home']);
    expect(opened.snapshot.config.ignoredFolders).toEqual([]);
    service.close(service.requireWorkspace(opened.snapshot.workspaceId));
  });

  it('runs scan, search, and tasks jobs against archives and authorizes valid ZIP MCP roots', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Jobs.zip');
    writeArchive(archivePath, {
      'Home.md': note('Home', '# Home\n\nSearchable plan.\n\n- [ ] Task one\n')
    });
    const meta = await executeJob({
      requestId: 'scan-1',
      kind: 'scan',
      workspaceId: 'ws' as never,
      input: {
        root: archivePath,
        workspaceKind: 'archive',
        workspaceKey: 'key',
        ignoredFolders: []
      }
    });
    expect((meta as { pageCount: number }).pageCount).toBe(1);
    const search = await executeJob({
      requestId: 'search-1',
      kind: 'search',
      workspaceId: 'ws' as never,
      input: {
        root: archivePath,
        workspaceKind: 'archive',
        query: 'Searchable',
        generation: 1,
        ignoredFolders: []
      }
    });
    expect(search).toEqual({ count: 1 });
    const tasks = await executeJob({
      requestId: 'tasks-1',
      kind: 'tasks',
      workspaceId: 'ws' as never,
      input: { root: archivePath, workspaceKind: 'archive', ignoredFolders: [] }
    });
    expect((tasks as { tasks: unknown[] }).tasks).toHaveLength(1);
    await expect(
      executeJob(
        {
          requestId: 'search-cancel',
          kind: 'search',
          workspaceId: 'ws' as never,
          input: {
            root: archivePath,
            workspaceKind: 'archive',
            query: 'Searchable',
            generation: 1,
            ignoredFolders: []
          }
        },
        () => undefined,
        () => true
      )
    ).rejects.toThrow('cancelled');
    const { AuthorizedRoots } = await import('../../src/mcp/roots.js');
    expect(new AuthorizedRoots(base).add(archivePath)).toMatchObject({
      root: archivePath,
      name: 'Jobs',
      kind: 'archive'
    });
  });
});

describe('archive watcher, strict conflicts, Trash, and assets', () => {
  it('reloads clean external changes and returns strict conflict on dirty save without rebase', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Watch.zip');
    writeArchive(archivePath, { 'Watch.md': note('Watch', '# Watch\n\nOriginal.\n') });
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const page = await service.readPage(ws, 'Watch.md');
    if (page.kind !== 'content') throw new Error('expected content');
    writeArchive(archivePath, {
      'Watch.md': note('Watch', '# Watch\n\nExternal.\n'),
      'Extra.md': note('Extra', '# Extra\n')
    });
    await waitFor(() => service.snapshot(ws).pages.some((node) => node.title === 'Extra'));
    expect(ws.archiveExternallyChanged).toBe(true);
    const conflict = await service.savePage(ws, {
      contentPath: 'Watch.md',
      title: 'Watch',
      body: '# Watch\n\nLocal draft.\n',
      baseline: page.baseline
    });
    expect(conflict).toEqual({ status: 'conflict', conflict: 'modified-note' });
    const archive = ZipStorageAdapter.open(archivePath, { readOnly: true, lock: false });
    expect(await archive.readText('Watch.md' as never)).toContain('External.');
    archive.close();
    const forced = await service.savePage(ws, {
      contentPath: 'Watch.md',
      title: 'Watch',
      body: '# Watch\n\nLocal draft.\n',
      baseline: page.baseline,
      force: true
    });
    expect(forced.status).toBe('saved');
    service.close(ws);
  });

  it('suppresses watcher echoes for its own archive commit', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Echo.zip');
    writeArchive(archivePath, { 'Echo.md': note('Echo', '# Echo\n\nOriginal.\n') });
    const events: string[] = [];
    const service = makeService(base, {
      emit: (type) => {
        events.push(String(type));
      }
    });
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const page = await service.readPage(ws, 'Echo.md');
    if (page.kind !== 'content') throw new Error('expected content');
    const generationBefore = service.snapshot(ws).generation;
    await service.savePage(ws, {
      contentPath: 'Echo.md',
      title: 'Echo',
      body: '# Echo\n\nSaved locally.\n',
      baseline: page.baseline
    });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(events.filter((type) => type === 'notebook:changed')).toEqual([]);
    expect(service.snapshot(ws).generation).toBe(generationBefore);
    service.close(ws);
  });

  it('keeps the previous archive and page intact when a Trash delete commit fails', async () => {
    const base = tempDir();
    const archivePath = join(base, 'TrashFail.zip');
    writeArchive(archivePath, {
      'TrashFail.md': note('TrashFail', '# TrashFail\n'),
      'Page.md': note('Page', '# Page\n')
    });
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const before = readFileSync(archivePath);
    rmSync(join(base, '.TrashFail.zip.cartapacio-lock'));
    await expect(service.deletePage(ws, 'Page')).rejects.toThrow(/ECONFLICT/iu);
    expect(readFileSync(archivePath).equals(before)).toBe(true);
    expect(await ws.storage.stat('Page.md' as never)).toMatchObject({ kind: 'file' });
    expect(await service.listTrash(ws)).toEqual([]);
    service.close(ws);
  });

  it('preserves existing archive Trash entries while the plugin is disabled and restores visibility', async () => {
    const base = tempDir();
    const archivePath = join(base, 'PreserveTrash.zip');
    writeArchive(archivePath, {
      'PreserveTrash.md': note('PreserveTrash', '# PreserveTrash\n'),
      'First.md': note('First', '# First\n'),
      'Second.md': note('Second', '# Second\n')
    });
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const first = await service.deletePage(ws, 'First');
    expect(first.trashId).toEqual(expect.any(String));
    await service.updateConfig(ws, { kind: 'set-plugin-override', id: 'trash', enabled: false });
    const second = await service.deletePage(ws, 'Second');
    expect(second.trashId).toBeNull();
    expect(
      readZipArchive(readFileSync(archivePath)).some(
        (entry) => entry.name === `.cartapacio/trash/entries/${first.trashId}/meta.conf`
      )
    ).toBe(true);
    await service.updateConfig(ws, { kind: 'set-plugin-override', id: 'trash', enabled: true });
    expect(await service.listTrash(ws)).toEqual([
      expect.objectContaining({ id: first.trashId, pageBase: 'First' })
    ]);
    service.close(ws);
  });

  it('uses the Trash plugin inside archives and keeps folder-opener assets available', async () => {
    const base = tempDir();
    const archivePath = join(base, 'TrashAsset.zip');
    writeArchive(archivePath, {
      'Home.md': note('Home', '# Home\n'),
      'Home/diagram.png': 'png-bytes'
    });
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const asset = await service.readWorkspaceAsset(ws.record.id, 'Home/diagram.png' as never);
    expect(new TextDecoder().decode(asset ?? undefined)).toBe('png-bytes');
    const deleted = await service.deletePage(ws, 'Home');
    expect(deleted.trashId).toEqual(expect.any(String));
    expect(existsSync(join(archivePath, '..'))).toBe(true);
    expect(await service.listTrash(ws)).toEqual([
      expect.objectContaining({ id: deleted.trashId, kind: 'page', notebookRoot: archivePath })
    ]);
    await service.restoreDeleted(ws, deleted.deleted, deleted.trashId);
    expect(await ws.storage.stat('Home.md' as never)).toMatchObject({ kind: 'file' });
    service.close(ws);
  });

  it('writes no persistent archive Trash while disabled and keeps memory-only undo working', async () => {
    const base = tempDir();
    const archivePath = join(base, 'DisabledTrash.zip');
    writeArchive(archivePath, {
      'DisabledTrash.md': note('DisabledTrash', '# DisabledTrash\n'),
      'Page.md': note('Page', '# Page\n'),
      'cartapacio.toml': '[plugins]\ntrash = false\n'
    });
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    await expect(service.listTrash(ws)).rejects.toMatchObject({ code: 'unsupported' });
    const deleted = await service.deletePage(ws, 'Page');
    expect(deleted.trashId).toBeNull();
    expect(
      readZipArchive(readFileSync(archivePath)).some((entry) =>
        entry.name.startsWith('.cartapacio/trash/')
      )
    ).toBe(false);
    await service.restoreDeleted(ws, deleted.deleted, deleted.trashId);
    expect(
      readZipArchive(readFileSync(archivePath)).some((entry) => entry.name === 'Page.md')
    ).toBe(true);
    service.close(ws);
  });

  it('deletes and empties archive Trash entries atomically and entries travel with the archive', async () => {
    const base = tempDir();
    const archivePath = join(base, 'TrashOps.zip');
    writeArchive(archivePath, {
      'TrashOps.md': note('TrashOps', '# TrashOps\n'),
      'One.md': note('One', '# One\n'),
      'Two.md': note('Two', '# Two\n'),
      'cartapacio.toml': 'ignored_folders = []\n'
    });
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const first = await service.deletePage(ws, 'One');
    expect(first.trashId).toEqual(expect.any(String));
    service.close(ws);

    mkdirSync(join(base, 'copy'));
    const copyPath = join(base, 'copy', 'TrashOps.zip');
    writeFileSync(copyPath, readFileSync(archivePath));
    const copyService = makeService(base);
    await copyService.init();
    const copied = await copyService.openNotebookPath(copyPath, 'open');
    const copiedWs = copyService.requireWorkspace(copied.snapshot.workspaceId);
    expect(await copyService.listTrash(copiedWs)).toEqual([
      expect.objectContaining({ id: first.trashId, pageBase: 'One' })
    ]);
    await copyService.deleteTrash(copiedWs, first.trashId!);
    expect(await copyService.listTrash(copiedWs)).toEqual([]);
    const second = await copyService.deletePage(copiedWs, 'Two');
    expect(second.trashId).toEqual(expect.any(String));
    await copyService.emptyTrash(copiedWs);
    expect(await copyService.listTrash(copiedWs)).toEqual([]);
    const remaining = readZipArchive(readFileSync(copyPath)).map((entry) => entry.name);
    expect(remaining).toEqual(expect.arrayContaining(['TrashOps.md', 'cartapacio.toml']));
    expect(remaining).not.toContain('One.md');
    expect(remaining).not.toContain('Two.md');
    expect(remaining.some((name) => name.startsWith('.cartapacio/trash/entries/'))).toBe(false);
    copyService.close(copiedWs);
  });

  it('shows a non-fatal error and keeps the snapshot when the archive becomes corrupt externally', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Corrupt.zip');
    writeArchive(archivePath, { 'Corrupt.md': note('Corrupt', '# Corrupt\n\nSafe.\n') });
    const toasts: string[] = [];
    const service = makeService(base, {
      emit: (type, data) => {
        if (type === 'toast:error') toasts.push((data as { message?: string }).message ?? '');
      }
    });
    await service.init();
    const opened = await service.openNotebookPath(archivePath, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    writeFileSync(archivePath, 'not a zip archive');
    await waitFor(() => toasts.length > 0);
    expect(toasts[0]).toMatch(/unreadable/iu);
    expect(service.snapshot(ws).pageCount).toBe(1);
    expect((await service.readPage(ws, 'Corrupt.md')).kind).toBe('content');
    writeArchive(archivePath, {
      'Corrupt.md': note('Corrupt', '# Corrupt\n\nSafe.\n'),
      'New.md': note('New', '# New\n')
    });
    await waitFor(() => service.snapshot(ws).pages.some((node) => node.title === 'New'));
    service.close(ws);
  });

  it('recovers stale locks and rejects a live second writer', async () => {
    const base = tempDir();
    const archivePath = join(base, 'Locked.zip');
    writeArchive(archivePath, { 'Home.md': note('Home') });
    const lockPath = join(base, '.Locked.zip.cartapacio-lock');
    writeFileSync(lockPath, JSON.stringify({ token: 'stale', pid: 999999, startedAt: 0 }));
    const first = makeService(base);
    await first.init();
    const opened = await first.openNotebookPath(archivePath, 'open');
    const second = makeService(base);
    await second.init();
    await expect(second.openNotebookPath(archivePath, 'open')).rejects.toMatchObject({
      code: 'invalid-path'
    });
    first.close(first.requireWorkspace(opened.snapshot.workspaceId));
    expect(existsSync(lockPath)).toBe(false);
    const reopened = await second.openNotebookPath(archivePath, 'open');
    second.close(second.requireWorkspace(reopened.snapshot.workspaceId));
  });
});
