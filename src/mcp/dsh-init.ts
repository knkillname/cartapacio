/** One-command DeepSeek Harness configuration for the local Cartapacio MCP server. */

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { isMap, isSeq, parseDocument, type Document, type YAMLMap, type YAMLSeq } from 'yaml';
import { McpError } from './errors.js';
import { validateNotebookRoot } from './roots.js';

/** DeepSeek Harness Flatpak application id. */
export const DSH_FLATPAK_APP_ID = 'com.deepseek.harness';
/** Row id written into every configured DSH profile patch. */
export const CARTAPACIO_DSH_SERVER_ID = 'mcp-server-cartapacio';
/** DSH plugin name for a standalone MCP server row. */
export const CARTAPACIO_DSH_SERVER_PLUGIN = '@deepseek-ai/dsh-mcp-manager/server';
/** MCP server namespace exposed to DSH tools. */
export const CARTAPACIO_DSH_SERVER_NAME = 'cartapacio';

const DSH_PLATFORM_RUNTIME = '/app/main/deepseek-harness';
const FLATPAK_BUNDLE_RELATIVE_PATH = join('mcp', 'cartapacio-mcp.mjs');

/** One discovered DSH profile patch target. */
export interface DshTarget {
  kind: 'native' | 'flatpak';
  home: string;
  profile: string;
  patchPath: string;
}

/** Cartapacio stdio server row generated for a DSH profile patch. */
export interface CartapacioServerRow {
  id: typeof CARTAPACIO_DSH_SERVER_ID;
  name: typeof CARTAPACIO_DSH_SERVER_PLUGIN;
  config: {
    serverName: typeof CARTAPACIO_DSH_SERVER_NAME;
    transport: 'stdio';
    command: string;
    args: string[];
    env?: Record<string, string>;
  };
}

/** Platform adapter for Flatpak app detection, permission inspection, and updates. */
export interface FlatpakAdapter {
  isAppInstalled(): boolean;
  hasFilesystem(path: string): boolean;
  grantFilesystem(path: string): void;
}

/** Result for one DSH profile patch touched by initialization. */
export interface DshInitProfileResult {
  path: string;
  changed: boolean;
}

/** Structured result of a successful DeepSeek Harness initialization. */
export interface DshInitSummary {
  profiles: DshInitProfileResult[];
  copiedBundles: string[];
  grantedPaths: string[];
  restartRequired: boolean;
  createdFlatpakProfile: boolean;
}

/** Inputs for the DeepSeek Harness initializer; paths and adapters are injectable for tests. */
export interface DshInitOptions {
  client: string;
  notebooks: readonly string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
  execPath?: string;
  bundlePath?: string;
  flatpak?: FlatpakAdapter;
}

interface PlannedProfile {
  target: DshTarget;
  content: string;
}

interface BundleCopy {
  path: string;
  bytes: Buffer;
}

interface InitPlan {
  profiles: PlannedProfile[];
  bundleCopies: BundleCopy[];
  grants: string[];
  createdFlatpakProfile: boolean;
}

interface FlatpakRunResult {
  status: number | null;
  stdout: string;
  stderr: string;
  error?: Error;
}

function runFlatpak(args: readonly string[], env: NodeJS.ProcessEnv): FlatpakRunResult {
  const result = spawnSync('flatpak', args, { encoding: 'utf8', env });
  const output: FlatpakRunResult = {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? ''
  };
  if (result.error) output.error = result.error;
  return output;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function flatpakFailure(args: readonly string[], result: FlatpakRunResult): McpError {
  if (result.error) {
    return new McpError(
      'init-flatpak-failed',
      `Failed to run flatpak ${args.join(' ')}: ${result.error.message}`
    );
  }
  const detail =
    result.stderr.trim() || result.stdout.trim() || `exit status ${result.status ?? 'unknown'}`;
  return new McpError('init-flatpak-failed', `flatpak ${args.join(' ')} failed: ${detail}`);
}

function flatpakInitError(error: unknown): McpError {
  return error instanceof McpError
    ? error
    : new McpError('init-flatpak-failed', errorMessage(error));
}

/** Parse `flatpak override --show` output into its semicolon-delimited filesystem entries. */
export function parseFlatpakFilesystems(output: string): string[] {
  const entries: string[] = [];
  for (const line of output.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('filesystems=')) continue;
    for (const entry of trimmed.slice('filesystems='.length).split(';')) {
      const value = entry.trim();
      if (value !== '') entries.push(value);
    }
  }
  return entries;
}

