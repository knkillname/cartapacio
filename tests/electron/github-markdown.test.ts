import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-28T00:00:00+00:00';
const temps: string[] = [];

function tempDir(label = 'github-markdown'): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body: string): string {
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

describe('GitHub Markdown plugin persisted override scenarios', () => {
  it('registers github-markdown active by default and applies notebook overrides without touching note bytes', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(root);
    const body = '# Page\n\n~~old~~ and https://example.com\n\n> [!TIP]\n> Tip body\n';
    const pagePath = join(root, 'Page.md');
    writeFileSync(pagePath, note('Page', body));
    const service = makeService(base);
    await service.init();
    await service.savePreferences({ requested: {} });
    const preferencesPath = join(base, 'xdg-config', 'cartapacio', 'preferences.conf');
    const preferencesBefore = readFileSync(preferencesPath, 'utf8');
    const noteBefore = readFileSync(pagePath, 'utf8');

    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    expect(opened.snapshot.config.activePlugins).toContain('github-markdown');
    const preferences = await service.loadPreferences();
    expect(preferences.requested['github-markdown']).toBe(true);

    await service.updateConfig(ws, {
      kind: 'set-plugin-override',
      id: 'github-markdown',
      enabled: false
    });
    let configText = readFileSync(join(root, 'cartapacio.toml'), 'utf8');
    expect(configText).toContain('github-markdown = false');
    expect(service.snapshot(ws).config.activePlugins).not.toContain('github-markdown');
    expect(service.snapshot(ws).config.pluginOverrideIds).toContain('github-markdown');
    expect(readFileSync(pagePath, 'utf8')).toBe(noteBefore);
    expect(readFileSync(preferencesPath, 'utf8')).toBe(preferencesBefore);
    expect((await service.readPage(ws, 'Page.md')).body).toBe(body);

    await service.updateConfig(ws, {
      kind: 'set-plugin-override',
      id: 'github-markdown',
      enabled: true
    });
    configText = readFileSync(join(root, 'cartapacio.toml'), 'utf8');
    expect(configText).toContain('github-markdown = true');
    expect(service.snapshot(ws).config.activePlugins).toContain('github-markdown');
    expect((await service.readPage(ws, 'Page.md')).body).toBe(body);

    await service.updateConfig(ws, {
      kind: 'remove-plugin-override',
      id: 'github-markdown'
    });
    configText = readFileSync(join(root, 'cartapacio.toml'), 'utf8');
    expect(configText).not.toContain('github-markdown');
    expect(service.snapshot(ws).config.activePlugins).toContain('github-markdown');
    expect(readFileSync(pagePath, 'utf8')).toBe(noteBefore);
    expect(readFileSync(preferencesPath, 'utf8')).toBe(preferencesBefore);
  });
});
