import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { WorkspaceId } from '../../src/core/model/types.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { IpcRouter, WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';
import { registerProductivityHandlers } from '../../src/electron/main/productivity/handlers.js';
import { ProductivityService } from '../../src/electron/main/productivity/service.js';

const temps: string[] = [];
function tempDir(label = 'productivity-service'): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

let counter = 0;
async function invoke(
  router: IpcRouter,
  channel: string,
  payload: unknown,
  workspaceId?: WorkspaceId
) {
  counter += 1;
  return router.handle({
    requestId: `req-${counter}`,
    channel: channel as never,
    payload,
    ...(workspaceId ? { workspaceId } : {})
  });
}

async function setup() {
  const base = tempDir();
  const root = join(base, 'Notebook');
  mkdirSync(root);
  writeFileSync(join(root, 'Page.md'), '# Page\n');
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
  const registry = new WorkspaceRegistry();
  const service = new NotebookService({
    registry,
    paths,
    jobRunner: new InlineJobRunner()
  });
  await service.init();
  const opened = await service.openNotebookPath(root, 'open');
  const wsId = opened.snapshot.workspaceId;
  const productivity = new ProductivityService(paths, service);
  const router = new IpcRouter({ registry });
  registerProductivityHandlers(router, service, productivity);
  return { base, root, paths, registry, service, productivity, router, wsId };
}

const layout = {
  inbox: 'Productivity/Inbox.md',
  actions: 'Productivity/Actions.md',
  waiting: 'Productivity/Waiting.md',
  someday: 'Productivity/Someday.md',
  projectsFolder: 'Projects'
};

