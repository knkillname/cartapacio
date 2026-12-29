import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import {
  encodeZipEntry,
  readZipArchive,
  writeZipArchive
} from '../../src/electron/main/adapters/zip-codec.js';

const ROOT = process.cwd();
const CLI = resolve(ROOT, 'out/main/mcp.js');
const NOW = '2026-12-27T00:00:00+00:00';
const temps: string[] = [];

function tempDir(label = 'mcp-stdio'): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `cartapacio-${label}-`)));
  temps.push(dir);
  return dir;
}

function note(title: string, body = `# ${title}\n`): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

function collectJs(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectJs(full));
    else if (entry.name.endsWith('.js')) files.push(full);
  }
  return files;
}

function parseResult(result: Awaited<ReturnType<Client['callTool']>>): Record<string, unknown> {
  if (result.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent as Record<string, unknown>;
  }
  const content = Array.isArray(result.content) ? result.content : [];
  const first = content[0] as { text?: string } | undefined;
  return JSON.parse(first?.text ?? '{}') as Record<string, unknown>;
}

beforeAll(() => {
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
    cwd: ROOT,
    stdio: 'ignore',
    shell: process.platform === 'win32'
  });
}, 120000);

afterAll(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('MCP production bundle and CLI', () => {
  it('bundles runtime npm dependencies and exposes CLI utility commands', () => {
    for (const file of collectJs(join(ROOT, 'out', 'main'))) {
      const text = readFileSync(file, 'utf8');
      const pattern = /^\s*(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/gm;
      for (const match of text.matchAll(pattern)) {
        const id = match[1] ?? '';
        if (!id.startsWith('.') && !id.startsWith('/')) {
          expect(
            id.startsWith('node:') || id === 'electron' || id.startsWith('electron/'),
            `${file} -> ${id}`
          ).toBe(true);
        }
      }
    }
    const mcpBundle = readFileSync(CLI, 'utf8');
    expect(mcpBundle).not.toMatch(/node:(?:http|https|net|tls|dgram)/u);
    expect(mcpBundle).not.toContain('createServer(');
    expect(existsSync(CLI)).toBe(true);
    expect(execFileSync(process.execPath, [CLI, '--help'], { encoding: 'utf8' })).toContain(
      '--notebook'
    );
    expect(execFileSync(process.execPath, [CLI, '--version'], { encoding: 'utf8' })).toContain(
      '1.0.0'
    );
    expect(execFileSync(process.execPath, [CLI, '--print-openmcp'], { encoding: 'utf8' })).toBe(
      readFileSync(join(ROOT, 'openmcp.json'), 'utf8')
    );
  });

  it('keeps stdout protocol-pure, rejects malformed JSON without exiting, and exits cleanly on EOF', async () => {
    const base = tempDir('mcp-protocol');
    const root = join(base, 'Notebook');
    mkdirSync(root);
    writeFileSync(join(root, 'Welcome.md'), note('Welcome'));
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined) env[key] = value;
    }
    Object.assign(env, {
      HOME: base,
      USERPROFILE: base,
      APPDATA: join(base, 'appdata'),
      LOCALAPPDATA: join(base, 'localappdata'),
      XDG_CONFIG_HOME: join(base, 'xdg-config'),
      XDG_STATE_HOME: join(base, 'xdg-state'),
      XDG_DATA_HOME: join(base, 'xdg-data'),
      XDG_CACHE_HOME: join(base, 'xdg-cache')
    });
    const child = spawn(process.execPath, [CLI, '--notebook', root], {
      cwd: ROOT,
      env,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    const waitFor = async (check: () => boolean): Promise<void> => {
      const deadline = Date.now() + 5000;
      while (!check()) {
        if (Date.now() > deadline) throw new Error(`Timed out waiting for MCP output: ${stdout}`);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    };
    const closePromise = new Promise<number | null>((resolve) => {
      child.on('exit', (code) => resolve(code));
    });
    child.stdin.write('{not valid json}\n');
    await waitFor(() => stdout.includes('"error"'));
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 7,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'raw-probe', version: '1.0.0' }
        }
      })}\n`
    );
    await waitFor(() => stdout.includes('"id":7'));
    child.stdin.end();
    expect(await closePromise).toBe(0);
    const lines = stdout
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter((line) => line !== '');
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const line of lines) {
      expect(() => JSON.parse(line)).not.toThrow();
    }
    expect(stderr).not.toContain('"jsonrpc"');
  });
  it('serves an authorized ZIP notebook root and releases its lock on clean EOF', async () => {
    const base = tempDir('mcp-zip-stdio');
    const archivePath = join(base, 'Zipped.zip');
    const home = `---\nmime: ${NOTE_MIME}\ntitle: Zipped\ncreated: ${NOW}\nupdated: ${NOW}\n---\n# Zipped\n\nArchive body.\n`;
    writeFileSync(
      archivePath,
      writeZipArchive([encodeZipEntry('Home.md', new TextEncoder().encode(home))])
    );
    const archiveBefore = readFileSync(archivePath);
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined) env[key] = value;
    }
    Object.assign(env, {
      HOME: base,
      USERPROFILE: base,
      APPDATA: join(base, 'appdata'),
      LOCALAPPDATA: join(base, 'localappdata'),
      XDG_CONFIG_HOME: join(base, 'xdg-config'),
      XDG_STATE_HOME: join(base, 'xdg-state'),
      XDG_DATA_HOME: join(base, 'xdg-data'),
      XDG_CACHE_HOME: join(base, 'xdg-cache')
    });
    const child = spawn(process.execPath, [CLI, '--notebook', archivePath], {
      cwd: ROOT,
      env,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    const responses = (): { id?: number; result?: Record<string, unknown> }[] =>
      stdout
        .split(/\r?\n/u)
        .map((line) => line.trim())
        .filter((line) => line !== '')
        .map((line) => JSON.parse(line) as { id?: number; result?: Record<string, unknown> });
    const waitForId = async (id: number): Promise<Record<string, unknown>> => {
      const deadline = Date.now() + 5000;
      while (!responses().some((response) => response.id === id)) {
        if (Date.now() > deadline)
          throw new Error(`Timed out waiting for MCP id ${id}: ${stdout} ${stderr}`);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return responses().find((response) => response.id === id)!.result ?? {};
    };
    const closePromise = new Promise<number | null>((resolve) => {
      child.on('exit', (code) => resolve(code));
    });
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'zip-probe', version: '1.0.0' }
        }
      })}\n`
    );
    await waitForId(1);
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_notebooks', arguments: {} } })}\n`
    );
    const listed = await waitForId(2);
    const structured = listed.structuredContent as {
      notebooks: { workspaceId: string; name: string; root: string }[];
    };
    expect(structured.notebooks).toHaveLength(1);
    expect(structured.notebooks[0]).toMatchObject({ name: 'Zipped', root: archivePath });
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'read_page',
          arguments: { workspaceId: structured.notebooks[0]!.workspaceId, path: 'Home' }
        }
      })}\n`
    );
    const read = await waitForId(3);
    expect(JSON.stringify(read)).toContain('Archive body.');
    child.stdin.end();
    expect(await closePromise).toBe(0);
    expect(stderr).not.toContain('"jsonrpc"');
    expect(existsSync(join(base, '.Zipped.zip.cartapacio-lock'))).toBe(false);
    expect(readFileSync(archivePath).equals(archiveBefore)).toBe(true);
    expect(readZipArchive(readFileSync(archivePath)).map((entry) => entry.name)).toEqual([
      'Home.md'
    ]);
  });

  it('rejects invalid arguments and missing/invalid roots before serving', () => {
    const bad = spawnSync(process.execPath, [CLI], { encoding: 'utf8' });
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toContain('--notebook');
    const unknown = spawnSync(process.execPath, [CLI, '--bogus'], { encoding: 'utf8' });
    expect(unknown.status).not.toBe(0);
    expect(unknown.stderr).toContain('Unknown option');
    const brokenZip = join(tempDir('mcp-bad-zip'), 'Broken.zip');
    writeFileSync(brokenZip, 'not a zip');
    const badZip = spawnSync(process.execPath, [CLI, '--notebook', brokenZip], {
      encoding: 'utf8'
    });
    expect(badZip.status).not.toBe(0);
    expect(badZip.stderr).toContain('Invalid ZIP notebook');
  });
});

describe('MCP stdio server integration', () => {
  it.skipIf(process.platform !== 'linux')(
    'runs the MCP launcher and stdio handshake from an unpacked release layout',
    () => {
      const base = tempDir('mcp-release');
      const electron = join(base, 'electron-dist');
      mkdirSync(join(electron, 'resources'), { recursive: true });
      writeFileSync(join(electron, 'electron'), '#!/bin/sh\nexit 0\n');
      chmodSync(join(electron, 'electron'), 0o755);
      writeFileSync(join(electron, 'resources', 'default_app.asar'), 'default');
      const dist = join(base, 'dist');
      execFileSync(
        'bash',
        ['scripts/release/linux/package-release.sh', '--arch', 'x86_64', '--output', dist],
        {
          cwd: ROOT,
          stdio: 'ignore',
          env: {
            ...process.env,
            CARTAPACIO_SKIP_BUILD: '1',
            CARTAPACIO_OUT_DIR: join(ROOT, 'out'),
            CARTAPACIO_ELECTRON_DIST: electron
          }
        }
      );
      execFileSync('tar', ['-xzf', join(dist, 'cartapacio-linux-x86_64.tar.gz'), '-C', base]);
      const releaseDir = join(base, 'cartapacio-linux-x86_64');
      const launcher = join(releaseDir, 'cartapacio-mcp');
      const notebook = join(base, 'Notebook');
      mkdirSync(notebook);
      writeFileSync(join(notebook, 'Welcome.md'), note('Welcome'));
      const env: Record<string, string> = {};
      for (const [key, value] of Object.entries(process.env)) {
        if (value !== undefined) env[key] = value;
      }
      Object.assign(env, {
        XDG_CONFIG_HOME: join(base, 'xdg-config'),
        XDG_STATE_HOME: join(base, 'xdg-state'),
        XDG_DATA_HOME: join(base, 'xdg-data'),
        XDG_CACHE_HOME: join(base, 'xdg-cache')
      });
      expect(execFileSync(launcher, ['--help'], { encoding: 'utf8', env })).toContain('--notebook');
      const input = [
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-11-25',
            capabilities: {},
            clientInfo: { name: 'release-probe', version: '1.0.0' }
          }
        }),
        JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
      ].join('\n');
      const probe = spawnSync(launcher, ['--notebook', notebook], {
        input: `${input}\n`,
        encoding: 'utf8',
        env,
        cwd: ROOT
      });
      expect(probe.status).toBe(0);
      const responses = probe.stdout
        .split(/\r?\n/u)
        .filter((line) => line.trim() !== '')
        .map((line) => JSON.parse(line) as { id?: number; result?: { tools?: unknown[] } });
      expect(responses.some((response) => response.id === 1)).toBe(true);
      expect(responses.find((response) => response.id === 2)?.result?.tools).toHaveLength(29);
    }
  );
  it('serves CRUD tools, resources, prompts, and safety rules over stdio', async () => {
    const base = tempDir();
    const first = join(base, 'First');
    const second = join(base, 'Second');
    mkdirSync(first);
    mkdirSync(second);
    writeFileSync(
      join(first, 'Welcome.md'),
      note('Welcome', '# Welcome\n\nHello MCP.\n\n- [ ] Task one\n')
    );
    writeFileSync(
      join(first, 'cartapacio.toml'),
      '# Keep this comment\ninitial_page = "Welcome.md"\nunknown_key = "preserve"\n'
    );
    writeFileSync(
      join(first, 'Other.md'),
      note('Other', '# Other\n\nLink to [Welcome](Welcome.md).\n')
    );
    mkdirSync(join(first, 'Pending'));
    writeFileSync(join(first, 'Pending', 'Child.md'), note('Child', '# Child\n'));
    writeFileSync(join(second, 'Second.md'), note('Second', '# Second\n'));
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined) env[key] = value;
    }
    Object.assign(env, {
      HOME: base,
      USERPROFILE: base,
      APPDATA: join(base, 'appdata'),
      LOCALAPPDATA: join(base, 'localappdata'),
      XDG_CONFIG_HOME: join(base, 'xdg-config'),
      XDG_STATE_HOME: join(base, 'xdg-state'),
      XDG_DATA_HOME: join(base, 'xdg-data'),
      XDG_CACHE_HOME: join(base, 'xdg-cache')
    });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [CLI, '--notebook', first, '--notebook', second],
      env,
      cwd: ROOT
    });
    const client = new Client({ name: 'vitest-mcp', version: '1.0.0' });
    await client.connect(transport);
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args });
      if (result.isError) {
        return { error: parseResult(result).error ?? parseResult(result) };
      }
      return parseResult(result);
    };
    try {
      const listed = await client.listTools();
      expect(listed.tools).toHaveLength(29);
      expect(listed.tools.map((tool) => tool.name)).toContain('update_notebook_config');
      expect(await client.listResources()).toBeTruthy();
      expect((await client.listResourceTemplates()).resourceTemplates).toHaveLength(2);
      const promptList = await client.listPrompts();
      expect(promptList.prompts.map((prompt) => prompt.name)).toEqual([
        'review_pending_tasks',
        'summarize_page',
        'organize_notebook',
        'review_productivity'
      ]);

      const notebooks = (await call('list_notebooks')).notebooks as {
        workspaceId: string;
        root: string;
      }[];
      expect(notebooks).toHaveLength(2);
      const firstId = notebooks.find((entry) => entry.root === first)!.workspaceId;
      const secondId = notebooks.find((entry) => entry.root === second)!.workspaceId;
      expect(firstId).not.toBe(secondId);
      const pages = (await call('list_pages', { workspaceId: firstId })).pages as {
        path: string;
        title: string;
      }[];
      expect(pages.map((page) => page.path)).toEqual(expect.arrayContaining(['Welcome', 'Other']));
      const read = await call('read_page', { workspaceId: firstId, path: 'Welcome' });
      expect(read.body).toContain('Hello MCP.');
      expect(typeof read.contentHash).toBe('string');

      const search = (await call('search_pages', { workspaceId: firstId, query: 'hello' }))
        .results as { title: string }[];
      expect(search[0]?.title).toBe('Welcome');
      const classified = await call('classify_link', {
        workspaceId: firstId,
        path: 'Other',
        destinations: ['Welcome.md', '../escape.md']
      });
      expect(Object.keys(classified.results as object)).toHaveLength(2);

      const pendingRead = await call('read_page', { workspaceId: firstId, path: 'Pending' });
      expect(pendingRead.pending).toBe(true);
      expect(pendingRead.contentHash).toBeNull();
      const materialized = await call('update_page', {
        workspaceId: firstId,
        path: 'Pending',
        expectedHash: '',
        title: 'Pending',
        body: '# Pending\n\nMaterialized by MCP.\n'
      });
      expect(materialized.body).toContain('Materialized by MCP.');
      expect(existsSync(join(first, 'Pending.md'))).toBe(true);

      const created = await call('create_page', {
        workspaceId: firstId,
        title: 'MCP Page',
        body: 'Created by MCP.\n\n- [ ] New task'
      });
      const createdPath = String(created.path);
      expect(existsSync(join(first, `${createdPath}.md`))).toBe(true);
      expect(String(created.body)).toContain('Created by MCP.');
      const updated = await call('update_page', {
        workspaceId: firstId,
        path: createdPath,
        expectedHash: String(created.contentHash),
        body: '# MCP Page\n\nUpdated by MCP.\n\n- [ ] New task\n'
      });
      expect(updated.body).toContain('Updated by MCP.');
      const stale = await call('update_page', {
        workspaceId: firstId,
        path: createdPath,
        expectedHash: String(created.contentHash),
        body: 'stale overwrite'
      });
      expect(String(stale.error)).toContain('conflict');
      expect(readFileSync(join(first, `${createdPath}.md`), 'utf8')).toContain('Updated by MCP.');
      expect(String(readFileSync(join(first, `${createdPath}.md`), 'utf8'))).not.toContain(
        'stale overwrite'
      );

      const renamed = await call('rename_page', {
        workspaceId: firstId,
        path: createdPath,
        newTitle: 'MCP Renamed'
      });
      const renamedPath = String(renamed.path);
      expect(existsSync(join(first, `${renamedPath}.md`))).toBe(true);
      const moved = await call('move_page', {
        workspaceId: firstId,
        path: renamedPath,
        newParentPath: 'Other'
      });
      const movedPath = String(moved.path);
      expect(movedPath).toBe('Other/mcp-renamed');
      expect(existsSync(join(first, 'Other', 'mcp-renamed.md'))).toBe(true);

      const props = await call('get_page_properties', { workspaceId: firstId, path: 'Welcome' });
      expect(props.displayTitle).toBe('Welcome');
      const tagged = await call('set_page_tags', {
        workspaceId: firstId,
        path: 'Welcome',
        tags: ['mcp', 'demo']
      });
      expect((tagged.properties as { tags: string[] }).tags).toEqual(['mcp', 'demo']);

      const tasks = await call('list_pending_tasks', { workspaceId: firstId });
      const taskList = tasks.tasks as {
        noteRelativePath: string;
        markerStart: number;
        markerEnd: number;
      }[];
      expect(taskList.length).toBeGreaterThanOrEqual(2);
      const task = taskList.find((item) => item.noteRelativePath === 'Welcome.md')!;
      expect(
        await call('complete_task', {
          workspaceId: firstId,
          notePath: task.noteRelativePath,
          markerStart: task.markerStart,
          markerEnd: task.markerEnd
        })
      ).toEqual({ ok: true });
      expect(readFileSync(join(first, 'Welcome.md'), 'utf8')).toContain('- [x] Task one');

      const journal = await call('open_journal', {
        workspaceId: firstId,
        year: 2026,
        month: 12,
        day: 27
      });
      expect(String(journal.path)).toBe('Journal/2026/12/2026-12-27.md');
      expect(existsSync(join(first, String(journal.path)))).toBe(true);
      const calendar = await call('journal_calendar', {
        workspaceId: firstId,
        year: 2026,
        month: 12
      });
      expect(calendar.days).toContain('2026-12-27');

      const added = await call('add_resource', {
        workspaceId: firstId,
        path: 'Welcome',
        name: 'note.txt',
        text: 'resource text'
      });
      expect((added.resources as { name: string }[]).some((item) => item.name === 'note.txt')).toBe(
        true
      );
      expect(existsSync(join(first, 'Welcome', 'note.txt'))).toBe(true);
      const binary = await call('add_resource', {
        workspaceId: firstId,
        path: 'Welcome',
        name: 'asset.bin',
        base64: Buffer.from('binary-data').toString('base64')
      });
      expect(
        (binary.resources as { name: string }[]).some((item) => item.name === 'asset.bin')
      ).toBe(true);
      expect(readFileSync(join(first, 'Welcome', 'asset.bin'), 'utf8')).toBe('binary-data');
      expect(
        String(
          (
            await call('add_resource', {
              workspaceId: firstId,
              path: 'Welcome',
              name: 'x.txt',
              text: 'a',
              base64: 'YQ=='
            })
          ).error
        )
      ).toContain('invalid-arguments');
      const renamedResource = await call('rename_resource', {
        workspaceId: firstId,
        path: 'Welcome',
        relativePath: 'note.txt',
        newName: 'renamed.txt'
      });
      expect(
        (renamedResource.resources as { name: string }[]).some(
          (item) => item.name === 'renamed.txt'
        )
      ).toBe(true);
      const deletedResource = await call('delete_resource', {
        workspaceId: firstId,
        path: 'Welcome',
        relativePath: 'renamed.txt'
      });
      expect(existsSync(join(first, 'Welcome', 'renamed.txt'))).toBe(false);

      const trashAfterResource = (await call('list_trash', { workspaceId: firstId })).entries as {
        id: string;
        notebookRoot: string;
      }[];
      expect(trashAfterResource.every((entry) => entry.notebookRoot === first)).toBe(true);
      expect(
        await call('restore_trash_entry', {
          workspaceId: firstId,
          id: String(deletedResource.id)
        })
      ).toEqual({ workspaceId: firstId, restored: true });
      expect(existsSync(join(first, 'Welcome', 'renamed.txt'))).toBe(true);

      const beforeConfig = readFileSync(join(first, 'cartapacio.toml'), 'utf8');
      const config = await call('get_notebook_config', { workspaceId: firstId });
      expect((config.config as { initialPage: string }).initialPage).toBe('Welcome.md');
      const changed = await call('update_notebook_config', {
        workspaceId: firstId,
        edit: { kind: 'add-ignored-folder', path: 'Archive' }
      });
      expect(changed.changed).toBe(true);
      const afterConfig = readFileSync(join(first, 'cartapacio.toml'), 'utf8');
      expect(afterConfig).toContain('# Keep this comment');
      expect(afterConfig).toContain('unknown_key');
      expect(afterConfig).toContain('Archive');
      expect(beforeConfig).not.toContain('Archive');

      const deletedPage = await call('delete_page', {
        workspaceId: firstId,
        path: movedPath
      });
      expect(existsSync(join(first, 'Other', 'mcp-renamed.md'))).toBe(false);
      const trash = (await call('list_trash', { workspaceId: firstId })).entries as {
        id: string;
      }[];
      expect(trash.some((entry) => entry.id === deletedPage.trashId)).toBe(true);
      const unconfirmed = await call('delete_trash_entry', {
        workspaceId: firstId,
        id: String(deletedPage.trashId),
        confirm: false
      });
      expect(String(unconfirmed.error)).toContain('confirmation-required');
      expect(
        await call('delete_trash_entry', {
          workspaceId: firstId,
          id: String(deletedPage.trashId),
          confirm: true
        })
      ).toEqual({ ok: true });
      expect(
        await call('restore_trash_entry', { workspaceId: firstId, id: String(deletedPage.trashId) })
      ).toHaveProperty('error');
      expect(await call('empty_trash', { workspaceId: firstId, confirm: false })).toHaveProperty(
        'error'
      );
      expect(await call('empty_trash', { workspaceId: firstId, confirm: true })).toEqual({
        ok: true
      });

      const resources = await client.listResources();
      const pageResource = resources.resources.find((resource) =>
        resource.uri.startsWith(`cartapacio://${firstId}/`)
      );
      expect(pageResource).toBeTruthy();
      const resourceData = await client.readResource({ uri: pageResource!.uri });
      expect(String((resourceData.contents[0] as { text?: string }).text)).toContain('"body"');
      const notebookData = await client.readResource({ uri: `cartapacio://${firstId}` });
      expect(String((notebookData.contents[0] as { text?: string }).text)).toContain('First');
      await expect(
        client.readResource({ uri: `cartapacio://${firstId}/Missing` })
      ).rejects.toThrow();
      await expect(client.readResource({ uri: 'cartapacio://unknown/x' })).rejects.toThrow();

      const prompt = await client.getPrompt({
        name: 'summarize_page',
        arguments: { workspaceId: firstId, path: 'Welcome', language: 'Spanish' }
      });
      expect(prompt.messages[0]?.content).toEqual(
        expect.objectContaining({
          type: 'text',
          text: expect.stringContaining('Respond in Spanish')
        })
      );
      await expect(
        client.getPrompt({ name: 'summarize_page', arguments: { workspaceId: firstId } })
      ).rejects.toThrow();
      await expect(client.getPrompt({ name: 'unknown-prompt', arguments: {} })).rejects.toThrow();
      const beforeProductivityPrompt = readFileSync(join(first, 'Welcome.md'), 'utf8');
      await expect(
        client.getPrompt({
          name: 'review_productivity',
          arguments: { workspaceId: 'ws_unknown' }
        })
      ).rejects.toThrow(/unauthorized-workspace/);
      expect(readFileSync(join(first, 'Welcome.md'), 'utf8')).toBe(beforeProductivityPrompt);

      const escaped = await call('read_page', {
        workspaceId: firstId,
        path: '../Second/Second.md'
      });
      expect(String(escaped.error)).toContain('invalid-path');
      const unauthorized = await call('list_pages', { workspaceId: 'ws_unknown' });
      expect(String(unauthorized.error)).toContain('unauthorized');
      const secondPages = (await call('list_pages', { workspaceId: secondId })).pages as {
        path: string;
      }[];
      expect(secondPages.map((page) => page.path)).toEqual(['Second']);

      expect(existsSync(join(base, 'xdg-state', 'cartapacio', 'state.conf'))).toBe(false);
    } finally {
      await client.close();
    }
  });
});