function isSameOrInside(candidate: string, parent: string): boolean {
  const rel = relative(parent, candidate);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function matchesFlatpakEntry(path: string, entry: string, home: string): boolean {
  const normalized = resolve(entry);
  if (entry === 'host') return true;
  if (entry === 'home') return isSameOrInside(path, resolve(home));
  if (!isAbsolute(entry)) return false;
  return normalized === path || isSameOrInside(path, normalized);
}

/** Evaluate whether a Flatpak filesystem entry list allows a canonical path. */
export function flatpakPathAllowed(
  entries: readonly string[],
  path: string,
  home: string = process.env.HOME ?? homedir()
): boolean {
  let allowed = false;
  for (const raw of entries) {
    const negative = raw.startsWith('!');
    const entry = negative ? raw.slice(1) : raw;
    if (!matchesFlatpakEntry(path, entry, home)) continue;
    allowed = !negative;
  }
  return allowed;
}

/** Create the host Flatpak adapter used by default initialization runs. */
export function createFlatpakAdapter(env: NodeJS.ProcessEnv = process.env): FlatpakAdapter {
  const home = env.HOME ?? homedir();
  const showArgs = ['override', '--user', '--show', DSH_FLATPAK_APP_ID];
  let cachedEntries: string[] | null = null;
  const entries = (): string[] => {
    if (cachedEntries !== null) return cachedEntries;
    const result = runFlatpak(showArgs, env);
    if (result.error || result.status !== 0) throw flatpakFailure(showArgs, result);
    cachedEntries = parseFlatpakFilesystems(result.stdout);
    return cachedEntries;
  };
  return {
    isAppInstalled(): boolean {
      const args = ['info', DSH_FLATPAK_APP_ID];
      const result = runFlatpak(args, env);
      if (result.error) {
        if ((result.error as NodeJS.ErrnoException).code === 'ENOENT') return false;
        throw flatpakFailure(args, result);
      }
      return result.status === 0;
    },
    hasFilesystem(path: string): boolean {
      return flatpakPathAllowed(entries(), path, home);
    },
    grantFilesystem(path: string): void {
      const args = ['override', '--user', `--filesystem=${path}`, DSH_FLATPAK_APP_ID];
      const result = runFlatpak(args, env);
      if (result.error || result.status !== 0) throw flatpakFailure(args, result);
      cachedEntries = null;
    }
  };
}

function listProfileTargets(home: string, kind: DshTarget['kind']): DshTarget[] {
  const profilesDir = join(home, 'profiles');
  let names: string[];
  try {
    names = readdirSync(profilesDir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw new McpError(
      'init-unavailable',
      `Failed to read DeepSeek Harness profiles at ${profilesDir}: ${errorMessage(error)}`
    );
  }
  const targets: DshTarget[] = [];
  for (const name of names.sort()) {
    if (name.startsWith('.')) continue;
    const dir = join(profilesDir, name);
    try {
      if (!statSync(dir).isDirectory()) continue;
      const patchPath = join(dir, 'cordis.patch.yml');
      if (!statSync(patchPath).isFile()) continue;
      targets.push({ kind, home, profile: name, patchPath });
    } catch {
      // Only complete profile directories with a readable patch file are targets.
    }
  }
  return targets;
}

function dshFlatpakHome(homeDir: string): string {
  return join(homeDir, '.var', 'app', DSH_FLATPAK_APP_ID, 'data', 'dsh');
}

/** Discover existing native and Linux Flatpak DeepSeek Harness profiles. */
export function discoverDshTargets(
  options: {
    env?: NodeJS.ProcessEnv;
    homeDir?: string | undefined;
    cwd?: string;
  } = {}
): { targets: DshTarget[]; searchedHomes: string[] } {
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? env.HOME ?? homedir();
  const cwd = options.cwd ?? process.cwd();
  const configuredHome = env.DSH_HOME?.trim();
  const nativeHome = resolve(
    cwd,
    configuredHome && configuredHome !== '' ? configuredHome : join(homeDir, '.dsh')
  );
  const flatpakHome = dshFlatpakHome(homeDir);
  const searchedHomes = [nativeHome];
  const targetsByPath = new Map<string, DshTarget>();
  const nativeKind = resolve(nativeHome) === resolve(flatpakHome) ? 'flatpak' : 'native';
  for (const target of listProfileTargets(nativeHome, nativeKind)) {
    targetsByPath.set(target.patchPath, target);
  }
  if (existsSync(flatpakHome)) {
    if (nativeKind === 'native') searchedHomes.push(flatpakHome);
    for (const target of listProfileTargets(flatpakHome, 'flatpak')) {
      if (!targetsByPath.has(target.patchPath)) targetsByPath.set(target.patchPath, target);
    }
  }
  return {
    targets: [...targetsByPath.values()],
    searchedHomes: [...new Set(searchedHomes)]
  };
}

function resolveBundleEntry(options: DshInitOptions, cwd: string): string {
  const raw = options.bundlePath ?? process.argv[1];
  if (!raw)
    throw new McpError('init-unavailable', 'Unable to locate the bundled cartapacio-mcp entry');
  const absolute = isAbsolute(raw) ? raw : resolve(cwd, raw);
  try {
    const canonical = realpathSync(absolute);
    if (!statSync(canonical).isFile()) {
      throw new Error('not a file');
    }
    return canonical;
  } catch (error) {
    throw new McpError(
      'init-unavailable',
      `Bundled cartapacio-mcp entry is not readable at ${absolute}: ${errorMessage(error)}`
    );
  }
}

function resolveNotebookRoots(notebooks: readonly string[], cwd: string): string[] {
  if (notebooks.length === 0) {
    throw new McpError(
      'invalid-arguments',
      'At least one --notebook <path> argument is required for --init dsh'
    );
  }
  const roots: string[] = [];
  for (const rawPath of notebooks) {
    const { canonical } = validateNotebookRoot(rawPath, cwd);
    if (roots.includes(canonical)) {
      throw new McpError('duplicate-root', `Notebook is already authorized: ${rawPath}`);
    }
    roots.push(canonical);
  }
  return roots;
}

function notebookArguments(roots: readonly string[]): string[] {
  return roots.flatMap((root) => ['--notebook', root]);
}

const RELATIVE_IMPORT_PATTERN =
  /(?:^|\n)\s*(?:import|export)\s+(?:[^;\n]*?\sfrom\s+)?["'](\.\.?\/[^"']+)["']/gu;
const RELATIVE_DYNAMIC_IMPORT_PATTERN = /(?:^|\n)\s*import\s*\(\s*["'](\.\.?\/[^"']+)["']\s*\)/gu;

function relativeImportSpecifiers(source: string): string[] {
  const specifiers = new Set<string>();
  for (const pattern of [RELATIVE_IMPORT_PATTERN, RELATIVE_DYNAMIC_IMPORT_PATTERN]) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (specifier) specifiers.add(specifier);
    }
  }
  return [...specifiers];
}

