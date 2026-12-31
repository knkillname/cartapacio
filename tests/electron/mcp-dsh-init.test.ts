import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { CLI_HELP, parseCliArgs } from '../../src/mcp/cli.js';
import {
  CARTAPACIO_DSH_SERVER_ID,
  CARTAPACIO_DSH_SERVER_NAME,
  CARTAPACIO_DSH_SERVER_PLUGIN,
  DSH_FLATPAK_APP_ID,
  createFlatpakAdapter,
  discoverDshTargets,
  flatpakPathAllowed,
  formatDshInitSummary,
  parseFlatpakFilesystems,
  runDshInit,
  upsertCartapacioServerRow,
  writeFileAtomicallyIfChanged,
  type CartapacioServerRow,
  type FlatpakAdapter
} from '../../src/mcp/dsh-init.js';
import { encodeZipEntry, writeZipArchive } from '../../src/electron/main/adapters/zip-codec.js';
import { validateNotebookRoot } from '../../src/mcp/roots.js';

const NOW = '2026-12-30T00:00:00+00:00';
const temps: string[] = [];

function tempDir(label = 'dsh-init'): string {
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

function makeFolderNotebook(base: string, name = 'Notebook'): string {
  const root = join(base, name);
  mkdirSync(root);
  writeFileSync(join(root, 'Home.md'), note('Home', '# Home\n\nFolder body.\n'));
  return root;
}

function makeZipNotebook(base: string, name = 'Archive.zip'): string {
  const path = join(base, name);
  writeFileSync(
    path,
    writeZipArchive([
      encodeZipEntry('Home.md', new TextEncoder().encode(note('Home', '# Home\n\nZIP body.\n')))
    ])
  );
  return path;
}

function makeBundle(base: string, label = 'mcp-bundle'): string {
  const chunks = join(base, 'chunks');
  mkdirSync(chunks, { recursive: true });
  writeFileSync(join(chunks, 'nested.js'), 'export const nested = 42;\n');
  writeFileSync(
    join(chunks, 'helper.js'),
    `import { nested } from './nested.js';\nexport const marker = nested;\n`
  );
  const path = join(base, `${label}.mjs`);
  writeFileSync(
    path,
    `#!/usr/bin/env node\nimport { marker } from './chunks/helper.js';\n// ${label} bundled server \${marker}\n`
  );
  return realpathSync(path);
}

function makeProfilePatch(
  base: string,
  options: { home?: string; profile?: string; content?: string } = {}
): string {
  const home = options.home ?? join(base, '.dsh');
  const profile = options.profile ?? 'web';
  const profileDir = join(home, 'profiles', profile);
  mkdirSync(profileDir, { recursive: true });
  const patchPath = join(profileDir, 'cordis.patch.yml');
  writeFileSync(
    patchPath,
    options.content ??
      `# profile comment\n- id: ui-chat\n  name: "@deepseek-ai/dsh-client-ui-chat"\n  config:\n    transcriptView: standard\n`
  );
  return patchPath;
}

function flatpakHomeFor(base: string): string {
  return join(base, '.var', 'app', DSH_FLATPAK_APP_ID, 'data', 'dsh');
}

function makeFlatpakProfile(base: string, profile = 'desktop'): string {
  return makeProfilePatch(base, {
    home: flatpakHomeFor(base),
    profile,
    content: `# flatpak comment\n- id: ui-settings\n  name: "@deepseek-ai/dsh-client-ui-settings"\n  config:\n    enabled: true\n`
  });
}

class FakeFlatpak implements FlatpakAdapter {
  readonly granted = new Set<string>();
  readonly grants: string[] = [];
  failOnGrant: string | null = null;
  installed = false;

  isAppInstalled(): boolean {
    return this.installed;
  }

  hasFilesystem(path: string): boolean {
    return this.granted.has(path);
  }

  grantFilesystem(path: string): void {
    if (this.failOnGrant === path) {
      throw new Error(`fake flatpak failure for ${path}`);
    }
    this.granted.add(path);
    this.grants.push(path);
  }
}

function serverRowsIn(yamlSource: string): Record<string, unknown>[] {
  const parsed = parseYaml(yamlSource) as unknown[];
  const rows: Record<string, unknown>[] = [];
  for (const entry of parsed) {
    if (typeof entry !== 'object' || entry === null) continue;
    const record = entry as Record<string, unknown>;
    if (record.id === CARTAPACIO_DSH_SERVER_ID) rows.push(record);
    const insert = record.insert;
    if (Array.isArray(insert)) {
      for (const nested of insert) {
        if (
          typeof nested === 'object' &&
          nested !== null &&
          (nested as Record<string, unknown>).id === CARTAPACIO_DSH_SERVER_ID
        ) {
          rows.push(nested as Record<string, unknown>);
        }
      }
    }
  }
  return rows;
}

describe('MCP CLI initialization options', () => {
  it('parses --init dsh forms and documents the command in help', () => {
    expect(parseCliArgs(['--init', 'dsh', '--notebook', '/n'])).toMatchObject({
      initClient: 'dsh',
      notebooks: ['/n']
    });
    expect(parseCliArgs(['--init=dsh', '--notebook=/n'])).toMatchObject({
      initClient: 'dsh',
      notebooks: ['/n']
    });
    expect(CLI_HELP).toContain('--init dsh');
  });

  it('rejects missing, duplicate, unknown, and conflicting initialization options', () => {
    expect(() => parseCliArgs(['--init'])).toThrow(/requires a client name/);
    expect(() => parseCliArgs(['--init='])).toThrow(/requires a client name/);
    expect(() => parseCliArgs(['--init', 'other'])).toThrow(/Unsupported --init client/);
    expect(() => parseCliArgs(['--init=dsh', '--init=dsh'])).toThrow(/only be specified once/);
    for (const flag of ['--help', '--version', '--print-openmcp']) {
      expect(() => parseCliArgs(['--init', 'dsh', flag])).toThrow(/cannot be combined/);
    }
  });
});

describe('DSH initialization discovery and root validation', () => {
  it('discovers native DSH_HOME or ~/.dsh profiles plus the Flatpak desktop home', () => {
    const base = tempDir();
    const defaultNativePatch = makeProfilePatch(base);
    const nativeHome = join(base, 'custom-dsh');
    const nativePatch = makeProfilePatch(base, { home: nativeHome, profile: 'work' });
    const flatpakPatch = makeFlatpakProfile(base, 'desktop');
    const discovered = discoverDshTargets({ env: { DSH_HOME: nativeHome }, homeDir: base });
    expect(discovered.targets.map((target) => target.patchPath)).toEqual([
      nativePatch,
      flatpakPatch
    ]);
    expect(discovered.targets.map((target) => target.kind)).toEqual(['native', 'flatpak']);

    const fallback = discoverDshTargets({ env: {}, homeDir: base });
    expect(fallback.targets.map((target) => target.patchPath)).toEqual([
      defaultNativePatch,
      flatpakPatch
    ]);
    expect(fallback.targets.map((target) => target.kind)).toEqual(['native', 'flatpak']);

    const empty = discoverDshTargets({ env: {}, homeDir: tempDir('empty-dsh') });
    expect(empty.targets).toEqual([]);
    expect(empty.searchedHomes[0]).toContain('.dsh');
  });

  it('reuses canonical notebook root validation for folders and .zip notebooks', () => {
    const base = tempDir();
    const folder = makeFolderNotebook(base);
    const archive = makeZipNotebook(base);
    expect(validateNotebookRoot(folder)).toMatchObject({ canonical: folder, kind: 'folder' });
    expect(validateNotebookRoot(archive)).toMatchObject({ canonical: archive, kind: 'archive' });
    const hidden = join(base, '.hidden');
    mkdirSync(hidden);
    writeFileSync(join(hidden, 'Page.md'), note('Page'));
    expect(() => validateNotebookRoot(hidden)).toThrow(/cannot be hidden/);
    expect(() => validateNotebookRoot(join(base, 'missing'))).toThrow(/does not exist/);
  });

  it('rejects invalid roots and missing profiles before writing anything', () => {
    const base = tempDir();
    const patch = makeProfilePatch(base);
    const before = readFileSync(patch, 'utf8');
    const bundle = makeBundle(base);
    const flatpak = new FakeFlatpak();
    const root = makeFolderNotebook(base);
    expect(() =>
      runDshInit({
        client: 'dsh',
        notebooks: [],
        homeDir: base,
        env: {},
        bundlePath: bundle,
        flatpak
      })
    ).toThrow(/At least one --notebook/);
    expect(() =>
      runDshInit({
        client: 'dsh',
        notebooks: [root, root],
        homeDir: base,
        env: {},
        bundlePath: bundle,
        flatpak
      })
    ).toThrow(/already authorized/);
    expect(() =>
      runDshInit({
        client: 'dsh',
        notebooks: [join(base, 'missing')],
        homeDir: base,
        env: {},
        bundlePath: bundle,
        flatpak
      })
    ).toThrow(/does not exist/);
    expect(readFileSync(patch, 'utf8')).toBe(before);

    const emptyBase = tempDir('no-profile');
    expect(() =>
      runDshInit({
        client: 'dsh',
        notebooks: [makeFolderNotebook(emptyBase)],
        homeDir: emptyBase,
        env: {},
        bundlePath: makeBundle(emptyBase),
        flatpak: new FakeFlatpak()
      })
    ).toThrow(/No DeepSeek Harness installation found/);
  });
});

describe('DSH profile patch upsert', () => {
  const row: CartapacioServerRow = {
    id: CARTAPACIO_DSH_SERVER_ID,
    name: CARTAPACIO_DSH_SERVER_PLUGIN,
    config: {
      serverName: CARTAPACIO_DSH_SERVER_NAME,
      transport: 'stdio',
      command: '/usr/bin/node',
      args: ['/bundle/mcp.js', '--notebook', '/notes']
    }
  };

  it('preserves comments, quoting, and unrelated entries while appending a row', () => {
    const source = `# top comment\n- id: ui-chat\n  name: "@deepseek-ai/dsh-client-ui-chat"\n  config:\n    transcriptView: standard # inline comment\n`;
    const updated = upsertCartapacioServerRow(source, row);
    expect(updated).toContain('# top comment');
    expect(updated).toContain('# inline comment');
    expect(updated).toContain('"@deepseek-ai/dsh-client-ui-chat"');
    expect(serverRowsIn(updated)).toHaveLength(1);
    expect(serverRowsIn(updated)[0]).toEqual(row);
    expect(upsertCartapacioServerRow(updated, row)).toBe(updated);
  });

  it('updates an existing row in place and preserves sibling fields such as disabled', () => {
    const source = `# keep me\n- id: mcp-server-cartapacio\n  name: old-plugin\n  disabled: true\n  config:\n    serverName: old\n- id: mcp-server-other\n  name: other\n`;
    const updated = upsertCartapacioServerRow(source, row);
    expect(updated).toContain('# keep me');
    const parsed = parseYaml(updated) as Record<string, unknown>[];
    const matches = parsed.filter((entry) => entry.id === CARTAPACIO_DSH_SERVER_ID);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ disabled: true, name: CARTAPACIO_DSH_SERVER_PLUGIN });
    expect(matches[0]?.config).toEqual(row.config);
    expect(parsed.some((entry) => entry.id === 'mcp-server-other')).toBe(true);
  });

  it('handles empty or comment-only patches and rejects malformed or ambiguous patches', () => {
    const empty = upsertCartapacioServerRow('', row);
    expect(serverRowsIn(empty)).toHaveLength(1);
    const commentOnly = upsertCartapacioServerRow('# just a comment\n', row);
    expect(commentOnly).toContain('# just a comment');
    expect(serverRowsIn(commentOnly)).toHaveLength(1);
    expect(() => upsertCartapacioServerRow('not: [valid', row)).toThrow(/invalid YAML/);
    expect(() => upsertCartapacioServerRow('id: single\n', row)).toThrow(
      /expected a top-level YAML sequence/
    );
    const duplicate = `- id: mcp-server-cartapacio\n  name: a\n- insert:\n    - id: mcp-server-cartapacio\n      name: b\n`;
    expect(() => upsertCartapacioServerRow(duplicate, row)).toThrow(/multiple/);
  });
});

