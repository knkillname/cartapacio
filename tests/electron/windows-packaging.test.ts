import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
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

function mustRun(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}
): string {
  const result = run(command, args, options);
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} failed (${result.status}): ${result.stdout}\n${result.stderr}`
    );
  }
  return result.stdout;
}

function shippedLocales(): string[] {
  return readFileSync(join(ROOT, 'po', 'LINGUAS'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function createWindowsFixture(label = 'windows-stage'): {
  electronDist: string;
  outDir: string;
  outputDir: string;
} {
  const base = tempDir(label);
  const electronDist = join(base, 'electron-dist');
  mkdirSync(join(electronDist, 'resources'), { recursive: true });
  mkdirSync(join(electronDist, 'locales'), { recursive: true });
  writeFileSync(join(electronDist, 'electron.exe'), 'MZ fake electron\n');
  writeFileSync(join(electronDist, 'ffmpeg.dll'), 'dll\n');
  writeFileSync(join(electronDist, 'resources', 'default_app.asar'), 'default');
  writeFileSync(join(electronDist, 'locales', 'en-US.pak'), 'pak\n');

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
  return { electronDist, outDir, outputDir: join(base, 'dist') };
}

function stageWindows(fixture: ReturnType<typeof createWindowsFixture>, extra: string[] = []) {
  const result = run(process.execPath, [
    ...nodeTsArgs('scripts/release/windows/package-windows.ts'),
    '--arch',
    'x64',
    '--version',
    '1.2.3',
    '--electron-dist',
    fixture.electronDist,
    '--out-dir',
    fixture.outDir,
    '--output',
    fixture.outputDir,
    '--skip-build',
    ...extra
  ]);
  expect(result.status, result.stderr).toBe(0);
  return result;
}

function createFakeSigntool(base: string): { path: string; log: string } {
  const bin = join(base, 'fake-signing');
  mkdirSync(bin, { recursive: true });
  const path = join(bin, 'signtool');
  const log = join(base, 'signtool.log');
  writeFileSync(
    path,
    `#!/usr/bin/env bash
set -euo pipefail
action="\${1:-}"
printf '%s' "$action" >> "\${FAKE_SIGNTOOL_LOG:?}"
shift || true
for arg in "$@"; do printf '\\t%s' "$arg" >> "\${FAKE_SIGNTOOL_LOG:?}"; done
printf '\\n' >> "\${FAKE_SIGNTOOL_LOG:?}"
if [ "\${FAKE_SIGNTOOL_SIGN_FAIL:-0}" = "1" ] && [ "$action" = "sign" ]; then
  exit 1
fi
if [ "\${FAKE_SIGNTOOL_VERIFY_FAIL:-0}" = "1" ] && [ "$action" = "verify" ]; then
  exit 1