function collectFlatpakBundleFiles(entryPath: string): BundleCopy[] {
  const baseDir = dirname(entryPath);
  const queue: { sourcePath: string; relativePath: string }[] = [
    { sourcePath: entryPath, relativePath: 'cartapacio-mcp.mjs' }
  ];
  const visited = new Set<string>([entryPath]);
  const files: BundleCopy[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    let bytes: Buffer;
    try {
      bytes = readFileSync(current.sourcePath);
    } catch (error) {
      throw new McpError(
        'init-unavailable',
        `Failed to read MCP bundle file ${current.sourcePath}: ${errorMessage(error)}`
      );
    }
    files.push({ path: current.relativePath, bytes });
    for (const specifier of relativeImportSpecifiers(bytes.toString('utf8'))) {
      const resolved = resolve(dirname(current.sourcePath), specifier);
      const relativePath = relative(baseDir, resolved);
      if (relativePath === '' || relativePath.startsWith('..') || isAbsolute(relativePath)) {
        throw new McpError(
          'init-unavailable',
          `MCP bundle import escapes its build directory: ${specifier} from ${current.sourcePath}`
        );
      }
      if (visited.has(resolved)) continue;
      visited.add(resolved);
      queue.push({ sourcePath: resolved, relativePath });
    }
  }
  return files;
}

function cartapacioServerRow(config: CartapacioServerRow['config']): CartapacioServerRow {
  return { id: CARTAPACIO_DSH_SERVER_ID, name: CARTAPACIO_DSH_SERVER_PLUGIN, config };
}

function nativeRow(
  bundlePath: string,
  execPath: string,
  roots: readonly string[]
): CartapacioServerRow {
  return cartapacioServerRow({
    serverName: CARTAPACIO_DSH_SERVER_NAME,
    transport: 'stdio',
    command: execPath,
    args: [bundlePath, ...notebookArguments(roots)]
  });
}

function flatpakRow(copiedBundlePath: string, roots: readonly string[]): CartapacioServerRow {
  return cartapacioServerRow({
    serverName: CARTAPACIO_DSH_SERVER_NAME,
    transport: 'stdio',
    command: DSH_PLATFORM_RUNTIME,
    args: [copiedBundlePath, ...notebookArguments(roots)],
    env: { ELECTRON_RUN_AS_NODE: '1' }
  });
}

