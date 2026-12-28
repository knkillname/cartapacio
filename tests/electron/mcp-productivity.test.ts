import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateToolInput, validateToolOutput } from '../../src/core/mcp/index.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';
import { McpRuntime } from '../../src/mcp/runtime.js';
import { getPromptResult } from '../../src/mcp/prompts.js';
import { McpError } from '../../src/mcp/errors.js';

const temps: string[] = [];
function tempDir(label = 'mcp-productivity'): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function makeRuntime(base: string): { runtime: McpRuntime; stateFile: string } {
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
  return {
    runtime: new McpRuntime({
      service: new NotebookService({
        registry: new WorkspaceRegistry(),
        paths,
        jobRunner: new InlineJobRunner(),
        persistGuiState: false
      })
    }),
    stateFile: join(base, 'xdg-state', 'cartapacio', 'state.conf')
  };
}

function root(base: string, name: string, config?: string): string {
  const dir = join(base, name);
  mkdirSync(dir);
  if (config) writeFileSync(join(dir, 'cartapacio.toml'), config);
  return dir;
}

const activeConfig = `[plugins]
productivity = true
[productivity]
inbox = "Productivity/Inbox.md"
actions = "Productivity/Actions.md"
waiting = "Productivity/Waiting.md"
someday = "Productivity/Someday.md"
projects_folder = "Projects"
`;

describe('MCP productivity tools and prompt', () => {
  it('reads overview and captures raw inbox items for active configured notebooks only', async () => {
    const base = tempDir();
    const active = root(base, 'Active', activeConfig);
    const disabled = root(base, 'Disabled', '[plugins]\nproductivity = false\n');
    const unconfigured = root(base, 'Unconfigured', '[plugins]\nproductivity = true\n');
    const invalid = root(
      base,
      'Invalid',
      `ignored_folders = ["Productivity"]\n[plugins]\nproductivity = true\n[productivity]\ninbox = "Productivity/Inbox.md"\nactions = "Productivity/Actions.md"\nwaiting = "Productivity/Waiting.md"\nsomeday = "Productivity/Someday.md"\nprojects_folder = "Projects"\n`
    );
    const { runtime, stateFile } = makeRuntime(base);
    await runtime.start([active, disabled, unconfigured, invalid]);
    const byName = new Map(runtime.listNotebooks().notebooks.map((n) => [n.name, n.workspaceId]));
    const activeId = byName.get('Active')!;
    expect(validateToolInput('get_productivity_overview', { workspaceId: activeId })).toBeNull();
    const empty = await runtime.getProductivityOverview(activeId);
    expect(empty).toMatchObject({
      workspaceId: activeId,
      inbox: [],
      nextActions: [],
      projects: [],
      waiting: [],
      scheduled: [],
      someday: []
    });
    expect(validateToolOutput('get_productivity_overview', empty)).toBeNull();

    expect(validateToolInput('capture_productivity_item', { workspaceId: activeId })).toContain(
      'text'
    );
    const captured = await runtime.captureProductivityItem(activeId, 'Call Ana');
    expect(captured).toMatchObject({
      captured: true,
      path: 'Productivity/Inbox.md',
      blockText: '- Call Ana'
    });
    expect(validateToolOutput('capture_productivity_item', captured)).toBeNull();
    expect(readFileSync(join(active, 'Productivity/Inbox.md'), 'utf8')).toContain('- Call Ana');

    const overview = await runtime.getProductivityOverview(activeId);
    expect(overview.inbox).toHaveLength(1);
    expect(overview.inbox[0]).toMatchObject({
      text: 'Call Ana',
      notePath: 'Productivity/Inbox.md'
    });

    await expect(runtime.captureProductivityItem(activeId, '   ')).rejects.toMatchObject({
      code: 'invalid-arguments'
    });
    await expect(runtime.getProductivityOverview(byName.get('Disabled')!)).rejects.toMatchObject({
      code: 'productivity-disabled'
    });
    await expect(
      runtime.captureProductivityItem(byName.get('Disabled')!, 'Nope')
    ).rejects.toBeInstanceOf(McpError);
    await expect(
      runtime.getProductivityOverview(byName.get('Unconfigured')!)
    ).rejects.toMatchObject({ code: 'productivity-unconfigured' });
    await expect(runtime.getProductivityOverview(byName.get('Invalid')!)).rejects.toMatchObject({
      code: 'productivity-unconfigured'
    });
    expect(existsSync(join(disabled, 'Productivity/Inbox.md'))).toBe(false);
    expect(existsSync(join(unconfigured, 'Productivity/Inbox.md'))).toBe(false);
    expect(existsSync(join(invalid, 'Productivity/Inbox.md'))).toBe(false);
    expect(existsSync(stateFile)).toBe(false);
  });

  it('generates a localized proposal-only review prompt and does not mutate notes', async () => {
    const base = tempDir();
    const active = root(base, 'Active', activeConfig);
    const { runtime } = makeRuntime(base);
    await runtime.start([active]);
    const workspaceId = runtime.listNotebooks().notebooks[0]!.workspaceId;
    await runtime.captureProductivityItem(workspaceId, 'Idea');
    const before = readFileSync(join(active, 'Productivity/Inbox.md'), 'utf8');
    const prompt = getPromptResult('review_productivity', {
      workspaceId,
      language: 'Spanish'
    });
    const text = prompt.messages[0]?.content.text ?? '';
    expect(text).toContain('get_productivity_overview');
    expect(text).toContain('Respond in Spanish');
    expect(text).toContain('Do not imply that you changed classifications');
    expect(readFileSync(join(active, 'Productivity/Inbox.md'), 'utf8')).toBe(before);
    expect(() => getPromptResult('review_productivity', {})).toThrow();
    expect(validateToolInput('get_productivity_overview', {})).not.toBeNull();
    expect(
      validateToolOutput('capture_productivity_item', { captured: true, path: 'a' })
    ).toContain('blockText');
  });
});
