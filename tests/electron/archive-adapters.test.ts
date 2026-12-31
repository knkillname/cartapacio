import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { asWorkspaceId, asRelPath } from '../../src/core/model/index.js';
import { encodeZipEntry, writeZipArchive } from '../../src/electron/main/adapters/zip-codec.js';
import { ZipStorageAdapter } from '../../src/electron/main/adapters/zip-storage.js';
import { resolveAssetProtocolRequestAsync } from '../../src/electron/main/adapters/asset-protocol.js';
import { ElectronOpener, setTempTimestamp } from '../../src/electron/main/adapters/opener.js';
import { ElectronDialogProvider } from '../../src/electron/main/adapters/dialogs.js';
import {
  MacOpenFileQueue,
  OpenPathQueue,
  parseOpenPathArg,
  validateOpenPath
} from '../../src/electron/main/lifecycle.js';

const temps: string[] = [];
function tempDir(label = 'archive-adapters'): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `cartapacio-${label}-`)));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function archiveFixture(): string {
  const dir = tempDir();
  const file = join(dir, 'Assets.zip');
  writeFileSync(
    file,
    writeZipArchive([
      encodeZipEntry('Home/diagram.png', Buffer.from('png-bytes')),
      encodeZipEntry('Home/notes.txt', Buffer.from('text')),
      encodeZipEntry('Home/run.sh', Buffer.from('#!/bin/sh\n')),
      encodeZipEntry('Home/tool.txt', Buffer.from('executable'), {
        externalAttrs: (0o100755 << 16) >>> 0
      })
    ])
  );
  return file;
}

