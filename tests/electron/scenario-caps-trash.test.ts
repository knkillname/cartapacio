import {
  chmodSync,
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
import { serializeTrashMeta, type StoredTrashEntry } from '../../src/core/storage/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import {
  NotebookService,
  type NotebookServiceOptions
} from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];
function tempDir(label = 'caps-trash'): string {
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

function legacyEntry(
  base: string,
  id: string,
  notebookRoot: string,
  pageBase: string,
  deletedAt: string,
  bytes = 'legacy-bytes'
): void {
  const dir = join(base, 'xdg-data', 'cartapacio', 'trash', 'entries', id);
  mkdirSync(join(dir, 'payload', pageBase), { recursive: true });
  const stored: StoredTrashEntry = {
    entry: {
      id,
      kind: 'page',
      notebookRoot,
      pageBase,
      resourcePath: null,
      label: pageBase,
      deletedAt
    },
    directories: [pageBase],
    files: [`${pageBase}.md`]
  };
  writeFileSync(join(dir, 'payload', `${pageBase}.md`), bytes);
  writeFileSync(join(dir, 'meta.conf'), serializeTrashMeta(stored));
}

describe('notebook-local Trash and plugin behavior', () => {
  it('stores a pending directory page tree under the notebook hidden Trash and restores it', async () => {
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
    const deleted = await service.deletePage(ws, 'Pending');
    expect(existsSync(join(root, 'Pending'))).toBe(false);
    expect(existsSync(join(base, 'xdg-data', 'cartapacio', 'trash'))).toBe(false);
    const entries = await service.listTrash(ws);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: deleted.trashId,
      kind: 'page',
      notebookRoot: root,
      pageBase: 'Pending'
    });
    const payload = join(root, '.cartapacio', 'trash', 'entries', deleted.trashId!, 'payload');
    expect(readFileSync(join(payload, 'Pending', 'Child.md'), 'utf8')).toBe(child);
    expect(readFileSync(join(payload, 'Pending', 'assets', 'pic.png'), 'utf8')).toBe('png-bytes');
    expect(existsSync(join(payload, 'Pending.md'))).toBe(false);
    expect(existsSync(join(payload, 'Pending', 'Empty'))).toBe(true);
    await service.restoreTrashEntry(ws, deleted.trashId!);
    expect(readFileSync(join(root, 'Pending', 'Child.md'), 'utf8')).toBe(child);
    expect(readFileSync(join(root, 'Pending', 'assets', 'pic.png'), 'utf8')).toBe('png-bytes');
    expect(existsSync(join(root, 'Pending', 'Empty'))).toBe(true);
    expect(existsSync(join(root, 'Pending.md'))).toBe(false);
    expect(await service.listTrash(ws)).toEqual([]);
  });

  it.skipIf(process.platform === 'win32')(
    'aborts page and resource deletion safely when the notebook Trash cannot be written',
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
      chmodSync(root, 0o555);
      try {
        await expect(service.deletePage(ws, 'Page')).rejects.toMatchObject({ code: 'io' });
        expect(readFileSync(join(root, 'Page.md'), 'utf8')).toBe(pageText);
        await expect(service.deleteResource(ws, 'X', 'asset.txt')).rejects.toMatchObject({
          code: 'io'
        });
        expect(readFileSync(join(root, 'X.md'), 'utf8')).toBe(xText);
        expect(readFileSync(join(root, 'X', 'asset.txt'), 'utf8')).toBe('asset-bytes');
      } finally {
        chmodSync(root, 0o755);
      }
    }
  );

  it('keeps a deleted page in its notebook Trash and restorable after restarting', async () => {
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
    expect(deleted.trashId).toEqual(expect.any(String));
    const restarted = makeService(base);
    await restarted.init();
    const reopened = await restarted.openNotebookPath(root, 'open');
    const restartedWs = restarted.requireWorkspace(reopened.snapshot.workspaceId);
    expect(await restarted.listTrash(restartedWs)).toEqual([
      expect.objectContaining({ id: deleted.trashId, kind: 'page', label: 'Page' })
    ]);
    await restarted.restoreTrashEntry(restartedWs, deleted.trashId!);
    expect(readFileSync(join(root, 'Page.md'), 'utf8')).toBe(pageText);
    expect(await restarted.listTrash(restartedWs)).toEqual([]);
  });

  it('permanently removes only the notebook hidden Trash copy and leaves every other file untouched', async () => {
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
    const trashEntryDir = join(root, '.cartapacio', 'trash', 'entries', deleted.trashId!);
    expect(existsSync(trashEntryDir)).toBe(true);
    const replacement = note('Page', '# Page\n\nNew copy outside trash.\n');
    writeFileSync(join(root, 'Page.md'), replacement);
    const keepBefore = readFileSync(join(root, 'Keep.md'), 'utf8');
    await service.deleteTrash(ws, deleted.trashId!);
    expect(await service.listTrash(ws)).toEqual([]);
    expect(existsSync(trashEntryDir)).toBe(false);
    expect(readFileSync(join(root, 'Page.md'), 'utf8')).toBe(replacement);
    expect(readFileSync(join(root, 'Keep.md'), 'utf8')).toBe(keepBefore);
    expect(readFileSync(outsidePath, 'utf8')).toBe('outside-content');
  });

  it('uses memory-only undo and no persistent Trash when the trash plugin is disabled', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(join(root, 'X'), { recursive: true });
    writeFileSync(join(root, 'Home.md'), note('Home'));
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n'));
    writeFileSync(join(root, 'X.md'), note('X', '# X\n'));
    writeFileSync(join(root, 'X', 'asset.txt'), 'asset-bytes');
    writeFileSync(join(root, 'cartapacio.toml'), '[plugins]\ntrash = false\n');
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    expect(service.snapshot(ws).config.activePlugins).not.toContain('trash');
    await expect(service.listTrash(ws)).rejects.toMatchObject({ code: 'unsupported' });
    const deleted = await service.deletePage(ws, 'Page');
    expect(deleted.trashId).toBeNull();
    expect(existsSync(join(root, 'Page.md'))).toBe(false);
    expect(existsSync(join(root, '.cartapacio'))).toBe(false);
    await service.restoreDeleted(ws, deleted.deleted, deleted.trashId);
    expect(readFileSync(join(root, 'Page.md'), 'utf8')).toBe(note('Page', '# Page\n'));

    const resource = await service.deleteResource(ws, 'X', 'asset.txt');
    expect(resource.id).toBeNull();
    expect(resource.deleted.bytes).toEqual(new TextEncoder().encode('asset-bytes'));
    expect(existsSync(join(root, 'X', 'asset.txt'))).toBe(false);
    expect(existsSync(join(root, '.cartapacio'))).toBe(false);
    await service.restoreDeletedResource(ws, resource.deleted, null);
    expect(readFileSync(join(root, 'X', 'asset.txt'), 'utf8')).toBe('asset-bytes');
  });

  it('preserves existing hidden Trash entries while disabled and restores them when re-enabled', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(root);
    writeFileSync(join(root, 'Home.md'), note('Home'));
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n'));
    writeFileSync(join(root, 'Second.md'), note('Second', '# Second\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const deleted = await service.deletePage(ws, 'Page');
    await service.updateConfig(ws, {
      kind: 'set-plugin-override',
      id: 'trash',
      enabled: false
    });
    expect(existsSync(join(root, '.cartapacio', 'trash', 'entries', deleted.trashId!))).toBe(true);
    const disabledDelete = await service.deletePage(ws, 'Second');
    expect(disabledDelete.trashId).toBeNull();
    expect(
      existsSync(join(root, '.cartapacio', 'trash', 'entries', disabledDelete.deleted.basePath))
    ).toBe(false);
    await service.updateConfig(ws, {
      kind: 'set-plugin-override',
      id: 'trash',
      enabled: true
    });
    expect(await service.listTrash(ws)).toEqual([
      expect.objectContaining({ id: deleted.trashId, pageBase: 'Page' })
    ]);
  });
});

