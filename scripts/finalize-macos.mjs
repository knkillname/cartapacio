#!/usr/bin/env node
/**
 * Native macOS signing, notarization, stapling, verification, and ZIP creation.
 *
 * Ad-hoc mode is used by unsigned/ad-hoc pull-request and main CI builds;
 * developer-id mode requires Developer ID signing and Apple notarization
 * credentials and fails closed when any credential is missing. Commands and
 * diagnostics redact secret values before writing logs.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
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
} from './macos-release-common.mjs';

const DEFAULT_ENTITLEMENTS = join(ROOT, 'packaging', 'macos', 'entitlements.plist');

function fail(message, secrets = []) {
  console.error(`macOS finalization failed: ${redactText(message, secrets)}`);
  process.exit(1);
}

function redactText(text, secrets) {
  let output = text;
  for (const secret of secrets) {
    if (secret) output = output.replaceAll(secret, '[REDACTED]');
  }
  return output;
}

function parseArgs(argv) {
  const options = {
    mode: 'adhoc',
    app: '',
    version: '',
    arch: defaultMacArchitecture(),
    outputDir: join(ROOT, 'dist'),
    entitlements: DEFAULT_ENTITLEMENTS,
    identity: process.env.MACOS_SIGNING_IDENTITY ?? '',
    keychain: process.env.MACOS_KEYCHAIN_PATH ?? ''
  };
  while (argv.length > 0) {
    const arg = argv.shift();
    switch (arg) {
      case '--mode':
        options.mode = argv.shift() ?? '';
        break;
      case '--app':
        options.app = argv.shift() ?? '';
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
      case '--entitlements':
        options.entitlements = argv.shift() ?? '';
        break;
      case '--identity':
        options.identity = argv.shift() ?? '';
        break;
      case '--keychain':
        options.keychain = argv.shift() ?? '';
        break;
      case '-h':
      case '--help':
        console.log(
          'Usage: node scripts/finalize-macos.mjs --app PATH --mode adhoc|developer-id [--version VERSION] [--arch arm64|x64] [--output-dir DIR] [--entitlements FILE] [--identity NAME] [--keychain PATH]'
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

function runTool(command, args, secrets = []) {
  const display = [command, ...args.map((arg) => redactText(String(arg), secrets))].join(' ');
  console.log(`+ ${display}`);
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    env: process.env
  });
  if (result.error) {
    throw new Error(`${command} could not run: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
    throw new Error(
      `${display} failed (${result.status ?? 'signal'})${detail ? `:\n${redactText(detail, secrets)}` : ''}`
    );
  }
  return result.stdout ?? '';
}

function validateOptions(options) {
  if (options.mode !== 'adhoc' && options.mode !== 'developer-id') {
    fail(`unsupported signing mode: ${options.mode || '(empty)'}`);
  }
  if (!isMacArchitecture(options.arch)) {
    fail(`unsupported macOS architecture: ${options.arch || '(empty)'}`);
  }
  const app = resolve(options.app);
  if (!options.app || !existsSync(app) || !statSync(app).isDirectory()) {
    fail(`Cartapacio.app directory is missing: ${options.app || '(empty)'}`);
  }
  for (const required of [
    join('Contents', 'Info.plist'),
    join('Contents', 'MacOS', 'Cartapacio')
  ]) {
    if (!existsSync(join(app, required))) {
      fail(`Cartapacio.app is missing ${required}`);
    }
  }
  const entitlements = resolve(options.entitlements);
  if (!existsSync(entitlements) || !statSync(entitlements).isFile()) {
    fail(`hardened-runtime entitlements are missing: ${entitlements}`);
  }
  return { app, entitlements };
}

function developerIdCredentials(options) {
  const identity = options.identity.trim();
  const appleId = (process.env.MACOS_NOTARY_APPLE_ID ?? '').trim();
  const teamId = (process.env.MACOS_NOTARY_TEAM_ID ?? '').trim();
  const password = process.env.MACOS_NOTARY_PASSWORD ?? '';
  const missing = [];
  if (!identity) missing.push('MACOS_SIGNING_IDENTITY');
  if (!appleId) missing.push('MACOS_NOTARY_APPLE_ID');
  if (!teamId) missing.push('MACOS_NOTARY_TEAM_ID');
  if (!password) missing.push('MACOS_NOTARY_PASSWORD');
  if (missing.length > 0) {
    throw new Error(`Missing macOS signing/notarization credentials: ${missing.join(', ')}`);
  }
  const secrets = [
    password,
    ...(process.env.MACOS_CERTIFICATE_PASSWORD ? [process.env.MACOS_CERTIFICATE_PASSWORD] : [])
  ];
  return { identity, appleId, teamId, password, secrets };
}

function verifyCodesign(app) {
  runTool('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app]);
}

function signAdhoc(app, entitlements) {
  runTool('codesign', ['--force', '--deep', '--sign', '-', '--entitlements', entitlements, app]);
  verifyCodesign(app);
}

function signDeveloperId(app, entitlements, credentials, keychain) {
  const args = [
    '--force',
    '--deep',
    '--options',
    'runtime',
    '--timestamp',
    '--entitlements',
    entitlements,
    '--sign',
    credentials.identity
  ];
  if (keychain) args.push('--keychain', keychain);
  args.push(app);
  runTool('codesign', args, credentials.secrets);
  verifyCodesign(app);
}

function notarizeAndStaple(app, credentials) {
  const work = mkdtempSync(join(tmpdir(), 'cartapacio-macos-notarize-'));
  try {
    const archive = join(work, 'Cartapacio-notarize.zip');
    runTool('ditto', ['-c', '-k', '--keepParent', app, archive]);
    runTool(
      'xcrun',
      [
        'notarytool',
        'submit',
        archive,
        '--apple-id',
        credentials.appleId,
        '--team-id',
        credentials.teamId,
        '--password',
        credentials.password,
        '--wait'
      ],
      credentials.secrets
    );
    runTool('xcrun', ['stapler', 'staple', app], credentials.secrets);
    runTool('xcrun', ['stapler', 'validate', app], credentials.secrets);
    runTool('spctl', ['--assess', '--type', 'execute', '--verbose=4', app], credentials.secrets);
    verifyCodesign(app);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function createZip(app, options, secrets) {
  const outputDir = resolve(options.outputDir);
  mkdirSync(outputDir, { recursive: true });
  const zipName = `Cartapacio-${options.version}-${options.arch}.zip`;
  const zipPath = join(outputDir, zipName);
  rmSync(zipPath, { force: true });
  rmSync(`${zipPath}.sha256`, { force: true });
  runTool('ditto', ['-c', '-k', '--keepParent', app, zipPath], secrets);
  if (!existsSync(zipPath)) {
    throw new Error(`ditto did not create ${zipName}`);
  }
  const digest = createHash('sha256').update(readFileSync(zipPath)).digest('hex');
  writeFileSync(`${zipPath}.sha256`, `${digest}  ${basename(zipPath)}\n`);
  return zipPath;
}

function finalize(options) {
  const { app, entitlements } = validateOptions(options);
  let credentials = null;
  if (options.mode === 'developer-id') {
    credentials = developerIdCredentials(options);
  }
  const secrets = credentials?.secrets ?? [];
  if (options.mode === 'adhoc') {
    signAdhoc(app, entitlements);
  } else {
    signDeveloperId(app, entitlements, credentials, options.keychain);
    notarizeAndStaple(app, credentials);
  }
  const zipPath = createZip(app, options, secrets);
  console.log(`Finalized macOS ${options.mode} package: ${basename(zipPath)}`);
  console.log(`Checksum written: ${basename(zipPath)}.sha256`);
}

try {
  const options = parseArgs(process.argv.slice(2));
  finalize(options);
} catch (error) {
  const secrets = [
    process.env.MACOS_NOTARY_PASSWORD ?? '',
    process.env.MACOS_CERTIFICATE_PASSWORD ?? ''
  ];
  fail(error instanceof Error ? error.message : String(error), secrets);
}
