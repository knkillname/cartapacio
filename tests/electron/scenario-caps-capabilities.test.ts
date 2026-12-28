import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
function tempDir(label = 'caps-capabilities'): string {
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

function pathsFor(base: string): NodePlatformPaths {
  return new NodePlatformPaths({
    platform: 'linux',
    env: {
      XDG_CONFIG_HOME: join(base, 'xdg-config'),
      XDG_STATE_HOME: join(base, 'xdg-state'),
      XDG_DATA_HOME: join(base, 'xdg-data'),
      XDG_CACHE_HOME: join(base, 'xdg-cache')
    },
    home: base
  });
}

function makeService(base: string): NotebookService {
  return new NotebookService({
    registry: new WorkspaceRegistry(),
    paths: pathsFor(base),
    jobRunner: new InlineJobRunner()
  });
}

describe('notebook capability persistence scenarios', () => {
  it('keeps notebook capability overrides inside notebook config and leaves app preferences untouched', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(root);
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n\nContent.\n'));
    const service = makeService(base);
    await service.init();
    await service.savePreferences({ requested: { math: true, mermaid: true } });
    const preferencesPath = join(base, 'xdg-config', 'cartapacio', 'preferences.conf');
    const preferencesBefore = readFileSync(preferencesPath, 'utf8');
    const noteBefore = readFileSync(join(root, 'Page.md'), 'utf8');
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    await service.updateConfig(ws, {
      kind: 'set-capability-override',
      id: 'math',
      enabled: false
    });

    const configText = readFileSync(join(root, 'cartapacio.toml'), 'utf8');
    expect(configText).toContain('[capabilities]');
    expect(configText).toContain('math = false');
    expect(readFileSync(preferencesPath, 'utf8')).toBe(preferencesBefore);
    expect(readFileSync(join(root, 'Page.md'), 'utf8')).toBe(noteBefore);
    expect(service.snapshot(ws).config.activeFeatures).not.toContain('math');
    expect(service.snapshot(ws).config.activeFeatures).toContain('mermaid');
  });

  it('leaves every note file byte-for-byte unchanged when toggling capabilities', async () => {
    const base = tempDir();
    const root = join(base, 'Notes');
    mkdirSync(join(root, 'Section'), { recursive: true });
    const notePaths = ['Page.md', 'Section/Child.md'] as const;
    writeFileSync(
      join(root, 'Page.md'),
      note('Page', '# Page\n\nBody with [Child](Section/Child.md).\n')
    );
    writeFileSync(
      join(root, 'Section', 'Child.md'),
      note('Child', '# Child\n\n```mermaid\nflowchart LR\nA --> B\n```\n\n$x^2$\n')
    );
    const before = new Map(notePaths.map((path) => [path, readFileSync(join(root, path), 'utf8')]));
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    await service.updateConfig(ws, {
      kind: 'set-capability-override',
      id: 'mermaid',
      enabled: false
    });
    await service.updateConfig(ws, {
      kind: 'set-capability-override',
      id: 'math',
      enabled: false
    });
    await service.updateConfig(ws, {
      kind: 'set-capability-override',
      id: 'tables',
      enabled: false
    });

    for (const path of notePaths) {
      expect(readFileSync(join(root, path), 'utf8')).toBe(before.get(path));
    }
    const active = service.snapshot(ws).config.activeFeatures;
    expect(active).not.toContain('mermaid');
    expect(active).not.toContain('math');
    expect(active).not.toContain('tables');
  });
});
