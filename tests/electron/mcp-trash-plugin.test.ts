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
import { NotebookService } from '../../src/electron/main/notebook/service.js';
import { McpRuntime } from '../../src/mcp/runtime.js';

const NOW = '2026-12-27T00:00:00+00:00';
const temps: string[] = [];
function tempDir(label = 'mcp-trash'): string {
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

describe('MCP Trash plugin gating and workspace isolation', () => {
  it('rejects Trash tools and deletions when the trash plugin is inactive', async () => {
    const base = tempDir();
    const root = join(base, 'Disabled');
    mkdirSync(root);
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n\nKeep me.\n'));
    writeFileSync(join(root, 'cartapacio.toml'), '[plugins]\ntrash = false\n');
    const runtime = makeRuntime(base);
    await runtime.start([root]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;
    await expect(runtime.listTrash(workspaceId)).rejects.toMatchObject({ code: 'plugin-inactive' });
    await expect(runtime.restoreTrashEntry(workspaceId, 'missing')).rejects.toMatchObject({
      code: 'plugin-inactive'
    });
    await expect(runtime.deleteTrashEntry(workspaceId, 'missing', true)).rejects.toMatchObject({
      code: 'plugin-inactive'
    });
    await expect(runtime.emptyTrash(workspaceId, true)).rejects.toMatchObject({
      code: 'plugin-inactive'
    });
    await expect(runtime.deletePage(workspaceId, 'Page')).rejects.toMatchObject({
      code: 'plugin-inactive'
    });
    expect(readFileSync(join(root, 'Page.md'), 'utf8')).toContain('Keep me.');
    expect(existsSync(join(root, '.cartapacio'))).toBe(false);

    const updated = await runtime.updateNotebookConfig(workspaceId, {
      kind: 'set-trash-retention',
      retention: '7d'
    });
    expect(updated.config.trashRetention).toBe('7d');
    expect(updated.changed).toBe(true);
    await expect(
      runtime.updateNotebookConfig(workspaceId, {
        kind: 'set-trash-retention',
        retention: '2d'
      })
    ).rejects.toMatchObject({ code: 'invalid-arguments' });
  });

  it('isolates Trash entries per workspace and rejects cross-workspace access', async () => {
    const base = tempDir();
    const first = join(base, 'First');
    const second = join(base, 'Second');
    mkdirSync(first);
    mkdirSync(second);
    writeFileSync(join(first, 'Page.md'), note('Page', '# Page\n'));
    writeFileSync(join(second, 'Other.md'), note('Other', '# Other\n'));
    const runtime = makeRuntime(base);
    await runtime.start([first, second]);
    const notebooks = runtime.listNotebooks().notebooks;
    const firstId = notebooks.find((entry) => entry.name === 'First')!.workspaceId;
    const secondId = notebooks.find((entry) => entry.name === 'Second')!.workspaceId;
    const deleted = await runtime.deletePage(firstId, 'Page');
    expect(
      existsSync(join(first, '.cartapacio', 'trash', 'entries', deleted.trashId, 'meta.conf'))
    ).toBe(true);
    expect(existsSync(join(base, 'xdg-data', 'cartapacio', 'trash'))).toBe(false);
    expect((await runtime.listTrash(secondId)).entries).toEqual([]);
    await expect(runtime.restoreTrashEntry(secondId, deleted.trashId)).rejects.toMatchObject({
      code: 'unauthorized-workspace'
    });
    await expect(runtime.deleteTrashEntry(secondId, deleted.trashId, true)).rejects.toMatchObject({
      code: 'not-found'
    });
    expect((await runtime.listTrash(firstId)).entries).toHaveLength(1);
    await expect(runtime.deleteTrashEntry(firstId, deleted.trashId, false)).rejects.toMatchObject({
      code: 'confirmation-required'
    });
    await expect(runtime.emptyTrash(firstId, false)).rejects.toMatchObject({
      code: 'confirmation-required'
    });
    expect(await runtime.emptyTrash(firstId, true)).toEqual({ ok: true });
    expect((await runtime.listTrash(firstId)).entries).toEqual([]);
  });
});
