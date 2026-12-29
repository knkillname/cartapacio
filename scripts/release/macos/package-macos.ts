#!/usr/bin/env node
/**
 * Cross-platform Cartapacio.app staging for macOS releases.
 *
 * Converts an Electron.app distribution tree into Cartapacio.app with the
 * Cartapacio identity, Info.plist template, .icns icon, bundled main/preload/
 * renderer output, compiled locale catalogs, LICENSE, and cartapacio-mcp
 * launcher. Native signing/notarization/ZIP finalization is delegated to
 * scripts/release/macos/finalize-macos.ts so Ubuntu can test staging with fixtures.
 */

import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import {
  REPO_ROOT as ROOT,
  defaultMacArchitecture,
  isMacArchitecture,
  readPackageVersion
} from './macos-release-common.ts';
import type { MacArchitecture } from './macos-release-common.ts';
import { nodeTsArgs } from '../../lib/tooling-runtime.ts';

const APP_NAME = 'Cartapacio';
const BUNDLE_ID = 'io.github.cartapacio.Cartapacio';
const EXECUTABLE = 'Cartapacio';
const ICON_FILE = 'Cartapacio.icns';
const TEMPLATE = join(ROOT, 'packaging', 'macos', 'Info.plist.in');

interface PackageMacOptions {
  arch: MacArchitecture;
  output: string;
  version: string;
  electronApp: string;
  outDir: string;
  icon: string;
  localeDir: string;
  skipBuild: boolean;
}

interface RawPackageMacOptions extends Omit<PackageMacOptions, 'arch'> {
  arch: string;
}

function fail(message: string): never {
  console.error(`macOS packaging failed: ${message}`);
  process.exit(1);
}

function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function parseArgs(argv: string[]): PackageMacOptions {
  const options: RawPackageMacOptions = {
    arch: defaultMacArchitecture(),
    output: join(ROOT, 'dist'),
    version: '',
    electronApp:
      process.env.CARTAPACIO_MACOS_ELECTRON_APP ??
      join(ROOT, 'node_modules', 'electron', 'dist', 'Electron.app'),
    outDir: process.env.CARTAPACIO_OUT_DIR ?? join(ROOT, 'out'),
    icon: join(ROOT, 'assets', 'app-icon.icns'),
    localeDir: '',
    skipBuild: process.env.CARTAPACIO_SKIP_BUILD === '1'
  };
  while (argv.length > 0) {
    const arg = argv.shift();
    switch (arg) {
      case '--arch':
        options.arch = argv.shift() ?? '';
        break;
      case '--output':
        options.output = argv.shift() ?? '';
        break;
      case '--version':
        options.version = argv.shift() ?? '';
        break;
      case '--electron-app':
        options.electronApp = argv.shift() ?? '';
        break;
      case '--out-dir':
        options.outDir = argv.shift() ?? '';
        break;
      case '--icon':
        options.icon = argv.shift() ?? '';
        break;
      case '--locale-dir':
        options.localeDir = argv.shift() ?? '';
        break;
      case '--skip-build':
        options.skipBuild = true;
        break;
      case '-h':
      case '--help':
        console.log(
          'Usage: node --import tsx scripts/release/macos/package-macos.ts [--arch arm64|x64] [--output DIR] [--version VERSION] [--electron-app PATH] [--skip-build] [--locale-dir DIR] [--icon FILE] [--out-dir DIR]'
        );
        process.exit(0);
        break;
      default:
        fail(`unknown option: ${arg}`);
    }
  }
  if (!isMacArchitecture(options.arch)) {
    fail(`unsupported macOS architecture: ${options.arch || '(empty)'}`);
  }
  if (!options.version) options.version = readPackageVersion();
  return { ...options, arch: options.arch };
}

