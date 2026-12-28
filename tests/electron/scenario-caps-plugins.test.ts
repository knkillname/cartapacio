import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { SHELL_PLUGINS } from '../../src/core/features/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];
function tempDir(label = 'caps-plugins'): string {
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

describe('persisted shell plugin preference scenarios', () => {
  it('applies stored shell plugin states after restart across notebooks while respecting overrides', async () => {
    const base = tempDir();
    const rootA = join(base, 'NotebookA');
    const rootB = join(base, 'NotebookB');
    const rootC = join(base, 'NotebookC');
    for (const root of [rootA, rootB, rootC]) {
      mkdirSync(root);
      writeFileSync(join(root, 'Page.md'), note('Page'));
    }
    writeFileSync(join(rootB, 'cartapacio.toml'), '[plugins]\njournal = true\n');
    const service = makeService(base);
    await service.init();
    await service.savePreferences({ requested: { breadcrumbs: true, journal: false } });
    const preferencesPath = join(base, 'xdg-config', 'cartapacio', 'preferences.conf');
    const stored = readFileSync(preferencesPath, 'utf8');
    expect(stored).toContain('breadcrumbs=true');
    expect(stored).toContain('journal=false');

    const openedA = await service.openNotebookPath(rootA, 'open');
    const wsA = service.requireWorkspace(openedA.snapshot.workspaceId);
    expect(service.snapshot(wsA).config.activePlugins).toContain('breadcrumbs');
    expect(service.snapshot(wsA).config.activePlugins).not.toContain('journal');

    const openedB = await service.openNotebookPath(rootB, 'open');
    const wsB = service.requireWorkspace(openedB.snapshot.workspaceId);
    expect(service.snapshot(wsB).config.activePlugins).toContain('journal');
    expect(service.snapshot(wsB).config.activePlugins).toContain('breadcrumbs');

    const restarted = makeService(base);
    await restarted.init();
    const prefs = await restarted.loadPreferences();
    expect(prefs.requested.breadcrumbs).toBe(true);
    expect(prefs.requested.journal).toBe(false);
    const openedC = await restarted.openNotebookPath(rootC, 'open');
    const wsC = restarted.requireWorkspace(openedC.snapshot.workspaceId);
    expect(restarted.snapshot(wsC).config.activePlugins).toContain('breadcrumbs');
    expect(restarted.snapshot(wsC).config.activePlugins).not.toContain('journal');
  });

  it('writes notebook-scoped plugin overrides only to notebook config without touching preferences or notes', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(root);
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n\nBody.\n'));
    const service = makeService(base);
    await service.init();
    await service.savePreferences({ requested: { breadcrumbs: false } });
    const preferencesPath = join(base, 'xdg-config', 'cartapacio', 'preferences.conf');
    const preferencesBefore = readFileSync(preferencesPath, 'utf8');
    const noteBefore = readFileSync(join(root, 'Page.md'), 'utf8');
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);

    await service.updateConfig(ws, { kind: 'set-plugin-override', id: 'journal', enabled: false });

    const configText = readFileSync(join(root, 'cartapacio.toml'), 'utf8');
    expect(configText).toContain('[plugins]');
    expect(configText).toContain('journal = false');
    expect(readFileSync(preferencesPath, 'utf8')).toBe(preferencesBefore);
    expect(readFileSync(join(root, 'Page.md'), 'utf8')).toBe(noteBefore);
    expect(service.snapshot(ws).config.activePlugins).not.toContain('journal');
    expect(service.snapshot(ws).config.pluginOverrideIds).toContain('journal');
  });

  it('writes Preferences global plugin changes only to app preferences outside notebooks', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(root);
    writeFileSync(join(root, 'Page.md'), note('Page', '# Page\n'));
    writeFileSync(join(root, 'cartapacio.toml'), '# keep comment\nignored_folders = []\n');
    const service = makeService(base);
    await service.init();
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    const configBefore = readFileSync(join(root, 'cartapacio.toml'), 'utf8');
    const noteBefore = readFileSync(join(root, 'Page.md'), 'utf8');
    const entriesBefore = readdirSync(root).sort();

    await service.savePreferences({ requested: { breadcrumbs: true } });

    const preferencesPath = join(base, 'xdg-config', 'cartapacio', 'preferences.conf');
    expect(readFileSync(preferencesPath, 'utf8')).toContain('breadcrumbs=true');
    expect(readFileSync(join(root, 'cartapacio.toml'), 'utf8')).toBe(configBefore);
    expect(readFileSync(join(root, 'Page.md'), 'utf8')).toBe(noteBefore);
    expect(readdirSync(root).sort()).toEqual(entriesBefore);
    expect(service.snapshot(ws).config.activePlugins).toContain('breadcrumbs');
  });
});

describe('no third-party plugin runtime scenarios', () => {
  it('ignores user-supplied plugin files and unknown identifiers without executing them', async () => {
    const base = tempDir();
    const root = join(base, 'Notebook');
    mkdirSync(root);
    writeFileSync(join(root, 'Page.md'), note('Page'));
    const sentinel = join(base, 'plugin-executed.txt');
    const payload = `require('node:fs').writeFileSync(${JSON.stringify(sentinel)}, 'executed');\n`;
    mkdirSync(join(base, 'xdg-config', 'cartapacio'), { recursive: true });
    mkdirSync(join(base, 'xdg-data', 'cartapacio', 'plugins'), { recursive: true });
    writeFileSync(join(base, 'xdg-config', 'cartapacio', 'evil-plugin.js'), payload);
    writeFileSync(join(base, 'xdg-data', 'cartapacio', 'plugins', 'evil-plugin.js'), payload);
    writeFileSync(join(root, 'evil-plugin.js'), payload);
    writeFileSync(
      join(base, 'xdg-config', 'cartapacio', 'preferences.conf'),
      'version=2\ncolor-theme=automatic\nevil-plugin=true\nbreadcrumbs=false\n'
    );
    writeFileSync(
      join(root, 'cartapacio.toml'),
      '[plugins]\nevil-plugin = true\njournal = false\n'
    );
    const service = makeService(base);
    await service.init();
    const prefs = await service.loadPreferences();
    expect('evil-plugin' in prefs.requested).toBe(false);
    const opened = await service.openNotebookPath(root, 'open');
    const ws = service.requireWorkspace(opened.snapshot.workspaceId);
    await service.refresh(ws);
    const active = service.snapshot(ws).config.activePlugins;
    expect(active).not.toContain('evil-plugin');
    expect(active).not.toContain('journal');
    const bundled = new Set(SHELL_PLUGINS.map((plugin) => plugin.id));
    expect(active.every((id) => bundled.has(id))).toBe(true);
    expect(existsSync(sentinel)).toBe(false);
  });
});
