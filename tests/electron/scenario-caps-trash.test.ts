import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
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
import { NotebookService } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];
function tempDir(label = 'caps-trash'): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body = `# ${title}\n`): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

function makeService(base: string): NotebookService {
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
    jobRunner: new InlineJobRunner()
  });
}

describe('persistent trash storage scenarios', () => {
  it('stores a pending directory page tree in trash without creating a content file', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(join(root, 'Pending', 'assets'), { recursive: true });
    mkdirSync(join(root, 'Pending', 'Empty'), { recursive: true });
    writeFileSync(join(root, 'Home.md'), note('Home'));
    const child = note('Child', '# Child\n\nBody.\n');
    writeFileSync(join(root, 'Pending', 'Child.md'), child);
    writeFileSync(join(root, 'Pending', 'assets', 'pic.png'), 'png-bytes');
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const pendingNode = opened.snapshot.pages.find((page) => page.basePath === 'Pending');
    expect(pendingNode).toMatchObject({ pending: true, hasContentFile: false });
    expect(existsSync(join(root, 'Pending.md'))).toBe(false);

    const deleted = await service.deletePage(ws, 'Pending');
    expect(existsSync(join(root, 'Pending'))).toBe(false);
    expect(existsSync(join(root, 'Pending.md'))).toBe(false);
    const entries = await service.listTrash();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ id: deleted.trashId, kind: 'page', pageBase: 'Pending' });
    const payload = join(
      base,
      'xdg-data',
      'cartapacio',
      'trash',
      'entries',
      deleted.trashId,
      'payload'
    );
    expect(readFileSync(join(payload, 'Pending', 'Child.md'), 'utf8')).toBe(child);
    expect(readFileSync(join(payload, 'Pending', 'assets', 'pic.png'), 'utf8')).toBe('png-bytes');
    expect(existsSync(join(payload, 'Pending.md'))).toBe(false);
    expect(existsSync(join(payload, 'Pending', 'Empty'))).toBe(true);

    await service.restoreTrashEntry(ws, deleted.trashId);
    expect(readFileSync(join(root, 'Pending', 'Child.md'), 'utf8')).toBe(child);
    expect(readFileSync(join(root, 'Pending', 'assets', 'pic.png'), 'utf8')).toBe('png-bytes');
    expect(existsSync(join(root, 'Pending', 'Empty'))).toBe(true);
    expect(existsSync(join(root, 'Pending.md'))).toBe(false);
    expect(await service.listTrash()).toEqual([]);
  });

  it.skipIf(process.platform === 'win32')(
    'aborts page and resource deletion safely when the trash directory cannot be written',
    async () => {
      const base = tempDir();
      const root = join(base, 'Notebook');
      mkdirSync(join(root, 'X'), { recursive: true });
      writeFileSync(join(root, 'Home.md'), note('Home'));
      const pageText = note('Page', '# Page\n\nKeep this.\n');
      writeFileSync(join(root, 'Page.md'), pageText);
      const xText = note('X', '# X\n');
      writeFileSync(join(root, 'X.md'), xText);
      writeFileSync(join(root, 'X', 'asset.txt'), 'asset-bytes');
      const service = makeService(base);
      await service.init();
      const opened = await service.openNotebookPath(root, 'open');
      const ws = service.requireWorkspace(opened.snapshot.workspaceId);
      const dataRoot = join(base, 'xdg-data', 'cartapacio');
      chmodSync(dataRoot, 0o555);
      try {
        await expect(service.deletePage(ws, 'Page')).rejects.toMatchObject({ code: 'io' });
        expect(readFileSync(join(root, 'Page.md'), 'utf8')).toBe(pageText);
        await expect(service.deleteResource(ws, 'X', 'asset.txt')).rejects.toMatchObject({
          code: 'io'
        });
        expect(readFileSync(join(root, 'X.md'), 'utf8')).toBe(xText);
        expect(readFileSync(join(root, 'X', 'asset.txt'), 'utf8')).toBe('asset-bytes');
      } finally {
        chmodSync(dataRoot, 0o755);
      }
      expect((await service.listResources(ws, 'X')).map((entry) => entry.name)).toEqual([
        'asset.txt'
      ]);
    }
  );

  it('keeps a deleted page in trash and restorable after dismissing undo and restarting', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(root);
    writeFileSync(join(root, 'Home.md'), note('Home'));
    const pageText = note('Page', '# Page\n\nPersistent bytes.\n');
    writeFileSync(join(root, 'Page.md'), pageText);
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const deleted = await service.deletePage(ws, 'Page');
    expect(existsSync(join(root, 'Page.md'))).toBe(false);
    // No undo action is invoked, matching a dismissed toast before restart.
    expect(await service.listTrash()).toHaveLength(1);

    const restarted = makeService(base);
    await restarted.init();
    const reopened = await restarted.openNotebookPath(root, 'open');
    const restartedWs = restarted.requireWorkspace(reopened.snapshot.workspaceId);
    const entries = await restarted.listTrash();
    expect(entries).toEqual([
      expect.objectContaining({ id: deleted.trashId, kind: 'page', label: 'Page' })
    ]);
    await restarted.restoreTrashEntry(restartedWs, deleted.trashId);
    expect(readFileSync(join(root, 'Page.md'), 'utf8')).toBe(pageText);
    expect(await restarted.listTrash()).toEqual([]);
  });
});

describe('permanent deletion trash boundary scenarios', () => {
  it('permanently removes only the stored trash copy and leaves every outside file untouched', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(root);
    writeFileSync(join(root, 'Home.md'), note('Home'));
    writeFileSync(join(root, 'Keep.md'), note('Keep', '# Keep\n'));
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n\nOld copy.\n'));
    const outsidePath = join(base, 'outside.txt');
    writeFileSync(outsidePath, 'outside-content');
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const deleted = await service.deletePage(ws, 'Page');
    const trashEntryDir = join(base, 'xdg-data', 'cartapacio', 'trash', 'entries', deleted.trashId);
    expect(existsSync(trashEntryDir)).toBe(true);
    const replacement = note('Page', '# Page\n\nNew copy outside trash.\n');
    writeFileSync(join(root, 'Page.md'), replacement);
    const keepBefore = readFileSync(join(root, 'Keep.md'), 'utf8');

    await service.deleteTrash(deleted.trashId);

    expect(await service.listTrash()).toEqual([]);
    expect(existsSync(trashEntryDir)).toBe(false);
    expect(readFileSync(join(root, 'Page.md'), 'utf8')).toBe(replacement);
    expect(readFileSync(join(root, 'Keep.md'), 'utf8')).toBe(keepBefore);
    expect(readFileSync(outsidePath, 'utf8')).toBe('outside-content');
  });
});
