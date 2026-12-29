#!/usr/bin/env node
/**
 * Authenticode signing, verification, and deterministic Windows ZIP creation.
 *
 * Unsigned mode packages a staged portable tree without signing; signed mode
 * requires certificate secrets, signs Cartapacio.exe with signtool and a
 * trusted timestamp, verifies the signature, and fails closed when credentials
 * or verification fail. Secret values are redacted from command diagnostics.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import {
  REPO_ROOT as ROOT,
  createDeterministicZip,
  readPackageVersion,
  writeSha256Checksum
} from './windows-release-common.ts';

const BUNDLE_DIR = 'Cartapacio-win32-x64';
const DEFAULT_TIMESTAMP_URL = 'http://timestamp.digicert.com';

type WindowsSigningMode = 'unsigned' | 'signed';

interface FinalizeWindowsOptions {
  mode: string;
  bundle: string;
  version: string;
  arch: string;
  outputDir: string;
  timestampUrl: string;
}

interface SigningCredentials {
  pfx: Buffer;
  password: string;
  secrets: string[];
}

function redactText(text: string, secrets: readonly string[]): string {
  let output = text;
  for (const secret of secrets) {
    if (secret) output = output.replaceAll(secret, '[REDACTED]');
  }
  return output;
}

function fail(message: string, secrets: readonly string[] = []): never {
  console.error(`Windows finalization failed: ${redactText(message, secrets)}`);
  process.exit(1);
}

function parseArgs(argv: string[]): FinalizeWindowsOptions {
  const options: FinalizeWindowsOptions = {
    mode: 'unsigned',
    bundle: '',
    version: '',
    arch: 'x64',
    outputDir: join(ROOT, 'dist'),
    timestampUrl: process.env.WINDOWS_TIMESTAMP_URL || DEFAULT_TIMESTAMP_URL
  };
  while (argv.length > 0) {
    const arg = argv.shift();
    switch (arg) {
      case '--mode':
        options.mode = argv.shift() ?? '';
        break;
      case '--bundle':
        options.bundle = argv.shift() ?? '';
        break;
      case '--version':
        options.version = argv.shift() ?? '';
        break;
      case '--arch':
        options.arch = argv.shift() ?? '';
        break;
      case '--output-dir':
        options.outputDir = argv.shift() ?? '';
        break;
      case '--timestamp-url':
        options.timestampUrl = argv.shift() ?? '';
        break;
      case '-h':
      case '--help':
        console.log(
          'Usage: node --import tsx scripts/release/windows/finalize-windows.ts --bundle DIR [--mode unsigned|signed] [--version VERSION] [--arch x64] [--output-dir DIR] [--timestamp-url URL]'
        );
        process.exit(0);
        break;
      default:
        fail(`unknown option: ${arg}`);
    }
  }
  if (!options.version) options.version = readPackageVersion();
  return options;
}

function runTool(
  command: string,
  args: readonly string[],
  secrets: readonly string[] = []
): string {
  const display = [command, ...args.map((arg) => redactText(String(arg), secrets))].join(' ');
  console.log(`+ ${display}`);
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    env: process.env,
    shell: false
  });
  if (result.error) throw new Error(`${command} could not run: ${result.error.message}`);
  if (result.status !== 0) {
    const detail = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
    throw new Error(
      `${display} failed (${result.status ?? 'signal'})${detail ? `:\n${redactText(detail, secrets)}` : ''}`
    );
  }
  return result.stdout ?? '';
}

function validateOptions(options: FinalizeWindowsOptions): {
  bundle: string;
  mode: WindowsSigningMode;
} {
  if (options.mode !== 'unsigned' && options.mode !== 'signed') {
    fail(`unsupported signing mode: ${options.mode || '(empty)'}`);
  }
  if (options.arch !== 'x64')
    fail(`unsupported Windows architecture: ${options.arch || '(empty)'}`);
  const bundle = resolve(options.bundle);
  if (!options.bundle || !existsSync(bundle) || !statSync(bundle).isDirectory()) {
    fail(`Windows bundle directory is missing: ${options.bundle || '(empty)'}`);
  }
  if (basename(bundle) !== BUNDLE_DIR) fail(`Windows bundle must be named ${BUNDLE_DIR}`);
  for (const required of [
    'Cartapacio.exe',
    'Cartapacio.ico',
    'LICENSE',
    'cartapacio-mcp.cmd',
    join('resources', 'app', 'out', 'main', 'index.js'),
    join('resources', 'app', 'out', 'main', 'mcp.js'),
    join('resources', 'locale', 'cartapacio.es.json')
  ]) {
    if (!existsSync(join(bundle, required))) {
      fail(`Windows bundle is missing ${required}`);
    }
  }
  if (!options.timestampUrl) fail('trusted timestamp URL must not be empty');
  return { bundle, mode: options.mode };
}

function signingCredentials(): SigningCredentials {
  const pfxBase64 = (process.env.WINDOWS_CERTIFICATE_PFX ?? '').trim();
  const password = process.env.WINDOWS_CERTIFICATE_PASSWORD ?? '';
  const missing: string[] = [];
  if (!pfxBase64) missing.push('WINDOWS_CERTIFICATE_PFX');
  if (!password) missing.push('WINDOWS_CERTIFICATE_PASSWORD');
  if (missing.length > 0) {
    throw new Error(`Missing Windows Authenticode signing credentials: ${missing.join(', ')}`);
  }
  const pfx = Buffer.from(pfxBase64, 'base64');
  if (pfx.length === 0) throw new Error('WINDOWS_CERTIFICATE_PFX is not valid base64 data');
  const secrets = [password, pfxBase64];
  return { pfx, password, secrets };
}

function signAndVerify(
  exePath: string,
  credentials: SigningCredentials,
  timestampUrl: string
): void {
  const work = mkdtempSync(join(tmpdir(), 'cartapacio-windows-sign-'));
  const pfxPath = join(work, 'certificate.pfx');
  const signtool = process.env.WINDOWS_SIGNTOOL || 'signtool';
  try {
    writeFileSync(pfxPath, credentials.pfx);
    runTool(
      signtool,
      [
        'sign',
        '/fd',
        'SHA256',
        '/td',
        'SHA256',
        '/tr',
        timestampUrl,
        '/f',
        pfxPath,
        '/p',
        credentials.password,
        '/d',
        'Cartapacio',
        exePath
      ],
      credentials.secrets
    );
    runTool(signtool, ['verify', '/pa', '/all', '/v', exePath], credentials.secrets);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function finalize(options: FinalizeWindowsOptions): void {
  const validated = validateOptions(options);
  let credentials: SigningCredentials | null = null;
  if (validated.mode === 'signed') credentials = signingCredentials();
  const outputDir = resolve(options.outputDir);
  mkdirSync(outputDir, { recursive: true });
  const zipPath = join(outputDir, `Cartapacio-${options.version}-win32-x64.zip`);
  rmSync(zipPath, { force: true });
  rmSync(`${zipPath}.sha256`, { force: true });
  if (credentials) {
    signAndVerify(join(validated.bundle, 'Cartapacio.exe'), credentials, options.timestampUrl);
  }
  createDeterministicZip(validated.bundle, BUNDLE_DIR, zipPath);
  writeSha256Checksum(zipPath);
  console.log(`Finalized Windows ${validated.mode} package: ${basename(zipPath)}`);
  console.log(`Checksum written: ${basename(zipPath)}.sha256`);
}

try {
  const options = parseArgs(process.argv.slice(2));
  finalize(options);
} catch (error) {
  const secrets = [
    process.env.WINDOWS_CERTIFICATE_PASSWORD ?? '',
    (process.env.WINDOWS_CERTIFICATE_PFX ?? '').trim()
  ];
  fail(error instanceof Error ? error.message : String(error), secrets);
}
