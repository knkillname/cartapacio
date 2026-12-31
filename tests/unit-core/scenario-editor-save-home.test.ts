import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME, parseNote } from '../../src/core/document/index.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-26T00:00:00+00:00';
const TMP_ROOT = '/tmp/opencode';
const temps: string[] = [];

function tempDir(label = 'scenario-editor'): string {
  mkdirSync(TMP_ROOT, { recursive: true });
  const dir = mkdtempSync(join(TMP_ROOT, `cartapacio-${label}-`));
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
  const env = {
    XDG_CONFIG_HOME: join(base, 'xdg-config'),
    XDG_STATE_HOME: join(base, 'xdg-state'),
    XDG_DATA_HOME: join(base, 'xdg-data'),
    XDG_CACHE_HOME: join(base, 'xdg-cache')
  };
  const paths = new NodePlatformPaths({ platform: 'linux', env, home: base });
  return new NotebookService({
    registry: new WorkspaceRegistry(),
    paths,
    jobRunner: new InlineJobRunner()
  });
}

function filesUnder(directory: string): string[] {
  if (!existsSync(directory)) return [];
  const result: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) result.push(...filesUnder(path));
    else result.push(path);
  }
  return result;
}

describe('note editor host draft saves and recovery storage', () => {
  it('creates a missing-link draft file with managed front matter only on explicit save', async () => {
    const base = tempDir('missing-link');
    const root = join(base, 'Existing');
    mkdirSync(root);
    writeFileSync(join(root, 'Existing.md'), note('Existing'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const draft = await service.readPage(ws, 'New Idea.md', 'New Idea');
    expect(draft.kind).toBe('draft');
    if (draft.kind !== 'draft') return;
    expect(draft.draftKind).toBe('missing-link');
    expect(draft.displayTitle).toBe('New Idea');
    expect(existsSync(join(root, 'New Idea.md'))).toBe(false);

    const saved = await service.savePage(ws, {
      contentPath: 'New Idea.md',
      title: 'New Idea',
      body: 'Edited body',
      baseline: null
    });
    expect(saved.status).toBe('saved');
    const filePath = join(root, 'New Idea.md');
    expect(existsSync(filePath)).toBe(true);
    const text = readFileSync(filePath, 'utf8');
    expect(text).toContain(`mime: ${NOTE_MIME}`);
    const parsed = parseNote(text, '', NOW, NOW);
    expect(parsed?.metadata.title).toBeUndefined();
    expect(parsed?.body).toBe('Edited body');
    expect(parsed?.body).not.toContain('# New Idea');
  });

  it('leaves no partial file when the first save of a pending draft fails', async () => {
    const base = tempDir('failed-first-save');
    const root = join(base, 'Existing');
    mkdirSync(root);
    writeFileSync(join(root, 'Existing.md'), note('Existing'));
    mkdirSync(join(root, 'Projects'));
    writeFileSync(join(root, 'Projects', 'Plan.md'), note('Plan'));
    mkdirSync(join(root, 'Projects.md'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const draft = await service.readPage(ws, 'Projects.md');
    expect(draft.kind).toBe('draft');
    if (draft.kind !== 'draft') return;
    expect(draft.draftKind).toBe('pending');

    const blocked = await service.savePage(ws, {
      contentPath: 'Projects.md',
      title: 'Projects',
      body: 'Draft content that must not be partially written',
      baseline: null
    });
    expect(blocked.status).toBe('conflict');
    expect(statSync(join(root, 'Projects.md')).isDirectory()).toBe(true);
    expect(filesUnder(root).sort()).toEqual(
      [join(root, 'Existing.md'), join(root, 'Projects', 'Plan.md')].sort()
    );
  });

  it('persists recovery snapshots under the user state directory without modifying notebooks', async () => {
    const base = tempDir('recovery-snapshot');
    const root = join(base, 'Existing');
    mkdirSync(root);
    const original = note('Existing', '# Existing\n\nOriginal body\n');
    writeFileSync(join(root, 'Existing.md'), original);
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    expect(opened.opened?.contentPath).toBe('Existing.md');
    expect(readdirSync(root)).toEqual(['Existing.md']);

    const snapshot = {
      notebookRoot: root,
      relativePath: 'Existing.md',
      draft: false,
      title: 'Existing Edited',
      body: 'Unsaved edited body',
      capturedAt: NOW
    };
    await service.captureRecovery(snapshot);
    expect(readFileSync(join(root, 'Existing.md'), 'utf8')).toBe(original);
    expect(readdirSync(root)).toEqual(['Existing.md']);
    const listed = await service.listRecovery();
    expect(listed).toEqual([snapshot]);
    const stateFiles = filesUnder(join(base, 'xdg-state'));
    expect(stateFiles.length).toBeGreaterThan(0);
    expect(stateFiles.some((path) => path.endsWith('.snapshot'))).toBe(true);
    expect(stateFiles.every((path) => !path.startsWith(root))).toBe(true);

    const restarted = makeService(base);
    await restarted.init();
    expect(await restarted.listRecovery()).toEqual([snapshot]);
    await restarted.discardRecovery(root, 'Existing.md');
    expect(await restarted.listRecovery()).toEqual([]);
    expect(readdirSync(root)).toEqual(['Existing.md']);
  });
});