describe('DSH initialization apply flow', () => {
  it('updates native and Flatpak profiles with the correct launch rows and narrow grants', () => {
    const base = tempDir();
    const folder = makeFolderNotebook(base);
    const archive = makeZipNotebook(base);
    const nativePatch = makeProfilePatch(base);
    const flatpakPatch = makeFlatpakProfile(base);
    const bundle = makeBundle(base);
    const flatpak = new FakeFlatpak();
    const folderBefore = readFileSync(join(folder, 'Home.md'));
    const archiveBefore = readFileSync(archive);

    const summary = runDshInit({
      client: 'dsh',
      notebooks: [folder, archive],
      homeDir: base,
      env: {},
      execPath: '/custom/node',
      bundlePath: bundle,
      flatpak
    });

    expect(summary.profiles).toEqual([
      { path: nativePatch, changed: true },
      { path: flatpakPatch, changed: true }
    ]);
    expect(summary.grantedPaths).toEqual([folder, archive]);
    expect(summary.restartRequired).toBe(true);
    expect(flatpak.grants).toEqual([folder, archive]);

    const nativeUpdated = readFileSync(nativePatch, 'utf8');
    expect(nativeUpdated).toContain('# profile comment');
    expect(nativeUpdated).toContain('@deepseek-ai/dsh-client-ui-chat');
    const nativeRows = serverRowsIn(nativeUpdated);
    expect(nativeRows).toHaveLength(1);
    expect(nativeRows[0]).toEqual({
      id: CARTAPACIO_DSH_SERVER_ID,
      name: CARTAPACIO_DSH_SERVER_PLUGIN,
      config: {
        serverName: CARTAPACIO_DSH_SERVER_NAME,
        transport: 'stdio',
        command: '/custom/node',
        args: [bundle, '--notebook', folder, '--notebook', archive]
      }
    });

    const copiedPath = join(flatpakHomeFor(base), 'mcp', 'cartapacio-mcp.mjs');
    const copiedChunks = join(flatpakHomeFor(base), 'mcp', 'chunks');
    expect(summary.copiedBundles).toEqual([
      copiedPath,
      join(copiedChunks, 'helper.js'),
      join(copiedChunks, 'nested.js')
    ]);
    expect(readFileSync(copiedPath, 'utf8')).toBe(readFileSync(bundle, 'utf8'));
    expect(readFileSync(join(copiedChunks, 'helper.js'), 'utf8')).toContain('./nested.js');
    expect(readFileSync(join(copiedChunks, 'nested.js'), 'utf8')).toBe(
      'export const nested = 42;\n'
    );
    const flatpakUpdated = readFileSync(flatpakPatch, 'utf8');
    expect(flatpakUpdated).toContain('# flatpak comment');
    const flatpakRows = serverRowsIn(flatpakUpdated);
    expect(flatpakRows).toHaveLength(1);
    expect(flatpakRows[0]).toEqual({
      id: CARTAPACIO_DSH_SERVER_ID,
      name: CARTAPACIO_DSH_SERVER_PLUGIN,
      config: {
        serverName: CARTAPACIO_DSH_SERVER_NAME,
        transport: 'stdio',
        command: '/app/main/deepseek-harness',
        args: [copiedPath, '--notebook', folder, '--notebook', archive],
        env: { ELECTRON_RUN_AS_NODE: '1' }
      }
    });

    expect(readFileSync(join(folder, 'Home.md'))).toEqual(folderBefore);
    expect(readFileSync(archive)).toEqual(archiveBefore);
    expect(existsSync(join(folder, '.cartapacio'))).toBe(false);
    expect(existsSync(join(dirname(archive), '.Archive.zip.cartapacio-lock'))).toBe(false);
    const rendered = formatDshInitSummary(summary);
    expect(rendered).toContain('updated');
    expect(rendered).toContain('Copied MCP bundle');
    expect(rendered).toContain(`Granted Flatpak filesystem access: ${folder}`);
    expect(rendered).toContain('Restart DeepSeek Harness');
  });

  it('stays idempotent across reruns and skips already-granted paths and unchanged copies', () => {
    const base = tempDir();
    const folder = makeFolderNotebook(base);
    const nativePatch = makeProfilePatch(base);
    const flatpakPatch = makeFlatpakProfile(base);
    const bundle = makeBundle(base);
    const flatpak = new FakeFlatpak();
    const options = {
      client: 'dsh',
      notebooks: [folder],
      homeDir: base,
      env: {},
      bundlePath: bundle,
      flatpak
    };
    const first = runDshInit(options);
    expect(first.restartRequired).toBe(true);
    const firstNative = readFileSync(nativePatch, 'utf8');
    const firstFlatpak = readFileSync(flatpakPatch, 'utf8');
    const firstCopy = readFileSync(join(flatpakHomeFor(base), 'mcp', 'cartapacio-mcp.mjs'));
    const second = runDshInit(options);
    expect(second.profiles).toEqual([
      { path: nativePatch, changed: false },
      { path: flatpakPatch, changed: false }
    ]);
    expect(second.grantedPaths).toEqual([]);
    expect(second.copiedBundles).toEqual([]);
    expect(second.restartRequired).toBe(false);
    expect(flatpak.grants).toEqual([folder]);
    expect(readFileSync(nativePatch, 'utf8')).toBe(firstNative);
    expect(readFileSync(flatpakPatch, 'utf8')).toBe(firstFlatpak);
    expect(readFileSync(join(flatpakHomeFor(base), 'mcp', 'cartapacio-mcp.mjs'))).toEqual(
      firstCopy
    );
    expect(serverRowsIn(firstNative)).toHaveLength(1);
    expect(serverRowsIn(firstFlatpak)).toHaveLength(1);
    expect(formatDshInitSummary(second)).toContain('already up to date');
  });

  it('prevents partial profile writes when any profile patch is malformed', () => {
    const base = tempDir();
    const folder = makeFolderNotebook(base);
    const nativePatch = makeProfilePatch(base);
    const nativeBefore = readFileSync(nativePatch, 'utf8');
    const flatpakPatch = makeFlatpakProfile(base);
    writeFileSync(flatpakPatch, 'not: [valid');
    const bundle = makeBundle(base);
    const flatpak = new FakeFlatpak();
    expect(() =>
      runDshInit({
        client: 'dsh',
        notebooks: [folder],
        homeDir: base,
        env: {},
        bundlePath: bundle,
        flatpak
      })
    ).toThrow(/invalid YAML/);
    expect(readFileSync(nativePatch, 'utf8')).toBe(nativeBefore);
    expect(readFileSync(flatpakPatch, 'utf8')).toBe('not: [valid');
    expect(flatpak.grants).toEqual([]);
    expect(existsSync(join(flatpakHomeFor(base), 'mcp', 'cartapacio-mcp.mjs'))).toBe(false);
  });

  it('aborts before profile writes and bundle copies when a Flatpak grant fails', () => {
    const base = tempDir();
    const folder = makeFolderNotebook(base);
    const flatpakPatch = makeFlatpakProfile(base);
    const flatpakBefore = readFileSync(flatpakPatch, 'utf8');
    const flatpak = new FakeFlatpak();
    flatpak.failOnGrant = folder;
    expect(() =>
      runDshInit({
        client: 'dsh',
        notebooks: [folder],
        homeDir: base,
        env: {},
        bundlePath: makeBundle(base),
        flatpak
      })
    ).toThrow(/fake flatpak failure/);
    expect(readFileSync(flatpakPatch, 'utf8')).toBe(flatpakBefore);
    expect(existsSync(join(flatpakHomeFor(base), 'mcp', 'cartapacio-mcp.mjs'))).toBe(false);
  });

  it('creates the Flatpak desktop profile automatically when DSH is installed but never opened', () => {
    const base = tempDir();
    const folder = makeFolderNotebook(base);
    const bundle = makeBundle(base);
    const flatpak = new FakeFlatpak();
    flatpak.installed = true;
    const summary = runDshInit({
      client: 'dsh',
      notebooks: [folder],
      homeDir: base,
      env: {},
      bundlePath: bundle,
      flatpak
    });
    const patchPath = join(flatpakHomeFor(base), 'profiles', 'desktop', 'cordis.patch.yml');
    expect(summary.profiles).toEqual([{ path: patchPath, changed: true }]);
    expect(summary.createdFlatpakProfile).toBe(true);
    expect(summary.restartRequired).toBe(false);
    expect(summary.grantedPaths).toEqual([folder]);
    expect(flatpak.grants).toEqual([folder]);
    expect(existsSync(patchPath)).toBe(true);
    const rows = serverRowsIn(readFileSync(patchPath, 'utf8'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: CARTAPACIO_DSH_SERVER_ID,
      name: CARTAPACIO_DSH_SERVER_PLUGIN,
      config: {
        serverName: CARTAPACIO_DSH_SERVER_NAME,
        transport: 'stdio',
        command: '/app/main/deepseek-harness',
        args: [join(flatpakHomeFor(base), 'mcp', 'cartapacio-mcp.mjs'), '--notebook', folder],
        env: { ELECTRON_RUN_AS_NODE: '1' }
      }
    });
    expect(existsSync(join(flatpakHomeFor(base), 'mcp', 'cartapacio-mcp.mjs'))).toBe(true);
    expect(existsSync(join(flatpakHomeFor(base), 'mcp', 'chunks', 'helper.js'))).toBe(true);
    const rendered = formatDshInitSummary(summary);
    expect(rendered).toContain('Start DeepSeek Harness and open a new session');
    expect(rendered).not.toContain('Restart DeepSeek Harness');
  });

  it('fails before writes when a relative bundle chunk is missing or escapes the build directory', () => {
    const base = tempDir();
    const folder = makeFolderNotebook(base);
    const flatpakPatch = makeFlatpakProfile(base);
    const flatpakBefore = readFileSync(flatpakPatch, 'utf8');
    const entry = join(base, 'broken.mjs');
    writeFileSync(entry, `import './chunks/missing.js';\n`);
    const flatpak = new FakeFlatpak();
    expect(() =>
      runDshInit({
        client: 'dsh',
        notebooks: [folder],
        homeDir: base,
        env: {},
        bundlePath: entry,
        flatpak
      })
    ).toThrow(/chunks[\\/]+missing\.js/);
    writeFileSync(entry, `import '../outside.js';\n`);
    expect(() =>
      runDshInit({
        client: 'dsh',
        notebooks: [folder],
        homeDir: base,
        env: {},
        bundlePath: entry,
        flatpak
      })
    ).toThrow(/escapes its build directory/);
    expect(readFileSync(flatpakPatch, 'utf8')).toBe(flatpakBefore);
    expect(flatpak.grants).toEqual([]);
    expect(existsSync(join(flatpakHomeFor(base), 'mcp', 'cartapacio-mcp.mjs'))).toBe(false);
  });
});