describe('productivity host service and IPC', () => {
  it('saves layout, captures, clarifies, and persists app-local review state', async () => {
    const ctx = await setup();
    let response = await invoke(ctx.router, 'productivity:save-layout', { layout }, ctx.wsId);
    expect(response.ok).toBe(true);
    expect(readFileSync(join(ctx.root, 'cartapacio.toml'), 'utf8')).toContain('[productivity]');
    expect(readFileSync(join(ctx.root, 'cartapacio.toml'), 'utf8')).toContain(
      'inbox = "Productivity/Inbox.md"'
    );

    response = await invoke(ctx.router, 'productivity:capture', { text: 'Call Ana' }, ctx.wsId);
    expect(response.ok).toBe(true);
    if (!response.ok) return;
    const first = response.value as { capture: { path: string; blockText: string } };
    expect(first.capture.path).toBe('Productivity/Inbox.md');
    expect(readFileSync(join(ctx.root, 'Productivity/Inbox.md'), 'utf8')).toContain('- Call Ana');

    response = await invoke(ctx.router, 'productivity:overview', undefined, ctx.wsId);
    expect(response.ok).toBe(true);
    if (!response.ok) return;
    const overview = response.value as {
      inbox: Array<{
        notePath: string;
        blockStart: number;
        blockEnd: number;
        blockText: string;
        text: string;
      }>;
    };
    expect(overview.inbox).toHaveLength(1);

    response = await invoke(
      ctx.router,
      'productivity:clarify',
      {
        snapshot: overview.inbox[0],
        decision: {
          kind: 'next-action',
          text: 'Call Ana',
          destination: { kind: 'actions' },
          annotations: { contexts: ['phone'], minutes: 15, energy: 'high' }
        }
      },
      ctx.wsId
    );
    expect(response.ok).toBe(true);
    expect(readFileSync(join(ctx.root, 'Productivity/Actions.md'), 'utf8')).toContain(
      '- [ ] Call Ana #ctx/phone #time/15m #energy/high'
    );

    response = await invoke(ctx.router, 'productivity:overview', undefined, ctx.wsId);
    if (!response.ok) return;
    const afterClarify = response.value as {
      nextActions: Array<{
        notePath: string;
        blockStart: number;
        blockEnd: number;
        blockText: string;
        text: string;
        markerStart: number;
        markerEnd: number;
      }>;
      inbox: unknown[];
    };
    expect(afterClarify.inbox).toHaveLength(0);
    expect(afterClarify.nextActions).toHaveLength(1);
    response = await invoke(
      ctx.router,
      'productivity:complete-action',
      { action: afterClarify.nextActions[0] },
      ctx.wsId
    );
    expect(response.ok).toBe(true);
    expect(readFileSync(join(ctx.root, 'Productivity/Actions.md'), 'utf8')).toContain(
      '- [x] Call Ana'
    );

    const beforeReview = readFileSync(join(ctx.root, 'Productivity/Actions.md'), 'utf8');
    response = await invoke(ctx.router, 'productivity:review-load', undefined, ctx.wsId);
    expect(response.ok && response.value).toEqual({ lastCompletedAt: null, inProgress: null });
    const state = {
      lastCompletedAt: '2026-12-27T10:00:00Z',
      inProgress: null
    };
    response = await invoke(ctx.router, 'productivity:review-save', { state }, ctx.wsId);
    expect(response.ok).toBe(true);
    response = await invoke(ctx.router, 'productivity:review-load', undefined, ctx.wsId);
    expect(response.ok && response.value).toEqual(state);
    expect(readFileSync(join(ctx.root, 'Productivity/Actions.md'), 'utf8')).toBe(beforeReview);
    expect(readFileSync(join(ctx.root, 'cartapacio.toml'), 'utf8')).not.toContain(
      'lastCompletedAt'
    );
  });

  it('warns before completing projects, supports adding actions, and validates payloads', async () => {
    const ctx = await setup();
    expect((await invoke(ctx.router, 'productivity:save-layout', { layout }, ctx.wsId)).ok).toBe(
      true
    );
    await invoke(ctx.router, 'productivity:capture', { text: 'Multi step' }, ctx.wsId);
    let response = await invoke(ctx.router, 'productivity:overview', undefined, ctx.wsId);
    if (!response.ok) throw new Error('overview failed');
    const snapshot = (
      response.value as {
        inbox: Array<{
          notePath: string;
          blockStart: number;
          blockEnd: number;
          blockText: string;
          text: string;
        }>;
      }
    ).inbox[0]!;
    response = await invoke(
      ctx.router,
      'productivity:clarify',
      {
        snapshot,
        decision: {
          kind: 'project',
          text: 'First step',
          title: 'Launch',
          outcome: 'Shipped'
        }
      },
      ctx.wsId
    );
    expect(response.ok).toBe(true);
    if (!response.ok) return;
    const projectPath = (response.value as { result: { projectPath: string } }).result.projectPath;
    expect(projectPath).toBe('Projects/launch.md');

    response = await invoke(
      ctx.router,
      'productivity:set-project-status',
      { path: projectPath, status: 'done' },
      ctx.wsId
    );
    expect(response).toMatchObject({ ok: false, error: { code: 'open-tasks' } });
    expect(readFileSync(join(ctx.root, projectPath), 'utf8')).toContain('- [ ] First step');

    response = await invoke(
      ctx.router,
      'productivity:add-action',
      {
        destination: { kind: 'project', path: projectPath },
        text: 'Second step',
        annotations: { contexts: ['desk'] }
      },
      ctx.wsId
    );
    expect(response.ok).toBe(true);
    expect(readFileSync(join(ctx.root, projectPath), 'utf8')).toContain(
      '- [ ] Second step #ctx/desk'
    );

    response = await invoke(
      ctx.router,
      'productivity:set-project-status',
      { path: projectPath, status: 'done', confirmOpenTasks: true },
      ctx.wsId
    );
    expect(response.ok).toBe(true);
    const done = readFileSync(join(ctx.root, projectPath), 'utf8');
    expect(done).toContain('status: done');
    expect(done).toContain('- [ ] First step');

    expect((await invoke(ctx.router, 'productivity:capture', {}, ctx.wsId)).ok).toBe(false);
    expect(
      (
        await invoke(
          ctx.router,
          'productivity:clarify',
          { snapshot, decision: { kind: 'unknown' } },
          ctx.wsId
        )
      ).ok
    ).toBe(false);
    expect(
      (
        await invoke(
          ctx.router,
          'productivity:save-layout',
          { layout: { ...layout, inbox: '../escape.md' } },
          ctx.wsId
        )
      ).ok
    ).toBe(false);
    expect(readFileSync(join(ctx.root, 'Productivity/Inbox.md'), 'utf8')).not.toContain('escape');
  });

  it('rejects productivity operations before layout configuration', async () => {
    const ctx = await setup();
    const response = await invoke(
      ctx.router,
      'productivity:capture',
      { text: 'No layout' },
      ctx.wsId
    );
    expect(response).toMatchObject({ ok: false, error: { code: 'invalid-path' } });
    expect(() => readFileSync(join(ctx.root, 'Productivity/Inbox.md'))).toThrow();
  });

  it('integrates setup, capture, clarify, review state, disable, and re-enable without note loss', async () => {
    const ctx = await setup();
    expect((await invoke(ctx.router, 'productivity:save-layout', { layout }, ctx.wsId)).ok).toBe(
      true
    );
    expect(
      (await invoke(ctx.router, 'productivity:capture', { text: 'Integrated idea' }, ctx.wsId)).ok
    ).toBe(true);
    let response = await invoke(ctx.router, 'productivity:overview', undefined, ctx.wsId);
    if (!response.ok) throw new Error('overview failed');
    const item = (
      response.value as {
        inbox: Array<{
          notePath: string;
          blockStart: number;
          blockEnd: number;
          blockText: string;
          text: string;
        }>;
      }
    ).inbox[0]!;
    response = await invoke(
      ctx.router,
      'productivity:clarify',
      {
        snapshot: item,
        decision: {
          kind: 'next-action',
          text: 'Integrated idea',
          destination: { kind: 'actions' }
        }
      },
      ctx.wsId
    );
    expect(response.ok).toBe(true);
    response = await invoke(
      ctx.router,
      'productivity:review-save',
      { state: { lastCompletedAt: '2026-12-27T12:00:00Z', inProgress: null } },
      ctx.wsId
    );
    expect(response.ok).toBe(true);
    const actionsBefore = readFileSync(join(ctx.root, 'Productivity/Actions.md'), 'utf8');
    const configBefore = readFileSync(join(ctx.root, 'cartapacio.toml'), 'utf8');

    const ws = ctx.service.requireWorkspace(ctx.wsId);
    await ctx.service.updateConfig(ws, {
      kind: 'set-plugin-override',
      id: 'productivity',
      enabled: false
    });
    expect(ctx.service.snapshot(ws).config.activePlugins).not.toContain('productivity');
    expect(readFileSync(join(ctx.root, 'Productivity/Actions.md'), 'utf8')).toBe(actionsBefore);
    expect(readFileSync(join(ctx.root, 'cartapacio.toml'), 'utf8')).toContain(
      'productivity = false'
    );

    await ctx.service.updateConfig(ws, {
      kind: 'set-plugin-override',
      id: 'productivity',
      enabled: true
    });
    expect(ctx.service.snapshot(ws).config.activePlugins).toContain('productivity');
    expect(readFileSync(join(ctx.root, 'Productivity/Actions.md'), 'utf8')).toBe(actionsBefore);
    expect(readFileSync(join(ctx.root, 'cartapacio.toml'), 'utf8')).not.toBe(configBefore);
    response = await invoke(ctx.router, 'productivity:overview', undefined, ctx.wsId);
    expect(response.ok).toBe(true);
    if (!response.ok) return;
    expect((response.value as { nextActions: unknown[] }).nextActions).toHaveLength(1);
    response = await invoke(ctx.router, 'productivity:review-load', undefined, ctx.wsId);
    expect(response.ok && response.value).toEqual({
      lastCompletedAt: '2026-12-27T12:00:00Z',
      inProgress: null
    });
  });
});