describe('archive asset protocol and temporary opener', () => {
  it('serves archive images asynchronously and rejects traversal, hidden, non-image, and missing targets', async () => {
    const archivePath = archiveFixture();
    const storage = ZipStorageAdapter.open(archivePath, { readOnly: true, lock: false });
    const load = async (_workspaceId: string, rel: string) => {
      if (rel === 'Home/diagram.png') return new Uint8Array(Buffer.from('png-bytes'));
      return null;
    };
    const ok = await resolveAssetProtocolRequestAsync(
      'cartapacio-asset://ws/Home/diagram.png',
      load
    );
    expect(ok.status).toBe(200);
    expect(ok.headers['Content-Type']).toBe('image/png');
    expect(new TextDecoder().decode(ok.body)).toBe('png-bytes');
    for (const [url, status] of [
      ['cartapacio-asset://ws/../escape.png', 400],
      ['cartapacio-asset://ws/%2e%2e/escape.png', 400],
      ['cartapacio-asset://ws/.cartapacio/trash/x.png', 400],
      ['cartapacio-asset://ws/Home/notes.txt', 403],
      ['cartapacio-asset://ws/Home/missing.png', 404]
    ] as const) {
      expect((await resolveAssetProtocolRequestAsync(url, load)).status, url).toBe(status);
    }
    storage.close();
  });

  it('extracts archive resources with private permissions, cleans on close, and sweeps 24-hour leftovers', async () => {
    const archivePath = archiveFixture();
    const tempRoot = join(tempDir(), 'open-temp');
    const storage = ZipStorageAdapter.open(archivePath, { readOnly: true, lock: false });
    const workspace = asWorkspaceId('ws-archive');
    const openedPaths: string[] = [];
    const now = Date.parse('2026-12-29T12:00:00Z');
    const opener = new ElectronOpener({
      workspaceFor: (id) =>
        id === workspace ? { kind: 'archive', root: archivePath, storage } : null,
      openExternal: async () => undefined,
      openPath: async (path) => {
        openedPaths.push(path);
        return '';
      },
      tempRoot,
      now: () => now
    });
    await opener.openNotebookAsset(workspace, asRelPath('Home/diagram.png'));
    expect(openedPaths).toHaveLength(1);
    const extractedPath = openedPaths[0]!;
    expect(extractedPath.startsWith(tempRoot)).toBe(true);
    if (process.platform !== 'win32') {
      expect(statSync(extractedPath).mode & 0o777).toBe(0o600);
      expect(statSync(join(extractedPath, '..')).mode & 0o777).toBe(0o700);
    }
    expect(await storage.readBytes(asRelPath('Home/diagram.png'))).toEqual(
      new Uint8Array(Buffer.from('png-bytes'))
    );
    await opener.openNotebookAsset(workspace, asRelPath('Home/run.sh'));
    await opener.openNotebookAsset(workspace, asRelPath('Home/tool.txt'));
    expect(openedPaths).toHaveLength(3);
    for (const opened of openedPaths) {
      expect(opened.startsWith(tempRoot)).toBe(true);
      if (process.platform !== 'win32') {
        expect(statSync(opened).mode & 0o777).toBe(0o600);
        expect(statSync(join(opened, '..')).mode & 0o777).toBe(0o700);
      }
    }
    expect(readFileSync(openedPaths[1]!, 'utf8')).toBe('#!/bin/sh\n');
    expect(readFileSync(openedPaths[2]!, 'utf8')).toBe('executable');
    await expect(opener.openNotebookAsset(workspace, '../escape.png' as never)).rejects.toThrow(
      /invalid asset path/iu
    );
    await expect(
      opener.openNotebookAsset(workspace, '.cartapacio/trash/x.png' as never)
    ).rejects.toThrow(/invalid asset path/iu);
    opener.cleanupWorkspace(workspace);
    for (const opened of openedPaths) expect(() => statSync(opened)).toThrow();

    const failingRoot = join(tempDir(), 'open-temp-fail');
    const failing = new ElectronOpener({
      workspaceFor: (id) =>
        id === workspace ? { kind: 'archive', root: archivePath, storage } : null,
      openExternal: async () => undefined,
      openPath: async () => 'No handler installed',
      tempRoot: failingRoot,
      now: () => now
    });
    await expect(
      failing.openNotebookAsset(workspace, asRelPath('Home/diagram.png'))
    ).rejects.toThrow(/No handler/iu);
    expect(statSync(failingRoot).isDirectory()).toBe(true);
    expect(readdirSync(failingRoot)).toEqual([]);

    mkdirSync(tempRoot, { recursive: true });
    const stale = join(tempRoot, 'crash-leftover');
    mkdirSync(stale);
    writeFileSync(join(stale, 'file'), 'x');
    setTempTimestamp(stale, now - 25 * 60 * 60 * 1000);
    expect(opener.sweepStale(24 * 60 * 60 * 1000, now)).toBeGreaterThanOrEqual(1);
    expect(() => statSync(stale)).toThrow();
    storage.close();
  });

  it('rejects opening a resources directory in an archive without extracting or writing', async () => {
    const archivePath = archiveFixture();
    const archiveBefore = readFileSync(archivePath);
    const tempRoot = join(tempDir(), 'open-dir-temp');
    const storage = ZipStorageAdapter.open(archivePath, { readOnly: true, lock: false });
    const workspace = asWorkspaceId('ws-archive-dir');
    const openedPaths: string[] = [];
    const opener = new ElectronOpener({
      workspaceFor: (id) =>
        id === workspace ? { kind: 'archive', root: archivePath, storage } : null,
      openExternal: async () => undefined,
      openPath: async (path) => {
        openedPaths.push(path);
        return '';
      },
      tempRoot
    });
    await expect(
      opener.openNotebookResourcesDirectory(workspace, asRelPath('Home'))
    ).rejects.toThrow(/unavailable in ZIP notebooks/iu);
    expect(openedPaths).toEqual([]);
    expect(() => statSync(tempRoot)).toThrow();
    expect(readFileSync(archivePath).equals(archiveBefore)).toBe(true);
    storage.close();
  });

  it('accepts valid ZIP paths in lifecycle validation and rejects invalid archive arguments', async () => {
    const archivePath = archiveFixture();
    expect(validateOpenPath(archivePath)).toEqual({ kind: 'ok', path: archivePath });
    expect(parseOpenPathArg(['electron', archivePath], process.cwd())).toEqual({
      kind: 'ok',
      path: archivePath
    });
    const dir = mkdtempSync(join(tmpdir(), 'cartapacio-lifecycle-zip-'));
    temps.push(dir);
    const malformed = join(dir, 'Broken.zip');
    writeFileSync(malformed, 'not a zip');
    expect(validateOpenPath(malformed)).toEqual({ kind: 'invalid', reason: 'invalid archive' });
    const hidden = join(dir, '.Hidden.zip');
    writeFileSync(hidden, readFileSync(archivePath));
    expect(validateOpenPath(hidden)).toEqual({ kind: 'invalid', reason: 'hidden path' });
    const fakeDir = join(dir, 'Folder.zip');
    mkdirSync(fakeDir);
    expect(validateOpenPath(fakeDir)).toMatchObject({ kind: 'invalid' });
    if (process.platform !== 'win32') {
      const link = join(dir, 'Link.zip');
      symlinkSync(archivePath, link);
      expect(validateOpenPath(link)).toEqual({ kind: 'invalid', reason: 'symlink path' });
    }

    const macQueue = new MacOpenFileQueue();
    const accepted: string[] = [];
    const rejected: string[] = [];
    macQueue.setPathListener((path) => accepted.push(path));
    macQueue.setErrorListener((reason) => rejected.push(reason));
    expect(macQueue.handle(archivePath)).toEqual({ kind: 'queued', path: archivePath });
    macQueue.setReady(true);
    expect(accepted).toEqual([archivePath]);
    const secondInstance = new OpenPathQueue();
    const forwarded: string[] = [];
    secondInstance.submit(archivePath);
    secondInstance.setListener((path) => forwarded.push(path));
    secondInstance.setReady(true);
    expect(forwarded).toEqual([archivePath]);
  });

  it('exposes pickNotebook in the dialog port and registers no OS-wide ZIP association', async () => {
    const archivePath = archiveFixture();
    const desktop = readFileSync(
      join(process.cwd(), 'packaging', 'io.github.cartapacio.Cartapacio.desktop.in'),
      'utf8'
    );
    expect(desktop).toContain('MimeType=inode/directory;');
    expect(desktop).not.toContain('application/zip');
    const mainSource = readFileSync(
      join(process.cwd(), 'src', 'electron', 'main', 'index.ts'),
      'utf8'
    );
    expect(mainSource).not.toContain('application/zip');
    expect(mainSource).not.toContain('setAsDefaultProtocolClient');
    const provider = new ElectronDialogProvider({
      chooseFolder: async () => ({ canceled: true, filePaths: [] }),
      registerFolder: async () => asWorkspaceId('x'),
      chooseNotebook: async (_mode, kind) => ({
        canceled: false,
        filePaths: [kind === 'zip' ? archivePath : tempDir()]
      })
    });
    expect(await provider.pickNotebook!('open', 'zip')).toBe(archivePath);
    expect(await provider.pickNotebook!('new', 'folder')).toBeTruthy();
    const fallback = new ElectronDialogProvider({
      chooseFolder: async () => ({ canceled: false, filePaths: [archivePath] }),
      registerFolder: async () => asWorkspaceId('x')
    });
    expect(await fallback.pickNotebook!('open', 'folder')).toBe(archivePath);
    expect(await fallback.pickNotebook!('open', 'zip')).toBeNull();
  });
});
