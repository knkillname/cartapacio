#!/usr/bin/env node
/**
 * Cross-platform Cartapacio for Windows staging and deterministic ZIP creation.
 *
 * Converts an Electron Windows distribution tree into Cartapacio-win32-x64 with
 * Cartapacio.exe, bundled renderer/main/preload resources, shipped JSON locale
 * catalogs, LICENSE, Cartapacio.ico, and a cartapacio-mcp.cmd Node.js 22+
 * launcher. By default it also writes a deterministic portable ZIP and SHA-256
 * checksum; --stage-only leaves signing to scripts/release/windows/finalize-windows.ts.
 */

import { spawnSync } from 'node:child_process';
import {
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
  createDeterministicZip,
  readPackageVersion,
  writeSha256Checksum
} from './windows-release-common.ts';
import { nodeTsArgs } from '../../lib/tooling-runtime.ts';

const APP_NAME = 'Cartapacio';
const BUNDLE_DIR = 'Cartapacio-win32-x64';
const EXECUTABLE = 'Cartapacio.exe';

interface PackageWindowsOptions {
  arch: 'x64';
  output: string;
  version: string;
  electronDist: string;
  outDir: string;
  icon: string;
  localeDir: string;
  skipBuild: boolean;
  stageOnly: boolean;
}

interface RawPackageWindowsOptions extends Omit<PackageWindowsOptions, 'arch'> {
  arch: string;
}

interface RunOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  shell?: boolean;
}

function fail(message: string): never {
  console.error(`Windows packaging failed: ${message}`);
  process.exit(1);
}

function parseArgs(argv: string[]): PackageWindowsOptions {
  const options: RawPackageWindowsOptions = {
    arch: 'x64',
    output: join(ROOT, 'dist'),
    version: '',
    electronDist:
      process.env.CARTAPACIO_WINDOWS_ELECTRON_DIST ??
      join(ROOT, 'node_modules', 'electron', 'dist'),
    outDir: process.env.CARTAPACIO_OUT_DIR ?? join(ROOT, 'out'),
    icon: join(ROOT, 'assets', 'app-icon.ico'),
    localeDir: '',
    skipBuild: process.env.CARTAPACIO_SKIP_BUILD === '1',
    stageOnly: false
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
      case '--electron-dist':
        options.electronDist = argv.shift() ?? '';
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
      case '--stage-only':
      case '--no-zip':
        options.stageOnly = true;
        break;
      case '-h':
      case '--help':
        console.log(
          'Usage: node --import tsx scripts/release/windows/package-windows.ts [--arch x64] [--output DIR] [--version VERSION] [--electron-dist PATH] [--out-dir DIR] [--icon FILE] [--locale-dir DIR] [--skip-build] [--stage-only]'
        );
        process.exit(0);
        break;
      default:
        fail(`unknown option: ${arg}`);
    }
  }
  if (options.arch !== 'x64')
    fail(`unsupported Windows architecture: ${options.arch || '(empty)'}`);
  if (!options.version) options.version = readPackageVersion();
  return { ...options, arch: 'x64' };
}