describe('DSH initialization file writing and Flatpak parsing', () => {
  it('writes atomically, preserves permissions, and skips unchanged content', () => {
    const base = tempDir();
    const file = join(base, 'patch.yml');
    writeFileSync(file, 'old\n');
    chmodSync(file, 0o600);
    expect(writeFileAtomicallyIfChanged(file, 'old\n')).toBe(false);
    expect(writeFileAtomicallyIfChanged(file, 'new\n')).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe('new\n');
    if (process.platform !== 'win32') {
      expect(statSync(file).mode & 0o777).toBe(0o600);
    }
  });

  it('keeps the previous file intact when an atomic write fails', () => {
    if (process.platform === 'win32') return;
    const base = tempDir();
    const dir = join(base, 'readonly');
    mkdirSync(dir);
    const file = join(dir, 'patch.yml');
    writeFileSync(file, 'old\n');
    chmodSync(dir, 0o500);
    try {
      expect(() => writeFileAtomicallyIfChanged(file, 'new\n')).toThrow(
        new RegExp(file.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'))
      );
      expect(readFileSync(file, 'utf8')).toBe('old\n');
    } finally {
      chmodSync(dir, 0o700);
    }
  });

  it('parses Flatpak filesystem overrides and evaluates direct, parent, home, host, and negative entries', () => {
    expect(parseFlatpakFilesystems('')).toEqual([]);
    expect(
      parseFlatpakFilesystems('[Context]\nshared=ipc;\nfilesystems=/notes;/data/other;\n')
    ).toEqual(['/notes', '/data/other']);
    expect(flatpakPathAllowed(['/notes'], '/notes', '/home/tester')).toBe(true);
    expect(flatpakPathAllowed(['/notes'], '/notes/Sub', '/home/tester')).toBe(true);
    expect(flatpakPathAllowed(['/data'], '/notes', '/home/tester')).toBe(false);
    expect(flatpakPathAllowed(['home'], '/home/tester/Notes', '/home/tester')).toBe(true);
    expect(flatpakPathAllowed(['host'], '/srv/Notes', '/home/tester')).toBe(true);
    expect(flatpakPathAllowed(['!host'], '/srv/Notes', '/home/tester')).toBe(false);
    expect(flatpakPathAllowed(['/srv/Notes', '!/srv/Notes'], '/srv/Notes', '/home/tester')).toBe(
      false
    );
  });

  it('runs the Flatpak override fixture to inspect and grant a root on Linux', () => {
    if (process.platform !== 'linux') return;
    const base = tempDir();
    const bin = join(base, 'bin');
    mkdirSync(bin);
    const state = join(base, 'override-state');
    const flatpak = join(bin, 'flatpak');
    writeFileSync(
      flatpak,
      `#!/bin/sh\n` +
        `state="${state}"\n` +
        `if [ "$1" = "info" ] && [ "$2" = "${DSH_FLATPAK_APP_ID}" ]; then exit 0; fi\n` +
        `if [ "$1" = "override" ] && [ "$2" = "--user" ] && [ "$3" = "--show" ] && [ "$4" = "${DSH_FLATPAK_APP_ID}" ]; then\n` +
        `  if [ -f "$state" ]; then printf '[Context]\\n'; cat "$state"; fi\n` +
        `  exit 0\n` +
        `fi\n` +
        `if [ "$1" = "override" ] && [ "$2" = "--user" ] && [ "$4" = "${DSH_FLATPAK_APP_ID}" ]; then\n` +
        `  case "$3" in\n` +
        `    --filesystem=*) entry=\${3#--filesystem=}; printf 'filesystems=%s;\\n' "$entry" > "$state"; exit 0 ;;\n` +
        `  esac\n` +
        `fi\n` +
        `echo "unexpected flatpak args: $*" >&2\nexit 1\n`,
      { mode: 0o755 }
    );
    chmodSync(flatpak, 0o755);
    const root = makeFolderNotebook(base);
    const adapter = createFlatpakAdapter({
      HOME: base,
      PATH: `${bin}:${process.env.PATH ?? ''}`
    });
    expect(adapter.isAppInstalled()).toBe(true);
    expect(adapter.hasFilesystem(root)).toBe(false);
    adapter.grantFilesystem(root);
    expect(adapter.hasFilesystem(root)).toBe(true);
  });
});