fi
`
  );
  chmodSync(path, 0o755);
  return { path, log };
}

function toolEnv(signtool: string, log: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('WINDOWS_')) delete env[key];
  }
  return {
    ...env,
    FAKE_SIGNTOOL_LOG: log,
    WINDOWS_SIGNTOOL: signtool,
    ...extra
  };
}

describe.skipIf(process.platform === 'win32')('Windows portable bundle staging', () => {
  it('stages Cartapacio-win32-x64 with executable, resources, locales, license, icon, MCP wrapper, and deterministic ZIP', () => {
    const fixture = createWindowsFixture();
    const result = stageWindows(fixture);
    expect(result.stdout).toContain('Staged Windows bundle: Cartapacio-win32-x64');
    expect(result.stdout).toContain(
      'Created deterministic Windows ZIP: Cartapacio-1.2.3-win32-x64.zip'
    );

    const bundle = join(fixture.outputDir, 'Cartapacio-win32-x64');
    expect(readFileSync(join(bundle, 'Cartapacio.exe'), 'utf8')).toBe('MZ fake electron\n');
    expect(existsSync(join(bundle, 'electron.exe'))).toBe(false);
    expect(existsSync(join(bundle, 'resources', 'default_app.asar'))).toBe(false);
    expect(existsSync(join(bundle, 'ffmpeg.dll'))).toBe(true);
    expect(existsSync(join(bundle, 'locales', 'en-US.pak'))).toBe(true);
    expect(
      readFileSync(join(bundle, 'Cartapacio.ico')).equals(
        readFileSync(join(ROOT, 'assets', 'app-icon.ico'))
      )
    ).toBe(true);
    expect(readFileSync(join(bundle, 'LICENSE'), 'utf8')).toBe(
      readFileSync(join(ROOT, 'LICENSE'), 'utf8')
    );

    const packageJson = JSON.parse(
      readFileSync(join(bundle, 'resources', 'app', 'package.json'), 'utf8')
    ) as { name: string; productName: string; version: string; main: string; type: string };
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
      expect(existsSync(join(bundle, 'resources', 'app', file)), file).toBe(true);
    }
    for (const locale of shippedLocales()) {
      const catalog = join(bundle, 'resources', 'locale', `cartapacio.${locale}.json`);
      expect(existsSync(catalog), locale).toBe(true);
      expect((JSON.parse(readFileSync(catalog, 'utf8')) as { locale: string }).locale).toBe(locale);
    }

    const mcp = readFileSync(join(bundle, 'cartapacio-mcp.cmd'), 'utf8');
    for (const token of [
      'resources\\app\\out\\main\\mcp.js',
      'where node',
      'Node.js 22 or newer is required for cartapacio-mcp',
      'if %NODE_MAJOR% LSS 22',
      'node "%ENTRY%" %*'
    ]) {
      expect(mcp, token).toContain(token);
    }

    const zip = join(fixture.outputDir, 'Cartapacio-1.2.3-win32-x64.zip');
    expect(existsSync(zip)).toBe(true);
    expect(readFileSync(`${zip}.sha256`, 'utf8')).toBe(
      `${sha256(zip)}  Cartapacio-1.2.3-win32-x64.zip\n`
    );
    expect(mustRun('unzip', ['-tq', zip])).toContain('No errors detected');
    const listing = mustRun('unzip', ['-Z1', zip]);
    for (const expected of [
      'Cartapacio-win32-x64/Cartapacio.exe',
      'Cartapacio-win32-x64/Cartapacio.ico',
      'Cartapacio-win32-x64/LICENSE',
      'Cartapacio-win32-x64/cartapacio-mcp.cmd',
      'Cartapacio-win32-x64/resources/app/package.json',
      'Cartapacio-win32-x64/resources/app/out/main/mcp.js',
      'Cartapacio-win32-x64/resources/locale/cartapacio.es.json'
    ]) {
      expect(listing, expected).toContain(expected);
    }

    const second = createWindowsFixture('windows-stage-repeat');
    stageWindows(second);
    const zip2 = join(second.outputDir, 'Cartapacio-1.2.3-win32-x64.zip');
    expect(readFileSync(zip).equals(readFileSync(zip2))).toBe(true);
  });

  it('supports stage-only output and rejects invalid architectures, icons, and incomplete Electron fixtures', () => {
    const fixture = createWindowsFixture('windows-stage-only');
    stageWindows(fixture, ['--stage-only']);
    expect(existsSync(join(fixture.outputDir, 'Cartapacio-win32-x64', 'Cartapacio.exe'))).toBe(
      true
    );
    expect(existsSync(join(fixture.outputDir, 'Cartapacio-1.2.3-win32-x64.zip'))).toBe(false);

    const invalidArch = run(process.execPath, [
      ...nodeTsArgs('scripts/release/windows/package-windows.ts'),
      '--arch',
      'arm64',
      '--electron-dist',
      fixture.electronDist,
      '--out-dir',
      fixture.outDir,
      '--output',
      fixture.outputDir,
      '--skip-build'
    ]);
    expect(invalidArch.status).not.toBe(0);
    expect(invalidArch.stderr).toContain('unsupported Windows architecture');

    const badIcon = join(fixture.outputDir, 'bad.ico');
    mkdirSync(fixture.outputDir, { recursive: true });
    writeFileSync(badIcon, 'not an icon');
    const invalidIcon = run(process.execPath, [
      ...nodeTsArgs('scripts/release/windows/package-windows.ts'),
      '--electron-dist',
      fixture.electronDist,
      '--out-dir',
      fixture.outDir,
      '--output',
      join(fixture.outputDir, 'invalid-icon'),
      '--icon',
      badIcon,
      '--skip-build'
    ]);
    expect(invalidIcon.status).not.toBe(0);
    expect(invalidIcon.stderr).toContain('not a .ico file');

    rmSync(join(fixture.electronDist, 'electron.exe'));
    const missingExe = run(process.execPath, [
      ...nodeTsArgs('scripts/release/windows/package-windows.ts'),
      '--electron-dist',
      fixture.electronDist,
      '--out-dir',
      fixture.outDir,
      '--output',
      join(fixture.outputDir, 'missing-exe'),
      '--skip-build'
    ]);
    expect(missingExe.status).not.toBe(0);
    expect(missingExe.stderr).toContain('Electron Windows executable is missing');
  });
});

describe.skipIf(process.platform === 'win32')(
  'Windows finalization and Authenticode signing',
  () => {
    it('unsigned finalization zips a staged tree without invoking signing tools', () => {
      const fixture = createWindowsFixture();
      stageWindows(fixture, ['--stage-only']);
      const fake = createFakeSigntool(tempDir('windows-unsigned-tools'));
      const outputDir = join(tempDir('windows-unsigned-out'), 'dist');
      const result = run(
        process.execPath,
        [
          ...nodeTsArgs('scripts/release/windows/finalize-windows.ts'),
          '--mode',
          'unsigned',
          '--bundle',
          join(fixture.outputDir, 'Cartapacio-win32-x64'),
          '--version',
          '1.2.3',
          '--arch',
          'x64',
          '--output-dir',
          outputDir
        ],
        { env: toolEnv(fake.path, fake.log) }
      );
      expect(result.status, result.stderr).toBe(0);
      const zip = join(outputDir, 'Cartapacio-1.2.3-win32-x64.zip');
      expect(existsSync(zip)).toBe(true);
      expect(readFileSync(`${zip}.sha256`, 'utf8')).toBe(
        `${sha256(zip)}  Cartapacio-1.2.3-win32-x64.zip\n`
      );
      expect(existsSync(fake.log)).toBe(false);
    });

    it('signed finalization constructs signtool sign/verify commands, writes ZIP/checksum, and redacts secrets', () => {
      const fixture = createWindowsFixture();
      stageWindows(fixture, ['--stage-only']);
      const fake = createFakeSigntool(tempDir('windows-signed-tools'));
      const outputDir = join(tempDir('windows-signed-out'), 'dist');
      const password = 'super-secret-windows-password';
      const pfxBase64 = Buffer.from('fake-pfx-bytes').toString('base64');
      const result = run(
        process.execPath,
        [
          ...nodeTsArgs('scripts/release/windows/finalize-windows.ts'),
          '--mode',
          'signed',
          '--bundle',
          join(fixture.outputDir, 'Cartapacio-win32-x64'),
          '--version',
          '1.2.3',
          '--arch',
          'x64',
          '--output-dir',
          outputDir,
          '--timestamp-url',
          'https://timestamp.example.test'
        ],
        {
          env: toolEnv(fake.path, fake.log, {
            WINDOWS_CERTIFICATE_PFX: pfxBase64,
            WINDOWS_CERTIFICATE_PASSWORD: password
          })
        }
      );
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain('/p [REDACTED]');
      expect(result.stdout).not.toContain(password);
      expect(result.stdout).not.toContain(pfxBase64);
      expect(result.stderr).not.toContain(password);
      const lines = readFileSync(fake.log, 'utf8')
        .split(/\r?\n/u)
        .filter((line) => line !== '')
        .map((line) => line.split('\t'));
      const sign = lines.find((call) => call[0] === 'sign');
      expect(sign).toBeTruthy();
      expect(sign).toEqual(
        expect.arrayContaining([
          'sign',
          '/fd',
          'SHA256',
          '/td',
          'SHA256',
          '/tr',
          'https://timestamp.example.test',
          '/f',
          expect.stringMatching(/certificate\.pfx$/u),
          '/p',
          password,
          '/d',
          'Cartapacio',
          expect.stringMatching(/Cartapacio\.exe$/u)
        ])
      );
      const verify = lines.find((call) => call[0] === 'verify');
      expect(verify).toEqual(
        expect.arrayContaining([
          'verify',
          '/pa',
          '/all',
          '/v',
          expect.stringMatching(/Cartapacio\.exe$/u)
        ])
      );
      const zip = join(outputDir, 'Cartapacio-1.2.3-win32-x64.zip');
      expect(existsSync(zip)).toBe(true);
      expect(existsSync(`${zip}.sha256`)).toBe(true);
      const pfxPath = sign?.[sign.indexOf('/f') + 1];
      expect(pfxPath && existsSync(pfxPath)).toBe(false);
    });

    it('fails closed when signing credentials are missing before invoking signtool', () => {
      const fixture = createWindowsFixture();
      stageWindows(fixture, ['--stage-only']);
      const fake = createFakeSigntool(tempDir('windows-missing-tools'));
      const outputDir = join(tempDir('windows-missing-out'), 'dist');
      const result = run(
        process.execPath,
        [
          ...nodeTsArgs('scripts/release/windows/finalize-windows.ts'),
          '--mode',
          'signed',
          '--bundle',
          join(fixture.outputDir, 'Cartapacio-win32-x64'),
          '--version',
          '1.2.3',
          '--output-dir',
          outputDir
        ],
        { env: toolEnv(fake.path, fake.log) }
      );
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('Missing Windows Authenticode signing credentials');
      expect(result.stderr).toContain('WINDOWS_CERTIFICATE_PFX');
      expect(result.stderr).toContain('WINDOWS_CERTIFICATE_PASSWORD');
      expect(existsSync(fake.log)).toBe(false);
      expect(existsSync(join(outputDir, 'Cartapacio-1.2.3-win32-x64.zip'))).toBe(false);
    });

    it('redacts signing secrets when signtool fails and blocks ZIP output', () => {
      const fixture = createWindowsFixture();
      stageWindows(fixture, ['--stage-only']);
      const fake = createFakeSigntool(tempDir('windows-sign-fail'));
      const outputDir = join(tempDir('windows-sign-fail-out'), 'dist');
      const password = 'another-windows-secret';
      const result = run(
        process.execPath,
        [
          ...nodeTsArgs('scripts/release/windows/finalize-windows.ts'),
          '--mode',
          'signed',
          '--bundle',
          join(fixture.outputDir, 'Cartapacio-win32-x64'),
          '--version',
          '1.2.3',
          '--output-dir',
          outputDir
        ],
        {
          env: toolEnv(fake.path, fake.log, {
            WINDOWS_CERTIFICATE_PFX: Buffer.from('bad-pfx').toString('base64'),
            WINDOWS_CERTIFICATE_PASSWORD: password,
            FAKE_SIGNTOOL_SIGN_FAIL: '1'
          })
        }
      );
      expect(result.status).not.toBe(0);
      const combined = `${result.stdout}\n${result.stderr}`;
      expect(combined).not.toContain(password);
      expect(combined).toContain('[REDACTED]');
      expect(existsSync(join(outputDir, 'Cartapacio-1.2.3-win32-x64.zip'))).toBe(false);
    });

    it('blocks ZIP output when signtool verification fails after signing', () => {
      const fixture = createWindowsFixture();
      stageWindows(fixture, ['--stage-only']);
      const fake = createFakeSigntool(tempDir('windows-verify-fail'));
      const outputDir = join(tempDir('windows-verify-fail-out'), 'dist');
      const result = run(
        process.execPath,
        [
          ...nodeTsArgs('scripts/release/windows/finalize-windows.ts'),
          '--mode',
          'signed',
          '--bundle',
          join(fixture.outputDir, 'Cartapacio-win32-x64'),
          '--version',
          '1.2.3',
          '--output-dir',
          outputDir
        ],
        {
          env: toolEnv(fake.path, fake.log, {
            WINDOWS_CERTIFICATE_PFX: Buffer.from('bad-pfx').toString('base64'),
            WINDOWS_CERTIFICATE_PASSWORD: 'verify-secret',
            FAKE_SIGNTOOL_VERIFY_FAIL: '1'
          })
        }
      );
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('verify');
      expect(result.stdout).not.toContain('verify-secret');
      expect(existsSync(join(outputDir, 'Cartapacio-1.2.3-win32-x64.zip'))).toBe(false);
    });
  }
);