function run(
  command: string,
  args: readonly string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}
): string {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? ROOT,
    encoding: 'utf8',
    env: options.env ?? process.env
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} failed (${result.status ?? 'signal'}):\n${result.stdout ?? ''}${result.stderr ?? ''}`
    );
  }
  return result.stdout ?? '';
}

function shippedLocales(): string[] {
  return readFileSync(join(ROOT, 'po', 'LINGUAS'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

function validateElectronApp(appPath: string): void {
  const contents = join(appPath, 'Contents');
  const executable = join(contents, 'MacOS', 'Electron');
  const resources = join(contents, 'Resources');
  if (!existsSync(contents) || !statSync(contents).isDirectory()) {
    fail(`Electron.app Contents directory is missing: ${contents}`);
  }
  if (!existsSync(executable) || !statSync(executable).isFile()) {
    fail(`Electron.app executable is missing: ${executable}`);
  }
  if (!existsSync(resources) || !statSync(resources).isDirectory()) {
    fail(`Electron.app Resources directory is missing: ${resources}`);
  }
}

function validateInputs(options: PackageMacOptions): void {
  if (!options.skipBuild) run('npm', ['run', 'build']);
  for (const required of [
    'main/index.js',
    'main/worker.js',
    'main/mcp.js',
    'preload/index.cjs',
    'renderer/index.html'
  ]) {
    const path = join(options.outDir, required);
    if (!existsSync(path)) fail(`Build output is missing: ${path}`);
  }
  if (!existsSync(options.electronApp)) fail(`Electron.app is missing: ${options.electronApp}`);
  validateElectronApp(options.electronApp);
  if (!existsSync(options.icon) || !statSync(options.icon).isFile()) {
    fail(`macOS icon input is missing: ${options.icon}`);
  }
  const magic = readFileSync(options.icon).subarray(0, 4).toString('ascii');
  if (magic !== 'icns') fail(`macOS icon input is not an .icns file: ${options.icon}`);
  if (!existsSync(TEMPLATE)) fail(`Info.plist template is missing: ${TEMPLATE}`);
}

function resolveLocales(options: PackageMacOptions, workDir: string): string {
  if (options.localeDir) {
    if (!existsSync(options.localeDir)) fail(`Locale directory is missing: ${options.localeDir}`);
    return resolve(options.localeDir);
  }
  const output = join(workDir, 'locale');
  mkdirSync(output, { recursive: true });
  run(process.execPath, nodeTsArgs(join(ROOT, 'scripts', 'i18n', 'i18n.ts'), ['compile', output]));
  return output;
}

function writeInfoPlist(appPath: string, version: string): void {
  const template = readFileSync(TEMPLATE, 'utf8');
  const rendered = template
    .replaceAll('@APP_NAME@', xmlEscape(APP_NAME))
    .replaceAll('@EXECUTABLE@', xmlEscape(EXECUTABLE))
    .replaceAll('@ICON_FILE@', xmlEscape(ICON_FILE))
    .replaceAll('@BUNDLE_ID@', xmlEscape(BUNDLE_ID))
    .replaceAll('@VERSION@', xmlEscape(version));
  writeFileSync(join(appPath, 'Contents', 'Info.plist'), rendered);
}

function bundleResources(appPath: string, options: PackageMacOptions, localeDir: string): void {
  const contents = join(appPath, 'Contents');
  const resources = join(contents, 'Resources');
  const appResources = join(resources, 'app');
  mkdirSync(join(appResources, 'out'), { recursive: true });
  cpSync(options.outDir, join(appResources, 'out'), {
    recursive: true
  });
  writeFileSync(
    join(appResources, 'package.json'),
    `${JSON.stringify(
      {
        name: 'cartapacio',
        productName: APP_NAME,
        version: options.version,
        description: 'Personal desktop wiki for local Markdown pages',
        main: 'out/main/index.js',
        type: 'module',
        license: 'MIT'
      },
      null,
      2
    )}\n`
  );
  cpSync(options.icon, join(resources, ICON_FILE));
  cpSync(join(ROOT, 'LICENSE'), join(resources, 'LICENSE'));

  const localeResources = join(resources, 'locale');
  mkdirSync(localeResources, { recursive: true });
  for (const locale of shippedLocales()) {
    const jsonSource = join(localeDir, `cartapacio.${locale}.json`);
    const moSource = join(localeDir, locale, 'LC_MESSAGES', 'cartapacio.mo');
    if (!existsSync(jsonSource)) fail(`compiled locale catalog is missing: ${jsonSource}`);
    cpSync(jsonSource, join(localeResources, `cartapacio.${locale}.json`));
    if (existsSync(moSource)) {
      const moTarget = join(localeResources, locale, 'LC_MESSAGES');
      mkdirSync(moTarget, { recursive: true });
      cpSync(moSource, join(moTarget, 'cartapacio.mo'));
    }
  }
}

function writeMcpLauncher(appPath: string): void {
  const launcher = join(appPath, 'Contents', 'MacOS', 'cartapacio-mcp');
  writeFileSync(
    launcher,
    `#!/usr/bin/env bash
set -euo pipefail
SELF_DIR=$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd -P)
ENTRY="$SELF_DIR/../Resources/app/out/main/mcp.js"
[ -f "$ENTRY" ] || { printf 'Cartapacio MCP server entry is missing\\n' >&2; exit 1; }
if ! command -v node >/dev/null 2>&1; then
  printf 'Node.js 22 or newer is required for cartapacio-mcp\\n' >&2
  exit 1
fi
NODE_MAJOR=$(node -p 'Number(process.versions.node.split(".")[0])' 2>/dev/null || printf '0')
if [ "\${NODE_MAJOR:-0}" -lt 22 ] 2>/dev/null; then
  printf 'Node.js 22 or newer is required for cartapacio-mcp (found %s)\\n' "$(node --version 2>/dev/null || printf unknown)" >&2
  exit 1
fi
exec node "$ENTRY" "$@"
`
  );
  chmodSync(launcher, 0o755);
}

function stageApp(options: PackageMacOptions): string {
  const workRoot = mkdtempSync(join(tmpdir(), 'cartapacio-macos-stage-'));
  try {
    const workingApp = join(workRoot, 'Cartapacio.app');
    cpSync(options.electronApp, workingApp, {
      recursive: true,
      verbatimSymlinks: true
    });
    const contents = join(workingApp, 'Contents');
    const oldExecutable = join(contents, 'MacOS', 'Electron');
    const newExecutable = join(contents, 'MacOS', EXECUTABLE);
    renameSync(oldExecutable, newExecutable);
    chmodSync(newExecutable, 0o755);
    rmSync(join(contents, 'Resources', 'default_app.asar'), { force: true });
    writeInfoPlist(workingApp, options.version);
    const localeDir = resolveLocales(options, workRoot);
    bundleResources(workingApp, options, localeDir);
    writeMcpLauncher(workingApp);

    const outputDir = resolve(options.output);
    mkdirSync(outputDir, { recursive: true });
    const finalApp = join(outputDir, 'Cartapacio.app');
    rmSync(finalApp, { recursive: true, force: true });
    cpSync(workingApp, finalApp, {
      recursive: true,
      verbatimSymlinks: true
    });
    return finalApp;
  } finally {
    rmSync(workRoot, { recursive: true, force: true });
  }
}

try {
  const options = parseArgs(process.argv.slice(2));
  validateInputs(options);
  const appPath = stageApp(options);
  console.log(
    `Staged macOS app: ${basename(appPath)} (version ${options.version}, arch ${options.arch})`
  );
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
