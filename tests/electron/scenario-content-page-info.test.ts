import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];

function tempDir(label = 'page-info'): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body = `# ${title}\n`, extra: Record<string, string> = {}): string {
  const lines = [
    '---',
    `mime: ${NOTE_MIME}`,
    `title: ${title}`,
    `created: ${NOW}`,
    `updated: ${NOW}`,
    ...Object.entries(extra).map(([key, value]) => `${key}: ${value}`),
    '---',
    body
  ];
  return lines.join('\n');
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

function treeSnapshot(root: string): Record<string, string> {
  const files: Record<string, string> = {};
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    )) {
      const full = join(dir, entry.name);
      const rel = relative(root, full).split('\\').join('/');
      if (entry.isDirectory()) {
        files[`${rel}/`] = '<dir>';
        walk(full);
      } else {
        files[rel] = readFileSync(full, 'utf8');
      }
    }
  };
  walk(root);
  return files;
}

describe('page information refresh and immutability', () => {
  it('updates What Links Here after a referencing note is edited', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(root);
    writeFileSync(join(root, 'Notebook.md'), note('Notebook', '# Notebook\n'));
    writeFileSync(join(root, 'Target.md'), note('Target', '# Target\n', { tags: '[alpha]' }));
    writeFileSync(join(root, 'Other.md'), note('Other', '# Other\n\n[Target](Target.md)\n'));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    let properties = await service.pageProperties(ws, 'Target');
    expect(properties.pageInformation.backlinks.map((link) => link.title)).toEqual(['Other']);

    writeFileSync(join(root, 'Other.md'), note('Other', '# Other\n\nNo links now\n'));
    properties = await service.pageProperties(ws, 'Target');
    expect(properties.pageInformation.backlinks).toEqual([]);

    writeFileSync(join(root, 'Other.md'), note('Other', '# Other\n\n[Target again](Target.md)\n'));
    properties = await service.pageProperties(ws, 'Target');
    expect(properties.pageInformation.backlinks.map((link) => link.title)).toEqual(['Other']);
  });

  it('updates facts, backlinks, see-also, and related entries after page renames', async () => {
    const base = tempDir();
    const root = join(base, 'RenamedInfo');
    mkdirSync(root);
    writeFileSync(join(root, 'RenamedInfo.md'), note('RenamedInfo', '# RenamedInfo\n'));
    writeFileSync(
      join(root, 'Target.md'),
      note('Target', '# Target\n\n[Other](Other.md)\n', { tags: '[alpha]' })
    );
    writeFileSync(
      join(root, 'Other.md'),
      note('Other', '# Other\n\n[Target](Target.md)\n', { tags: '[alpha]' })
    );
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    const before = await service.pageProperties(ws, 'Target');
    expect(before.pageInformation.facts.title).toBe('Target');
    expect(before.pageInformation.facts.path).toBe('Target.md');
    expect(before.pageInformation.backlinks.map((link) => link.title)).toEqual(['Other']);
    expect(before.pageInformation.seeAlso.map((link) => link.title)).toEqual(['Other']);
    expect(before.pageInformation.related.map((link) => link.title)).toEqual(['Other']);

    const renamedTarget = await service.rename(ws, 'Target', 'Renamed');
    expect(renamedTarget.change).toEqual({ oldBase: 'Target', newBase: 'renamed' });
    const afterTarget = await service.pageProperties(ws, 'renamed');
    expect(afterTarget.pageInformation.facts.title).toBe('Renamed');
    expect(afterTarget.pageInformation.facts.path).toBe('renamed.md');
    expect(afterTarget.pageInformation.backlinks.map((link) => link.title)).toEqual(['Other']);
    expect(afterTarget.pageInformation.seeAlso.map((link) => link.title)).toEqual(['Other']);
    expect(afterTarget.pageInformation.related.map((link) => link.title)).toEqual(['Other']);

    const renamedOther = await service.rename(ws, 'Other', 'Linked');
    expect(renamedOther.change).toEqual({ oldBase: 'Other', newBase: 'linked' });
    const afterOther = await service.pageProperties(ws, 'renamed');
    expect(afterOther.pageInformation.facts.title).toBe('Renamed');
    expect(afterOther.pageInformation.facts.path).toBe('renamed.md');
    expect(afterOther.pageInformation.backlinks.map((link) => link.title)).toEqual(['Linked']);
    expect(afterOther.pageInformation.seeAlso.map((link) => link.title)).toEqual(['Linked']);
    expect(afterOther.pageInformation.related.map((link) => link.title)).toEqual(['Linked']);
  });

  it('reads derived page information without changing notebook files or adding an index', async () => {
    const base = tempDir();
    const root = join(base, 'ReadOnlyInfo');
    mkdirSync(root);
    writeFileSync(join(root, 'ReadOnlyInfo.md'), note('ReadOnlyInfo', '# ReadOnlyInfo\n'));
    writeFileSync(
      join(root, 'Target.md'),
      note('Target', '# Target\n\n[Other](Other.md)\n', { tags: '[alpha]' })
    );
    writeFileSync(
      join(root, 'Other.md'),
      note('Other', '# Other\n\n[Target](Target.md)\n', { tags: '[alpha]' })
    );
    const before = treeSnapshot(root);
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    const target = await service.pageProperties(ws, 'Target');
    const other = await service.pageProperties(ws, 'Other');
    expect(target.pageInformation.backlinks).toHaveLength(1);
    expect(target.pageInformation.related).toHaveLength(1);
    expect(other.pageInformation.seeAlso).toHaveLength(1);
    expect(treeSnapshot(root)).toEqual(before);
  });
});