function findRowMatches(seq: YAMLSeq): YAMLMap[] {
  const matches: YAMLMap[] = [];
  for (const item of seq.items) {
    if (!isMap(item)) continue;
    if (item.get('id') === CARTAPACIO_DSH_SERVER_ID) {
      matches.push(item);
      continue;
    }
    const insert = item.get('insert');
    if (!isSeq(insert)) continue;
    for (const nested of insert.items) {
      if (isMap(nested) && nested.get('id') === CARTAPACIO_DSH_SERVER_ID) {
        matches.push(nested);
      }
    }
  }
  return matches;
}

/**
 * Upsert the Cartapacio server row into a DSH `cordis.patch.yml` document.
 * Comments, quoting, and unrelated patch entries are preserved by editing a YAML Document.
 */
export function upsertCartapacioServerRow(
  source: string,
  row: CartapacioServerRow,
  label = 'DSH profile patch'
): string {
  const doc = parseDocument(source) as Document;
  if (doc.errors.length > 0) {
    const first = doc.errors[0];
    throw new McpError(
      'invalid-profile-patch',
      `${label}: invalid YAML: ${first?.message ?? 'parse error'}`
    );
  }
  let seq: YAMLSeq;
  if (doc.contents === null) {
    seq = doc.createNode([{ insert: [row] }]) as YAMLSeq;
    doc.contents = seq;
  } else if (!isSeq(doc.contents)) {
    throw new McpError(
      'invalid-profile-patch',
      `${label}: expected a top-level YAML sequence of DSH patch entries`
    );
  } else {
    seq = doc.contents;
    const matches = findRowMatches(seq);
    if (matches.length > 1) {
      throw new McpError(
        'invalid-profile-patch',
        `${label}: found multiple ${CARTAPACIO_DSH_SERVER_ID} rows`
      );
    }
    if (matches.length === 1) {
      const existing = matches[0]!;
      existing.set('name', CARTAPACIO_DSH_SERVER_PLUGIN);
      existing.set('config', doc.createNode(row.config));
    } else {
      seq.items.push(doc.createNode({ insert: [row] }));
    }
  }
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const rendered = doc.toString();
  return eol === '\r\n' ? rendered.replace(/\r?\n/gu, '\r\n') : rendered;
}