function run(command: string, args: readonly string[], options: RunOptions = {}): string {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? ROOT,
    encoding: 'utf8',
    env: options.env ?? process.env,
    shell: options.shell ?? false
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} failed (${result.status ?? 'signal'}):\n${result.stdout ?? ''}${result.stderr ?? ''}`
    );
  }
  return result.stdout ?? '';
}

function runNpmBuild(): void {
  if (process.platform === 'win32') run('npm.cmd', ['run', 'build'], { shell: true });
  else run('npm', ['run', 'build']);
}

function shippedLocales(): string[] {
  return readFileSync(join(ROOT, 'po', 'LINGUAS'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

function validateInputs(options: PackageWindowsOptions): void {
  if (!options.skipBuild) runNpmBuild();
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
  if (!existsSync(options.electronDist) || !statSync(options.electronDist).isDirectory()) {
    fail(`Electron Windows distribution is missing: ${options.electronDist}`);
  }
  const executable = join(options.electronDist, 'electron.exe');
  const resources = join(options.electronDist, 'resources');
  if (!existsSync(executable) || !statSync(executable).isFile()) {
    fail(`Electron Windows executable is missing: ${executable}`);
  }
  if (!existsSync(resources) || !statSync(resources).isDirectory()) {
    fail(`Electron Windows resources directory is missing: ${resources}`);
  }
  if (!existsSync(options.icon) || !statSync(options.icon).isFile()) {
    fail(`Windows icon input is missing: ${options.icon}`);
  }
  const header = readFileSync(options.icon).subarray(0, 4);
  if (header[0] !== 0 || header[1] !== 0 || header[2] !== 1 || header[3] !== 0) {
    fail(`Windows icon input is not a .ico file: ${options.icon}`);
  }
}

function resolveLocales(options: PackageWindowsOptions, workDir: string): string {
  if (options.localeDir) {
    if (!existsSync(options.localeDir)) fail(`Locale directory is missing: ${options.localeDir}`);
    return resolve(options.localeDir);
  }
  const output = join(workDir, 'locale');
  mkdirSync(output, { recursive: true });
  run(
    process.execPath,
    nodeTsArgs(join(ROOT, 'scripts', 'i18n', 'i18n.ts'), ['compile-json', output])
  );
  return output;
}

function writeMcpLauncher(bundleDir: string): void {
  const launcher = join(bundleDir, 'cartapacio-mcp.cmd');
  const lines = [
    '@echo off',
    'setlocal',
    'set "APP_DIR=%~dp0"',
    'set "ENTRY=%APP_DIR%resources\\app\\out\\main\\mcp.js"',
    'if not exist "%ENTRY%" (',
    '  echo Cartapacio MCP server entry is missing 1>&2',
    '  exit /b 1',
    ')',
    'where node >nul 2>nul',
    'if errorlevel 1 (',
    '  echo Node.js 22 or newer is required for cartapacio-mcp 1>&2',
    '  exit /b 1',
    ')',
    'for /f "delims=" %%v in (\'node -p "Number(process.versions.node.split(String.fromCharCode(46))[0])"\') do set "NODE_MAJOR=%%v"',
    'if not defined NODE_MAJOR set "NODE_MAJOR=0"',
    'if %NODE_MAJOR% LSS 22 (',
    '  echo Node.js 22 or newer is required for cartapacio-mcp - found %NODE_MAJOR% 1>&2',
    '  exit /b 1',
    ')',
    'node "%ENTRY%" %*',
    'exit /b %ERRORLEVEL%'
  ];
  writeFileSync(launcher, `${lines.join('\r\n')}\r\n`);
}

function bundleResources(
  bundleDir: string,
  options: PackageWindowsOptions,
  localeDir: string
): void {
  const resources = join(bundleDir, 'resources');
  const appResources = join(resources, 'app');
  mkdirSync(join(appResources, 'out'), { recursive: true });
  cpSync(options.outDir, join(appResources, 'out'), { recursive: true });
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
  cpSync(options.icon, join(bundleDir, 'Cartapacio.ico'));
  cpSync(join(ROOT, 'LICENSE'), join(bundleDir, 'LICENSE'));

  const localeResources = join(resources, 'locale');
  mkdirSync(localeResources, { recursive: true });
  for (const locale of shippedLocales()) {
    const jsonSource = join(localeDir, `cartapacio.${locale}.json`);
    if (!existsSync(jsonSource)) fail(`compiled locale catalog is missing: ${jsonSource}`);
    cpSync(jsonSource, join(localeResources, `cartapacio.${locale}.json`));
    const moSource = join(localeDir, locale, 'LC_MESSAGES', 'cartapacio.mo');
    if (existsSync(moSource)) {
      const moTarget = join(localeResources, locale, 'LC_MESSAGES');
      mkdirSync(moTarget, { recursive: true });
      cpSync(moSource, join(moTarget, 'cartapacio.mo'));
    }
  }
}

function stageBundle(options: PackageWindowsOptions): string {
  const workRoot = mkdtempSync(join(tmpdir(), 'cartapacio-windows-stage-'));
  try {
    const workingBundle = join(workRoot, BUNDLE_DIR);
    cpSync(options.electronDist, workingBundle, { recursive: true });
    const oldExecutable = join(workingBundle, 'electron.exe');
    const newExecutable = join(workingBundle, EXECUTABLE);
    renameSync(oldExecutable, newExecutable);
    rmSync(join(workingBundle, 'resources', 'default_app.asar'), { force: true });
    const localeDir = resolveLocales(options, workRoot);
    bundleResources(workingBundle, options, localeDir);
    writeMcpLauncher(workingBundle);

    const outputDir = resolve(options.output);
    mkdirSync(outputDir, { recursive: true });
    const finalBundle = join(outputDir, BUNDLE_DIR);
    rmSync(finalBundle, { recursive: true, force: true });
    cpSync(workingBundle, finalBundle, { recursive: true });
    return finalBundle;
  } finally {
    rmSync(workRoot, { recursive: true, force: true });
  }
}

try {
  const options = parseArgs(process.argv.slice(2));
  validateInputs(options);
  const bundle = stageBundle(options);
  console.log(
    `Staged Windows bundle: ${basename(bundle)} (version ${options.version}, arch ${options.arch})`
  );
  if (!options.stageOnly) {
    const zipPath = join(resolve(options.output), `Cartapacio-${options.version}-win32-x64.zip`);
    rmSync(zipPath, { force: true });
    rmSync(`${zipPath}.sha256`, { force: true });
    createDeterministicZip(bundle, BUNDLE_DIR, zipPath);
    writeSha256Checksum(zipPath);
    console.log(`Created deterministic Windows ZIP: ${basename(zipPath)}`);
    console.log(`Checksum written: ${basename(zipPath)}.sha256`);
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