describe('legacy app-data Trash migration', () => {
  it('migrates matching entries, preserves orphans, and is idempotent across repeated opens', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    const other = join(base, 'Other');
    mkdirSync(root);
    mkdirSync(other);
    writeFileSync(join(root, 'Home.md'), note('Home'));
    writeFileSync(join(other, 'Home.md'), note('Home'));
    legacyEntry(base, 'legacy-match', root, 'Old', '2026-12-20T00:00:00.000Z', 'old-body');
    legacyEntry(base, 'legacy-orphan', join(base, 'Missing'), 'Gone', '2026-12-20T00:00:00.000Z');
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    expect(await service.listTrash(ws)).toEqual([
      expect.objectContaining({ id: 'legacy-match', pageBase: 'Old' })
    ]);
    expect(
      existsSync(join(root, '.cartapacio', 'trash', 'entries', 'legacy-match', 'meta.conf'))
    ).toBe(true);
    expect(
      existsSync(join(base, 'xdg-data', 'cartapacio', 'trash', 'entries', 'legacy-match'))
    ).toBe(false);
    expect(
      existsSync(join(base, 'xdg-data', 'cartapacio', 'trash', 'entries', 'legacy-orphan'))
    ).toBe(true);
    const orphaned = await service.openNotebookPath(other, 'open');
    const otherWs = service.requireWorkspace(orphaned.snapshot.workspaceId);
    expect(await service.listTrash(otherWs)).toEqual([]);
    expect(
      existsSync(join(base, 'xdg-data', 'cartapacio', 'trash', 'entries', 'legacy-orphan'))
    ).toBe(true);
    await service.close(ws);
    const reopened = await service.openNotebookPath(root, 'open');
    const reopenedWs = service.requireWorkspace(reopened.snapshot.workspaceId);
    expect(await service.listTrash(reopenedWs)).toHaveLength(1);
  });

  it('defers migration while the plugin is inactive and reports non-fatal failures', async () => {
    const base = tempDir();
    const root = join(base, 'Inactive');
    mkdirSync(root);
    writeFileSync(join(root, 'Home.md'), note('Home'));
    writeFileSync(join(root, 'cartapacio.toml'), '[plugins]\ntrash = false\n');
    legacyEntry(base, 'legacy-inactive', root, 'Old', '2026-12-20T00:00:00.000Z');
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    expect(existsSync(join(root, '.cartapacio'))).toBe(false);
    expect(
      existsSync(join(base, 'xdg-data', 'cartapacio', 'trash', 'entries', 'legacy-inactive'))
    ).toBe(true);
    await service.updateConfig(ws, {
      kind: 'set-plugin-override',
      id: 'trash',
      enabled: true
    });
    await service.close(ws);
    const reopened = await service.openNotebookPath(root, 'open');
    const reopenedWs = service.requireWorkspace(reopened.snapshot.workspaceId);
    expect(await service.listTrash(reopenedWs)).toEqual([
      expect.objectContaining({ id: 'legacy-inactive' })
    ]);

    const blocked = join(base, 'Blocked');
    mkdirSync(blocked);
    writeFileSync(join(blocked, 'Home.md'), note('Home'));
    legacyEntry(base, 'legacy-blocked', blocked, 'Old', '2026-12-20T00:00:00.000Z');
    writeFileSync(join(blocked, '.cartapacio'), 'blocks reserved Trash directory');
    const failed = await service.openNotebookPath(blocked, 'open');
    expect(failed.notices).toContain('trash-migration-failed');
    expect(
      existsSync(join(base, 'xdg-data', 'cartapacio', 'trash', 'entries', 'legacy-blocked'))
    ).toBe(true);
  });
});