/** Atomically write a file only when its bytes change, preserving existing permissions. */
export function writeFileAtomicallyIfChanged(
  filePath: string,
  content: string | Uint8Array
): boolean {
  const bytes = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content);
  let existing: Buffer | null = null;
  let mode = 0o644;
  try {
    existing = readFileSync(filePath);
    mode = statSync(filePath).mode & 0o777;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new McpError(
        'init-write-failed',
        `Failed to read ${filePath} before writing: ${errorMessage(error)}`
      );
    }
  }
  if (existing?.equals(bytes)) return false;
  const directory = dirname(filePath);
  const tempPath = join(
    directory,
    `.${basename(filePath)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
  );
  try {
    mkdirSync(directory, { recursive: true });
    writeFileSync(tempPath, bytes, { mode });
    chmodSync(tempPath, mode);
    renameSync(tempPath, filePath);
    return true;
  } catch (error) {
    try {
      unlinkSync(tempPath);
    } catch {
      // The temporary file may not have been created or may already have been renamed.
    }
    throw new McpError('init-write-failed', `Failed to write ${filePath}: ${errorMessage(error)}`);
  }
}

function readProfilePatch(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw new McpError(
      'invalid-profile-patch',
      `Failed to read DSH profile patch ${path}: ${errorMessage(error)}`
    );
  }
}

function planInitialization(options: DshInitOptions, flatpak: FlatpakAdapter): InitPlan {
  if (options.client !== 'dsh') {
    throw new McpError(
      'invalid-arguments',
      `Unsupported --init client: ${options.client} (supported: dsh)`
    );
  }
  const env = options.env ?? process.env;
  const cwd = options.cwd ?? process.cwd();
  const roots = resolveNotebookRoots(options.notebooks, cwd);
  const bundlePath = resolveBundleEntry(options, cwd);
  const homeDir = options.homeDir ?? env.HOME ?? homedir();
  const discovered = discoverDshTargets({ env, homeDir, cwd });
  const targets = [...discovered.targets];
  let createdFlatpakProfile = false;
  if (!targets.some((target) => target.kind === 'flatpak')) {
    let installed: boolean;
    try {
      installed = flatpak.isAppInstalled();
    } catch (error) {
      throw flatpakInitError(error);
    }
    if (installed) {
      const flatpakHome = dshFlatpakHome(homeDir);
      targets.push({
        kind: 'flatpak',
        home: flatpakHome,
        profile: 'desktop',
        patchPath: join(flatpakHome, 'profiles', 'desktop', 'cordis.patch.yml')
      });
      createdFlatpakProfile = true;
    }
  }
  if (targets.length === 0) {
    throw new McpError(
      'init-unavailable',
      `No DeepSeek Harness installation found (searched ${discovered.searchedHomes.join(', ')}). Install or open DeepSeek Harness once, or set DSH_HOME, then retry.`
    );
  }
  const execPath = options.execPath ?? process.execPath;
  const flatpakHomes = new Set(
    targets.filter((target) => target.kind === 'flatpak').map((target) => target.home)
  );
  const bundleCopiesByPath = new Map<string, Buffer>();
  if (flatpakHomes.size > 0) {
    const bundleFiles = collectFlatpakBundleFiles(bundlePath);
    for (const home of flatpakHomes) {
      for (const file of bundleFiles) {
        const destination = join(home, 'mcp', file.path);
        bundleCopiesByPath.set(destination, file.bytes);
      }
    }
  }
  const profiles: PlannedProfile[] = [];
  const grants = new Set<string>();
  for (const target of targets) {
    let row: CartapacioServerRow;
    if (target.kind === 'flatpak') {
      const copiedPath = join(target.home, FLATPAK_BUNDLE_RELATIVE_PATH);
      row = flatpakRow(copiedPath, roots);
      for (const root of roots) {
        let granted: boolean;
        try {
          granted = flatpak.hasFilesystem(root);
        } catch (error) {
          throw flatpakInitError(error);
        }
        if (!granted) grants.add(root);
      }
    } else {
      row = nativeRow(bundlePath, execPath, roots);
    }
    const source = readProfilePatch(target.patchPath);
    profiles.push({
      target,
      content: upsertCartapacioServerRow(source, row, target.patchPath)
    });
  }
  return {
    profiles,
    bundleCopies: [...bundleCopiesByPath].map(([path, bytes]) => ({ path, bytes })),
    grants: [...grants],
    createdFlatpakProfile
  };
}

/** Configure every detected DeepSeek Harness profile for the Cartapacio MCP server. */
export function runDshInit(options: DshInitOptions): DshInitSummary {
  const env = options.env ?? process.env;
  const flatpak = options.flatpak ?? createFlatpakAdapter(env);
  const plan = planInitialization(options, flatpak);
  const summary: DshInitSummary = {
    profiles: [],
    copiedBundles: [],
    grantedPaths: [],
    restartRequired: false,
    createdFlatpakProfile: plan.createdFlatpakProfile
  };
  for (const path of plan.grants) {
    try {
      flatpak.grantFilesystem(path);
    } catch (error) {
      throw flatpakInitError(error);
    }
    summary.grantedPaths.push(path);
    if (!plan.createdFlatpakProfile) summary.restartRequired = true;
  }
  for (const copy of plan.bundleCopies) {
    if (writeFileAtomicallyIfChanged(copy.path, copy.bytes)) {
      summary.copiedBundles.push(copy.path);
    }
  }
  for (const profile of plan.profiles) {
    const changed = writeFileAtomicallyIfChanged(profile.target.patchPath, profile.content);
    summary.profiles.push({ path: profile.target.patchPath, changed });
  }
  return summary;
}

/** Render a deterministic human-readable summary of a successful initialization. */
export function formatDshInitSummary(summary: DshInitSummary): string {
  const lines = ['Configured DeepSeek Harness MCP server "cartapacio".'];
  for (const profile of summary.profiles) {
    lines.push(`- Profile ${profile.path}: ${profile.changed ? 'updated' : 'already up to date'}`);
  }
  for (const bundle of summary.copiedBundles) {
    lines.push(`- Copied MCP bundle: ${bundle}`);
  }
  for (const path of summary.grantedPaths) {
    lines.push(`- Granted Flatpak filesystem access: ${path}`);
  }
  if (summary.restartRequired) {
    lines.push(
      'Restart DeepSeek Harness to apply the new Flatpak filesystem permissions, then start a new session to load the Cartapacio MCP tools.'
    );
  } else if (summary.createdFlatpakProfile) {
    lines.push('Start DeepSeek Harness and open a new session to load the Cartapacio MCP tools.');
  } else {
    lines.push('Start a new DeepSeek Harness session to load the Cartapacio MCP tools.');
  }
  return `${lines.join('\n')}\n`;
}
