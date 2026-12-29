import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { nodeTsArgs } from '../helpers/tsx.js';

const ROOT = process.cwd();
const temps: string[] = [];

function tempDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function run(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? ROOT,
    encoding: 'utf8',
    env: options.env ?? process.env
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function shippedLocales(): string[] {
  return readFileSync(join(ROOT, 'po', 'LINGUAS'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

function createMacFixture(): {
  electronApp: string;
  outDir: string;
  outputDir: string;
} {
  const base = tempDir('macos-stage');
  const electronApp = join(base, 'electron-dist', 'Electron.app');
  mkdirSync(join(electronApp, 'Contents', 'MacOS'), { recursive: true });
  mkdirSync(join(electronApp, 'Contents', 'Resources'), { recursive: true });
  mkdirSync(join(electronApp, 'Contents', 'Frameworks', 'Electron Framework.framework'), {
    recursive: true
  });
  writeFileSync(join(electronApp, 'Contents', 'MacOS', 'Electron'), '#!/bin/sh\necho electron\n');
  chmodSync(join(electronApp, 'Contents', 'MacOS', 'Electron'), 0o755);
  writeFileSync(
    join(electronApp, 'Contents', 'Info.plist'),
    '<?xml version="1.0"?><plist><dict><key>CFBundleName</key><string>Electron</string></dict></plist>\n'
  );
  writeFileSync(join(electronApp, 'Contents', 'Resources', 'default_app.asar'), 'default');
  writeFileSync(
    join(
      electronApp,
      'Contents',
      'Frameworks',
      'Electron Framework.framework',
      'Electron Framework'
    ),
    'framework\n'
  );

  const outDir = join(base, 'out');
  mkdirSync(join(outDir, 'main'), { recursive: true });
  mkdirSync(join(outDir, 'preload'), { recursive: true });
  mkdirSync(join(outDir, 'renderer'), { recursive: true });
  writeFileSync(join(outDir, 'main', 'index.js'), '// main\n');
  writeFileSync(join(outDir, 'main', 'worker.js'), '// worker\n');
  writeFileSync(
    join(outDir, 'main', 'mcp.js'),
    "if (process.argv.includes('--version')) console.log('cartapacio-mcp 1.2.3');\n"
  );
  writeFileSync(join(outDir, 'preload', 'index.cjs'), '// preload\n');
  writeFileSync(join(outDir, 'renderer', 'index.html'), '<!doctype html>\n');
  return { electronApp, outDir, outputDir: join(base, 'dist') };
}

function createFakeMacTools(base: string): { bin: string; log: string } {
  const bin = join(base, 'fake-bin');
  mkdirSync(bin, { recursive: true });
  const log = join(base, 'fake-tools.log');
  const logger = `printf '%s' "$(basename "$0")" >> "$FAKE_TOOL_LOG"
for arg in "$@"; do printf '\\t%s' "$arg" >> "$FAKE_TOOL_LOG"; done
printf '\\n' >> "$FAKE_TOOL_LOG"
`;
  const tools: Record<string, string> = {
    codesign: `#!/usr/bin/env bash
set -euo pipefail
${logger}
if [ "\${FAKE_CODESIGN_FAIL:-0}" = "1" ]; then
  printf 'codesign rejected signature\\n' >&2
  exit 1
fi
`,
    spctl: `#!/usr/bin/env bash
set -euo pipefail
${logger}
if [ "\${FAKE_SPCTL_FAIL:-0}" = "1" ]; then
  printf 'spctl rejected app\\n' >&2
  exit 1
fi
`,
    ditto: `#!/usr/bin/env bash
set -euo pipefail
${logger}
last="\${!#}"
case " $* " in
  *" -c -k --keepParent "*) printf 'fake-macos-zip' > "$last" ;;
esac
`,
    xcrun: `#!/usr/bin/env bash
set -euo pipefail
${logger}
if [ "\${FAKE_NOTARY_FAIL:-0}" = "1" ] && [ "\${1:-}" = "notarytool" ]; then
  printf 'notary rejected credentials: %s\\n' "$*" >&2
  exit 1
fi
`
  };
  for (const [name, script] of Object.entries(tools)) {
    const path = join(bin, name);
    writeFileSync(path, script);
    chmodSync(path, 0o755);
  }
  return { bin, log };
}

function toolEnv(bin: string, log: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('MACOS_')) delete env[key];
  }
  return {
    ...env,
    PATH: `${bin}:${process.env.PATH ?? '/usr/bin:/bin'}`,
    FAKE_TOOL_LOG: log,
    ...extra
  };
}

function createMinimalApp(base: string): string {
  const app = join(base, 'Cartapacio.app');
  mkdirSync(join(app, 'Contents', 'MacOS'), { recursive: true });
  mkdirSync(join(app, 'Contents', 'Resources'), { recursive: true });
  writeFileSync(join(app, 'Contents', 'Info.plist'), '<plist/>\n');
  writeFileSync(join(app, 'Contents', 'MacOS', 'Cartapacio'), '#!/bin/sh\nexit 0\n');
  chmodSync(join(app, 'Contents', 'MacOS', 'Cartapacio'), 0o755);
  return app;
}

function callLines(log: string): string[][] {
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8')
    .split(/\r?\n/u)
    .filter((line) => line !== '')
    .map((line) => line.split('\t'));
}

describe.skipIf(process.platform === 'win32')('macOS app bundle staging', () => {
  it('stages a Cartapacio.app fixture with identity, icon, resources, locales, license, and MCP launcher', () => {
    const fixture = createMacFixture();
    const result = run(process.execPath, [
      ...nodeTsArgs('scripts/release/macos/package-macos.ts'),
      '--arch',
      'arm64',
      '--version',
      '1.2.3',
      '--electron-app',
      fixture.electronApp,
      '--out-dir',
      fixture.outDir,
      '--output',
      fixture.outputDir,
      '--skip-build'
    ]);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Staged macOS app: Cartapacio.app');

    const app = join(fixture.outputDir, 'Cartapacio.app');
    const contents = join(app, 'Contents');
    const executable = join(contents, 'MacOS', 'Cartapacio');
    expect(existsSync(executable)).toBe(true);
    expect(statSync(executable).mode & 0o111).toBeGreaterThan(0);
    expect(readFileSync(executable, 'utf8')).toContain('echo electron');
    expect(existsSync(join(contents, 'MacOS', 'Electron'))).toBe(false);
    expect(existsSync(join(contents, 'Resources', 'default_app.asar'))).toBe(false);
    expect(
      existsSync(join(contents, 'Frameworks', 'Electron Framework.framework', 'Electron Framework'))
    ).toBe(true);

    const plist = readFileSync(join(contents, 'Info.plist'), 'utf8');
    for (const expected of [
      '<key>CFBundleIdentifier</key>\n  <string>io.github.cartapacio.Cartapacio</string>',
      '<key>CFBundleName</key>\n  <string>Cartapacio</string>',
      '<key>CFBundleDisplayName</key>\n  <string>Cartapacio</string>',
      '<key>CFBundleExecutable</key>\n  <string>Cartapacio</string>',
      '<key>CFBundleIconFile</key>\n  <string>Cartapacio.icns</string>',
      '<key>CFBundleShortVersionString</key>\n  <string>1.2.3</string>',
      '<key>CFBundleVersion</key>\n  <string>1.2.3</string>',
      '<string>public.folder</string>'
    ]) {
      expect(plist, expected).toContain(expected);
    }
    expect(plist).not.toContain('@VERSION@');
    expect(plist).not.toContain('Electron');

    const icon = join(contents, 'Resources', 'Cartapacio.icns');
    expect(readFileSync(icon).subarray(0, 4).toString('ascii')).toBe('icns');
    expect(readFileSync(icon).equals(readFileSync(join(ROOT, 'assets', 'app-icon.icns')))).toBe(
      true
    );
    expect(readFileSync(join(contents, 'Resources', 'LICENSE'), 'utf8')).toBe(
      readFileSync(join(ROOT, 'LICENSE'), 'utf8')
    );

    const appResources = join(contents, 'Resources', 'app');
    const packageJson = JSON.parse(readFileSync(join(appResources, 'package.json'), 'utf8')) as {
      name: string;
      productName: string;
      version: string;
      main: string;
      type: string;
    };
    expect(packageJson).toMatchObject({
      name: 'cartapacio',
      productName: 'Cartapacio',
      version: '1.2.3',
      main: 'out/main/index.js',
      type: 'module'
    });
    for (const file of [
      'out/main/index.js',
      'out/main/worker.js',
      'out/main/mcp.js',
      'out/preload/index.cjs',
      'out/renderer/index.html'
    ]) {
      expect(existsSync(join(appResources, file)), file).toBe(true);
    }
    for (const locale of shippedLocales()) {
      expect(
        existsSync(join(contents, 'Resources', 'locale', `cartapacio.${locale}.json`)),
        locale
      ).toBe(true);
      expect(
        existsSync(join(contents, 'Resources', 'locale', locale, 'LC_MESSAGES', 'cartapacio.mo')),
        locale
      ).toBe(true);
    }

    const mcpLauncher = join(contents, 'MacOS', 'cartapacio-mcp');
    expect(existsSync(mcpLauncher)).toBe(true);
    expect(statSync(mcpLauncher).mode & 0o111).toBeGreaterThan(0);
    const launcherText = readFileSync(mcpLauncher, 'utf8');
    expect(launcherText).toContain('../Resources/app/out/main/mcp.js');
    expect(launcherText).toContain('Node.js 22 or newer is required for cartapacio-mcp');
    const mcpVersion = run(mcpLauncher, ['--version']);
    expect(mcpVersion.status, mcpVersion.stderr).toBe(0);
    expect(mcpVersion.stdout).toContain('cartapacio-mcp 1.2.3');

    const entitlements = readFileSync(
      join(ROOT, 'packaging', 'macos', 'entitlements.plist'),
      'utf8'
    );
    expect(entitlements).toContain('com.apple.security.cs.allow-jit');
    expect(entitlements).toContain('com.apple.security.cs.allow-unsigned-executable-memory');
    expect(entitlements).toContain('com.apple.security.cs.allow-dyld-environment-variables');
    expect(readFileSync(join(ROOT, 'packaging', 'macos', 'Info.plist.in'), 'utf8')).toContain(
      '@BUNDLE_ID@'
    );
  });

  it('rejects invalid architectures, missing icons, and incomplete Electron fixtures before producing an app', () => {
    const fixture = createMacFixture();
    const invalid = run(process.execPath, [
      ...nodeTsArgs('scripts/release/macos/package-macos.ts'),
      '--arch',
      'ppc',
      '--electron-app',
      fixture.electronApp,
      '--out-dir',
      fixture.outDir,
      '--output',
      fixture.outputDir,
      '--skip-build'
    ]);
    expect(invalid.status).not.toBe(0);
    expect(invalid.stderr).toContain('unsupported macOS architecture');

    mkdirSync(fixture.outputDir, { recursive: true });
    const missingIcon = join(fixture.outputDir, 'missing.icns');
    writeFileSync(missingIcon, 'not an icon');
    const badIcon = run(process.execPath, [
      ...nodeTsArgs('scripts/release/macos/package-macos.ts'),
      '--arch',
      'arm64',
      '--electron-app',
      fixture.electronApp,
      '--out-dir',
      fixture.outDir,
      '--output',
      fixture.outputDir,
      '--icon',
      missingIcon,
      '--skip-build'
    ]);
    expect(badIcon.status).not.toBe(0);
    expect(badIcon.stderr).toContain('not an .icns file');

    rmSync(join(fixture.electronApp, 'Contents', 'MacOS', 'Electron'));
    const missingExecutable = run(process.execPath, [
      ...nodeTsArgs('scripts/release/macos/package-macos.ts'),
      '--arch',
      'arm64',
      '--electron-app',
      fixture.electronApp,
      '--out-dir',
      fixture.outDir,
      '--output',
      fixture.outputDir,
      '--skip-build'
    ]);
    expect(missingExecutable.status).not.toBe(0);
    expect(missingExecutable.stderr).toContain('Electron.app executable is missing');
    expect(existsSync(join(fixture.outputDir, 'Cartapacio.app'))).toBe(false);
  });
});

describe.skipIf(process.platform === 'win32')('macOS native finalization', () => {
  it('ad-hoc signs, verifies, zips, and checksums without calling notarization tools', () => {
    const base = tempDir('macos-adhoc');
    const app = createMinimalApp(base);
    const outputDir = join(base, 'dist');
    const tools = createFakeMacTools(base);
    const result = run(
      process.execPath,
      [
        ...nodeTsArgs('scripts/release/macos/finalize-macos.ts'),
        '--mode',
        'adhoc',
        '--app',
        app,
        '--version',
        '1.2.3',
        '--arch',
        'arm64',
        '--output-dir',
        outputDir
      ],
      { env: toolEnv(tools.bin, tools.log) }
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Finalized macOS adhoc package: Cartapacio-1.2.3-arm64.zip');
    const calls = callLines(tools.log);
    const entitlements = join(ROOT, 'packaging', 'macos', 'entitlements.plist');
    expect(calls).toContainEqual([
      'codesign',
      '--force',
      '--deep',
      '--sign',
      '-',
      '--entitlements',
      entitlements,
      app
    ]);
    expect(calls).toContainEqual([
      'codesign',
      '--verify',
      '--deep',
      '--strict',
      '--verbose=2',
      app
    ]);
    const zipPath = join(outputDir, 'Cartapacio-1.2.3-arm64.zip');
    expect(calls).toContainEqual(['ditto', '-c', '-k', '--keepParent', app, zipPath]);
    expect(calls.some((call) => call[0] === 'xcrun' || call[0] === 'spctl')).toBe(false);
    expect(existsSync(zipPath)).toBe(true);
    const digest = createHash('sha256').update(readFileSync(zipPath)).digest('hex');
    expect(readFileSync(`${zipPath}.sha256`, 'utf8')).toBe(
      `${digest}  Cartapacio-1.2.3-arm64.zip\n`
    );
    expect(
      readFileSync(join(ROOT, 'scripts', 'release', 'macos', 'finalize-macos.ts'), 'utf8')
    ).not.toMatch(/hdiutil|\.dmg|\bDMG\b/u);
  });

  it('Developer ID signs with hardened runtime, notarizes, staples, verifies, and redacts secrets', () => {
    const base = tempDir('macos-developer-id');
    const app = createMinimalApp(base);
    const outputDir = join(base, 'dist');
    const tools = createFakeMacTools(base);
    const secret = 'super-secret-notary-password';
    const identity = 'Developer ID Application: Example Corp (TEAM123)';
    const result = run(
      process.execPath,
      [
        ...nodeTsArgs('scripts/release/macos/finalize-macos.ts'),
        '--mode',
        'developer-id',
        '--app',
        app,
        '--version',
        '1.2.3',
        '--arch',
        'x64',
        '--output-dir',
        outputDir,
        '--keychain',
        '/tmp/cartapacio.keychain-db'
      ],
      {
        env: toolEnv(tools.bin, tools.log, {
          MACOS_SIGNING_IDENTITY: identity,
          MACOS_NOTARY_APPLE_ID: 'release@example.com',
          MACOS_NOTARY_TEAM_ID: 'TEAM123',
          MACOS_NOTARY_PASSWORD: secret
        })
      }
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('--password [REDACTED]');
    expect(result.stdout).not.toContain(secret);
    expect(result.stderr).not.toContain(secret);
    const calls = callLines(tools.log);
    const entitlements = join(ROOT, 'packaging', 'macos', 'entitlements.plist');
    expect(calls).toContainEqual([
      'codesign',
      '--force',
      '--deep',
      '--options',
      'runtime',
      '--timestamp',
      '--entitlements',
      entitlements,
      '--sign',
      identity,
      '--keychain',
      '/tmp/cartapacio.keychain-db',
      app
    ]);
    const notary = calls.find((call) => call[0] === 'xcrun' && call[1] === 'notarytool');
    expect(notary).toBeTruthy();
    expect(notary?.slice(2, 4)).toEqual([
      'submit',
      expect.stringMatching(/Cartapacio-notarize\.zip$/u)
    ]);
    expect(notary).toEqual(
      expect.arrayContaining([
        '--apple-id',
        'release@example.com',
        '--team-id',
        'TEAM123',
        '--password',
        secret,
        '--wait'
      ])
    );
    expect(calls).toContainEqual(['xcrun', 'stapler', 'staple', app]);
    expect(calls).toContainEqual(['xcrun', 'stapler', 'validate', app]);
    expect(calls).toContainEqual(['spctl', '--assess', '--type', 'execute', '--verbose=4', app]);
    expect(calls).toContainEqual([
      'codesign',
      '--verify',
      '--deep',
      '--strict',
      '--verbose=2',
      app
    ]);
    const zipPath = join(outputDir, 'Cartapacio-1.2.3-x64.zip');
    expect(calls).toContainEqual(['ditto', '-c', '-k', '--keepParent', app, zipPath]);
    expect(existsSync(zipPath)).toBe(true);
    expect(existsSync(`${zipPath}.sha256`)).toBe(true);
  });

  it('fails closed when signing or notarization credentials are missing before running tools', () => {
    const base = tempDir('macos-missing-secrets');
    const app = createMinimalApp(base);
    const outputDir = join(base, 'dist');
    const tools = createFakeMacTools(base);
    const result = run(
      process.execPath,
      [
        ...nodeTsArgs('scripts/release/macos/finalize-macos.ts'),
        '--mode',
        'developer-id',
        '--app',
        app,
        '--output-dir',
        outputDir
      ],
      { env: toolEnv(tools.bin, tools.log) }
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Missing macOS signing/notarization credentials');
    for (const name of [
      'MACOS_SIGNING_IDENTITY',
      'MACOS_NOTARY_APPLE_ID',
      'MACOS_NOTARY_TEAM_ID',
      'MACOS_NOTARY_PASSWORD'
    ]) {
      expect(result.stderr).toContain(name);
    }
    expect(callLines(tools.log)).toEqual([]);
    expect(existsSync(join(outputDir, 'Cartapacio-1.0.0-x64.zip'))).toBe(false);
  });

  it('redacts notarization secrets when notarytool fails and skips stapling or ZIP output', () => {
    const base = tempDir('macos-notary-failure');
    const app = createMinimalApp(base);
    const outputDir = join(base, 'dist');
    const tools = createFakeMacTools(base);
    const secret = 'another-secret-value';
    const result = run(
      process.execPath,
      [
        ...nodeTsArgs('scripts/release/macos/finalize-macos.ts'),
        '--mode',
        'developer-id',
        '--app',
        app,
        '--version',
        '2.0.0',
        '--arch',
        'arm64',
        '--output-dir',
        outputDir,
        '--identity',
        'Developer ID Application: Example Corp (TEAM123)'
      ],
      {
        env: toolEnv(tools.bin, tools.log, {
          MACOS_NOTARY_APPLE_ID: 'release@example.com',
          MACOS_NOTARY_TEAM_ID: 'TEAM123',
          MACOS_NOTARY_PASSWORD: secret,
          FAKE_NOTARY_FAIL: '1'
        })
      }
    );
    expect(result.status).not.toBe(0);
    const combined = `${result.stdout}\n${result.stderr}`;
    expect(combined).not.toContain(secret);
    expect(combined).toContain('[REDACTED]');
    const calls = callLines(tools.log);
    expect(calls.some((call) => call[1] === 'notarytool')).toBe(true);
    expect(calls.some((call) => call[1] === 'stapler')).toBe(false);
    expect(existsSync(join(outputDir, 'Cartapacio-2.0.0-arm64.zip'))).toBe(false);
  });
});