describe('automatic Trash retention', () => {
  it('expires entries by age for every token on open, silently, and leaves other files unchanged', async () => {
    const base = tempDir();
    const clock = Date.parse('2026-12-29T12:00:00Z');
    const durations: Record<string, number> = {
      '1h': 60 * 60 * 1000,
      '1d': 24 * 60 * 60 * 1000,
      '3d': 3 * 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      '14d': 14 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000
    };
    for (const [index, token] of Object.keys(durations).entries()) {
      const root = join(base, `Retention-${index}`);
      mkdirSync(root);
      writeFileSync(join(root, 'Home.md'), note('Home'));
      writeFileSync(join(root, 'Keep.md'), note('Keep'));
      writeFileSync(join(root, 'cartapacio.toml'), `[trash]\nretention = "${token}"\n`);
      const duration = durations[token]!;
      legacyEntry(
        base,
        `old-${index}`,
        root,
        'Old',
        new Date(clock - duration - 1000).toISOString(),
        'old-body'
      );
      legacyEntry(
        base,
        `recent-${index}`,
        root,
        'Recent',
        new Date(clock - duration + 1000).toISOString(),
        'recent-body'
      );
      const events: unknown[] = [];
      const service = makeService(base, {
        emit: (type, data) => events.push({ type, data }),
        trashRetentionOptions: { now: () => clock }
      });
      await service.init();
      const opened = await service.openNotebookPath(root, 'open');
      const ws = service.requireWorkspace(opened.snapshot.workspaceId);
      const entries = await service.listTrash(ws);
      expect(
        entries.map((entry) => entry.id),
        token
      ).toEqual([`recent-${index}`]);
      expect(readFileSync(join(root, 'Keep.md'), 'utf8')).toBe(note('Keep'));
      expect(events).toEqual([]);
      service.close(ws);
    }
  });

  it('does not write when nothing is expired and skips expiration without retention or plugin', async () => {
    const base = tempDir();
    const clock = Date.parse('2026-12-29T12:00:00Z');
    const root = join(base, 'Empty');
    mkdirSync(root);
    writeFileSync(join(root, 'Home.md'), note('Home'));
    writeFileSync(join(root, 'cartapacio.toml'), '[trash]\nretention = "1h"\n');
    const service = makeService(base, { trashRetentionOptions: { now: () => clock } });
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    expect(existsSync(join(root, '.cartapacio'))).toBe(false);
    await service.updateConfig(ws, { kind: 'set-trash-retention', retention: null });
    legacyEntry(base, 'keep-no-retention', root, 'Old', new Date(clock - 3600_000).toISOString());
    service.close(ws);
    const reopened = await service.openNotebookPath(root, 'open');
    const ws2 = service.requireWorkspace(reopened.snapshot.workspaceId);
    expect(await service.listTrash(ws2)).toEqual([
      expect.objectContaining({ id: 'keep-no-retention' })
    ]);

    const disabledRoot = join(base, 'DisabledRetention');
    mkdirSync(disabledRoot);
    writeFileSync(join(disabledRoot, 'Home.md'), note('Home'));
    writeFileSync(join(disabledRoot, 'cartapacio.toml'), '[trash]\nretention = "1h"\n');
    const deleting = makeService(base, { trashRetentionOptions: { now: () => clock } });
    await deleting.init();
    const openedDisabled = await deleting.openNotebookPath(disabledRoot, 'open');
    const disabledWs = deleting.requireWorkspace(openedDisabled.snapshot.workspaceId);
    const deleted = await deleting.deletePage(disabledWs, 'Home');
    deleting.close(disabledWs);
    const metaPath = join(
      disabledRoot,
      '.cartapacio',
      'trash',
      'entries',
      deleted.trashId!,
      'meta.conf'
    );
    writeFileSync(
      metaPath,
      readFileSync(metaPath, 'utf8').replace(
        /deleted_at=.*/u,
        'deleted_at=2026-12-01T00:00:00.000Z'
      )
    );
    writeFileSync(
      join(disabledRoot, 'cartapacio.toml'),
      '[plugins]\ntrash = false\n[trash]\nretention = "1h"\n'
    );
    const inactive = makeService(base, { trashRetentionOptions: { now: () => clock } });
    await inactive.init();
    const reopenedDisabled = await inactive.openNotebookPath(disabledRoot, 'open');
    expect(reopenedDisabled.notices).toEqual([]);
    expect(
      existsSync(
        join(disabledRoot, '.cartapacio', 'trash', 'entries', deleted.trashId!, 'meta.conf')
      )
    ).toBe(true);
    expect(
      existsSync(join(disabledRoot, 'cartapacio.toml')) &&
        readFileSync(join(disabledRoot, 'cartapacio.toml'), 'utf8')
    ).toContain('[trash]');
  });

  it.skipIf(process.platform === 'win32')(
    'reports retention failure as a non-fatal toast and keeps the expired entry',
    async () => {
      const base = tempDir();
      const clock = Date.parse('2026-12-29T12:00:00Z');
      const root = join(base, 'Failure');
      mkdirSync(root);
      writeFileSync(join(root, 'Home.md'), note('Home'));
      writeFileSync(join(root, 'cartapacio.toml'), '[trash]\nretention = "1h"\n');
      const errors: string[] = [];
      const service = makeService(base, {
        trashRetentionOptions: { now: () => clock },
        emit: (type) => {
          if (type === 'toast:error') errors.push(type);
        }
      });
      await service.init();
      const opened = await service.openNotebookPath(root, 'open');
      const ws = service.requireWorkspace(opened.snapshot.workspaceId);
      const old = await service.deletePage(ws, 'Home');
      await service.close(ws);
      const entriesDir = join(root, '.cartapacio', 'trash', 'entries');
      const metaPath = join(entriesDir, old.trashId!, 'meta.conf');
      const meta = readFileSync(metaPath, 'utf8').replace(
        /deleted_at=.*/u,
        'deleted_at=2026-12-01T00:00:00.000Z'
      );
      writeFileSync(metaPath, meta);
      chmodSync(entriesDir, 0o555);
      try {
        const reopened = await service.openNotebookPath(root, 'open');
        const ws2 = service.requireWorkspace(reopened.snapshot.workspaceId);
        expect(errors).toContain('toast:error');
        expect(await service.listTrash(ws2)).toEqual([
          expect.objectContaining({ id: old.trashId })
        ]);
      } finally {
        chmodSync(entriesDir, 0o755);
      }
    }
  );
});
