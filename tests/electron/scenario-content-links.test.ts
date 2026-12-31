import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME, parseNote } from '../../src/core/document/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];

function tempDir(label = 'links'): string {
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

describe('link targets and drafts on disk', () => {
  it('opens a link to an implicit directory as a pending draft without creating projects.md', async () => {
    const base = tempDir();
    const root = join(base, 'LinksNotebook');
    mkdirSync(root);
    mkdirSync(join(root, 'projects'));
    writeFileSync(join(root, 'LinksNotebook.md'), note('LinksNotebook'));
    writeFileSync(
      join(root, 'Current.md'),
      note('Current', '# Current\n\n[Projects](projects.md)\n')
    );
    writeFileSync(join(root, 'projects', 'Child.md'), note('Child'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    const classified = await service.classify(ws, 'Current.md', ['projects.md']);
    expect(classified['projects.md']).toMatchObject({
      presentation: { kind: 'broken', reason: 'pending-page' },
      action: { kind: 'open-pending-page', contentPath: 'projects.md' }
    });
    const draft = await service.readPage(ws, 'projects.md', 'Projects');
    expect(draft).toMatchObject({
      kind: 'draft',
      contentPath: 'projects.md',
      basePath: 'projects',
      displayTitle: 'Projects',
      pending: true,
      draftKind: 'pending',
      baseline: null
    });
    expect(existsSync(join(root, 'projects.md'))).toBe(false);
  });

  it('saves a modified missing-link draft to the linked path with marker front matter', async () => {
    const base = tempDir();
    const root = join(base, 'MissingLink');
    mkdirSync(root);
    writeFileSync(join(root, 'MissingLink.md'), note('MissingLink'));
    writeFileSync(
      join(root, 'Current.md'),
      note('Current', '# Current\n\n[New idea](new-idea.md)\n')
    );
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    const draft = await service.readPage(ws, 'new-idea.md', 'New idea');
    expect(draft).toMatchObject({
      kind: 'draft',
      contentPath: 'new-idea.md',
      basePath: 'new-idea',
      displayTitle: 'New idea',
      pending: false,
      draftKind: 'missing-link',
      baseline: null
    });
    expect(existsSync(join(root, 'new-idea.md'))).toBe(false);

    const saved = await service.savePage(ws, {
      contentPath: 'new-idea.md',
      title: 'New idea',
      body: '# New idea\n\nDetails from the draft.\n',
      baseline: null
    });
    expect(saved.status).toBe('saved');
    const target = join(root, 'new-idea.md');
    expect(existsSync(target)).toBe(true);
    const contents = readFileSync(target, 'utf8');
    expect(contents).toContain(`mime: ${NOTE_MIME}`);
    const parsed = parseNote(contents, '', NOW, NOW);
    expect(parsed).not.toBeNull();
    expect(parsed?.metadata.title).toBeUndefined();
    expect(parsed?.body).toBe('# New idea\n\nDetails from the draft.\n');
    expect(parsed?.metadata.mime).toBe(NOTE_MIME);
  });
});
