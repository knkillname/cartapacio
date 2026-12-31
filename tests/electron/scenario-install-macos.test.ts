import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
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
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const BASH = '/bin/bash';
const temps: string[] = [];

interface ReleaseFixture {
  mirror: string;
  version: string;
}

function tempDir(label: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `cartapacio-${label}-`)));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function mustRun(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}
): string {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? ROOT,
    encoding: 'utf8',
    env: options.env ?? process.env
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} failed (${result.status}): ${result.stdout}\n${result.stderr}`
    );
  }
  return result.stdout;
}

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function createReleaseFixture(version = '1.2.3'): ReleaseFixture {
  const base = tempDir('macos-release-fixture');
  const source = join(base, 'source');
  const app = join(source, 'Cartapacio.app');
  const contents = join(app, 'Contents');
  mkdirSync(join(contents, 'MacOS'), { recursive: true });
  mkdirSync(join(contents, 'Resources', 'app', 'out', 'main'), { recursive: true });
  mkdirSync(join(contents, 'Resources', 'locale'), { recursive: true });
  writeFileSync(
    join(contents, 'Info.plist'),
    `<?xml version="1.0"?><plist><dict><key>CFBundleIdentifier</key><string>io.github.cartapacio.Cartapacio</string><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>\n`
  );
  writeFileSync(join(contents, 'MacOS', 'Cartapacio'), '#!/bin/sh\nexit 0\n');
  chmodSync(join(contents, 'MacOS', 'Cartapacio'), 0o755);
  writeFileSync(join(contents, 'Resources', 'app', 'out', 'main', 'index.js'), '// main\n');
  writeFileSync(
    join(contents, 'Resources', 'app', 'out', 'main', 'mcp.js'),
    "if (process.argv.includes('--version')) console.log('cartapacio-mcp 1.2.3');\n"
  );
  writeFileSync(
    join(contents, 'Resources', 'locale', 'cartapacio.es.json'),
    '{"locale":"es","entries":[]}\n'
  );
  writeFileSync(join(contents, 'Resources', 'LICENSE'), readFileSync(join(ROOT, 'LICENSE')));
  writeFileSync(
    join(contents, 'MacOS', 'cartapacio-mcp'),
    `#!/usr/bin/env bash
set -euo pipefail
SELF_DIR=$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd -P)
exec node "$SELF_DIR/../Resources/app/out/main/mcp.js" "$@"
`
  );
  chmodSync(join(contents, 'MacOS', 'cartapacio-mcp'), 0o755);

  const mirror = join(base, 'mirror');
  mkdirSync(mirror, { recursive: true });
  for (const arch of ['arm64', 'x64']) {
    const archiveName = `Cartapacio-${version}-${arch}.zip`;
    mustRun('zip', ['-qr', join(mirror, archiveName), 'Cartapacio.app'], { cwd: source });
    const archive = join(mirror, archiveName);
    writeFileSync(join(mirror, `${archiveName}.sha256`), `${sha256(archive)}  ${archiveName}\n`);
  }
  return { mirror, version };
}

function createMacStubs(base: string): { bin: string; log: string } {
  const bin = join(base, 'mac-stubs');
  mkdirSync(bin, { recursive: true });
  const log = join(base, 'mac-tools.log');
  const logger = `printf '%s' "$(basename "$0")" >> "$FAKE_TOOL_LOG"
for arg in "$@"; do printf '\\t%s' "$arg" >> "$FAKE_TOOL_LOG"; done
printf '\\n' >> "$FAKE_TOOL_LOG"
`;
  const scripts: Record<string, string> = {
    uname: `#!/usr/bin/env bash
set -euo pipefail
case "\${1:-}" in
  -s) printf '%s\\n' "\${FAKE_UNAME_S:-Darwin}" ;;
  -m) printf '%s\\n' "\${FAKE_UNAME_M:-arm64}" ;;
  *) exit 1 ;;
esac
`,
    codesign: `#!/usr/bin/env bash
set -euo pipefail
${logger}
if [ "\${FAKE_CODESIGN_FAIL:-0}" = "1" ]; then exit 1; fi
exit 0
`,
    ditto: `#!/usr/bin/env bash
set -euo pipefail
${logger}
if [ "\${1:-}" = "-x" ] && [ "\${2:-}" = "-k" ]; then
  mkdir -p "\${4:?}"
  exec unzip -q "\${3:?}" -d "\${4:?}"
fi
if [ "$#" -eq 2 ]; then
  exec cp -R "\${1:?}" "\${2:?}"
fi
exit 0
`
  };
  for (const [name, script] of Object.entries(scripts)) {
    const path = join(bin, name);
    writeFileSync(path, script);
    chmodSync(path, 0o755);
  }
  return { bin, log };
}

function createFakeCurl(base: string): { bin: string; log: string } {
  const bin = join(base, 'fake-curl-bin');
  mkdirSync(bin, { recursive: true });
  const log = join(base, 'curl-requests.log');
  const script = `#!/usr/bin/env bash
set -euo pipefail
out=""
url=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    -o|--output) out=$2; shift 2 ;;
    -H|--header) shift 2 ;;
    --connect-timeout|--max-time|--retry) shift 2 ;;
    -*) shift ;;
    *) url=$1; shift ;;
  esac
done
printf '%s\\n' "$url" >> "\${FAKE_CURL_LOG:?}"
if [[ "$url" == https://api.github.com/repos/*/releases/latest ]]; then
  printf '{"tag_name":"v%s"}\\n' "\${FAKE_CURL_VERSION:?}"
  exit 0
fi
if [[ "$url" =~ ^https://github.com/[^/]+/[^/]+/releases/download/(v[^/]+|dev)/(.+)$ ]]; then
  asset="\${BASH_REMATCH[2]}"
else
  exit 22
fi
source="\${FAKE_CURL_MIRROR:?}/\${asset}"
[ -f "$source" ] || exit 22
if [ -n "$out" ]; then
  /bin/cp "$source" "$out"
else
  /bin/cat "$source"
fi
`;
  writeFileSync(join(bin, 'curl'), script);
  chmodSync(join(bin, 'curl'), 0o755);
  return { bin, log };
}

function installEnv(options: {
  home: string;
  stubs: string;
  log: string;
  extra?: NodeJS.ProcessEnv;
}): NodeJS.ProcessEnv {
  return {
    PATH: `${options.stubs}:${process.env.PATH ?? '/usr/bin:/bin'}`,
    HOME: options.home,
    SHELL: '/bin/bash',
    LANG: 'C.UTF-8',
    TMPDIR: tmpdir(),
    FAKE_TOOL_LOG: options.log,
    ...options.extra
  };
}

function runInstaller(
  args: string[],
  env: NodeJS.ProcessEnv
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(BASH, [join(ROOT, 'install', 'install-macos.sh'), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function callLines(log: string): string[][] {
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8')
    .split(/\r?\n/u)
    .filter((line) => line !== '')
    .map((line) => line.split('\t'));
}

function fileSnapshot(files: string[]): Record<string, string> {
  const snapshot: Record<string, string> = {};
  for (const file of files) snapshot[file] = sha256(file);
  return snapshot;
}

describe.skipIf(process.platform === 'win32')('macOS one-line installer', () => {
  it('latest release resolves the tag, verifies checksum/signature, and installs default layout', () => {
    const home = tempDir('macos-home-latest');
    mkdirSync(home, { recursive: true });
    const fixture = createReleaseFixture();
    const stubs = createMacStubs(tempDir('macos-stubs-latest'));
    const fakeCurl = createFakeCurl(tempDir('macos-curl-latest'));
    const result = runInstaller(
      [],
      installEnv({
        home,
        stubs: `${fakeCurl.bin}:${stubs.bin}`,
        log: stubs.log,
        extra: {
          SHELL: '/bin/zsh',
          FAKE_CURL_LOG: fakeCurl.log,
          FAKE_CURL_MIRROR: fixture.mirror,
          FAKE_CURL_VERSION: fixture.version
        }
      })
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Downloading Cartapacio (1.2.3)...');
    expect(result.stdout).toContain('Verifying SHA-256 checksum...');
    expect(result.stdout).toContain('Verifying code signature...');
    expect(result.stdout).toContain('ad-hoc signed and not notarized');
    expect(result.stdout).toContain('Open Anyway');
    expect(result.stdout).toContain(`Installing Cartapacio in ${join(home, 'Applications')}...`);
    expect(result.stdout).toContain('Cartapacio installed successfully.');

    const requests = readFileSync(fakeCurl.log, 'utf8');
    expect(requests).toContain(
      'https://api.github.com/repos/knkillname/cartapacio/releases/latest'
    );
    expect(requests).toContain(
      'https://github.com/knkillname/cartapacio/releases/download/v1.2.3/Cartapacio-1.2.3-arm64.zip'
    );
    expect(requests).toContain(
      'https://github.com/knkillname/cartapacio/releases/download/v1.2.3/Cartapacio-1.2.3-arm64.zip.sha256'
    );

    const prefix = join(home, 'Applications');
    const app = join(prefix, 'Cartapacio.app');
    expect(existsSync(join(app, 'Contents', 'MacOS', 'Cartapacio'))).toBe(true);
    const mcp = join(prefix, 'bin', 'cartapacio-mcp');
    expect(existsSync(mcp)).toBe(true);
    expect(statSync(mcp).mode & 0o111).toBeGreaterThan(0);
    const mcpVersion = spawnSync(mcp, ['--version'], {
      encoding: 'utf8',
      env: installEnv({ home, stubs: stubs.bin, log: stubs.log })
    });
    expect(mcpVersion.status, mcpVersion.stderr).toBe(0);
    expect(mcpVersion.stdout).toContain('cartapacio-mcp 1.2.3');

    const rc = readFileSync(join(home, '.zshrc'), 'utf8');
    expect(rc).toContain('# Added by the Cartapacio installer');
    expect(rc).toContain(`*":${join(prefix, 'bin')}:"*) ;;`);
    expect(rc).toContain(`*) export PATH="${join(prefix, 'bin')}:$PATH" ;;`);

    const calls = callLines(stubs.log);
    expect(
      calls.some(
        (call) =>
          call[0] === 'codesign' &&
          call.includes('--verify') &&
          call.includes('--deep') &&
          call.includes('--strict') &&
          call.some((arg) => arg.endsWith('/Cartapacio.app'))
      )
    ).toBe(true);
    expect(calls.some((call) => call[0] === 'spctl' || call[0] === 'xcrun')).toBe(false);
    expect(
      calls.some((call) => call[0] === 'ditto' && call.includes('-x') && call.includes('-k'))
    ).toBe(true);
  });

  it('dev installation uses Cartapacio-dev assets with a warning and rejects pinned versions', () => {
    const home = tempDir('macos-home-dev');
    mkdirSync(home, { recursive: true });
    const fixture = createReleaseFixture('dev');
    const stubs = createMacStubs(tempDir('macos-stubs-dev'));
    const fakeCurl = createFakeCurl(tempDir('macos-curl-dev'));
    const env = installEnv({
      home,
      stubs: `${fakeCurl.bin}:${stubs.bin}`,
      log: stubs.log,
      extra: {
        SHELL: '/bin/zsh',
        FAKE_CURL_LOG: fakeCurl.log,
        FAKE_CURL_MIRROR: fixture.mirror
      }
    });
    const result = runInstaller(
      ['--dev', '--prefix', join(home, 'prefix'), '--no-modify-path'],
      env
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toContain('Warning: development builds come from the latest main branch');
    expect(result.stdout).toContain('Downloading Cartapacio (dev)...');
    expect(result.stdout).toContain('Cartapacio installed successfully.');
    const requests = readFileSync(fakeCurl.log, 'utf8');
    expect(requests).toContain(
      'https://github.com/knkillname/cartapacio/releases/download/dev/Cartapacio-dev-arm64.zip'
    );
    expect(requests).not.toContain('/releases/latest');

    const conflictHome = tempDir('macos-home-dev-conflict');
    mkdirSync(conflictHome, { recursive: true });
    const conflict = runInstaller(
      ['--dev', '--version', '1.2.3', '--prefix', join(conflictHome, 'prefix')],
      installEnv({
        home: conflictHome,
        stubs: `${fakeCurl.bin}:${stubs.bin}`,
        log: stubs.log,
        extra: {
          SHELL: '/bin/zsh',
          FAKE_CURL_LOG: join(conflictHome, 'curl.log'),
          FAKE_CURL_MIRROR: fixture.mirror
        }
      })
    );
    expect(conflict.status).not.toBe(0);
    expect(conflict.stderr).toContain('--dev cannot be combined with --version');
    expect(existsSync(join(conflictHome, 'prefix'))).toBe(false);
    expect(existsSync(join(conflictHome, 'curl.log'))).toBe(false);

    const help = runInstaller(['--help'], env);
    expect(help.stdout).toContain('--dev');
  });

  it('pinned version and custom prefix select x64, skip PATH changes, and repair same-version installs without touching user data', () => {
    const home = tempDir('macos-home-update');
    mkdirSync(home, { recursive: true });
    mkdirSync(join(home, '.zshrc'), { recursive: true });
    const rcFile = join(home, '.zshrc');
    rmSync(rcFile, { recursive: true, force: true });
    writeFileSync(rcFile, '# existing shell config\nexport EDITOR=vim\n');
    const rcBefore = readFileSync(rcFile, 'utf8');
    const fixture = createReleaseFixture();
    const stubs = createMacStubs(tempDir('macos-stubs-update'));
    const prefix = join(home, 'custom', 'My Apps');
    const env = installEnv({
      home,
      stubs: stubs.bin,
      log: stubs.log,
      extra: {
        FAKE_UNAME_M: 'x86_64',
        CARTAPACIO_DOWNLOAD_BASE: `file://${fixture.mirror}`
      }
    });
    const first = runInstaller(
      ['--version', 'v1.2.3', '--prefix', prefix, '--no-modify-path'],
      env
    );
    expect(first.status, first.stderr).toBe(0);
    expect(first.stdout).toContain('Downloading Cartapacio (1.2.3)...');
    expect(first.stdout).toContain(`Installing Cartapacio in ${prefix}...`);
    expect(first.stdout).toContain(`Add ${join(prefix, 'bin')} to your PATH`);
    expect(readFileSync(rcFile, 'utf8')).toBe(rcBefore);
    const app = join(prefix, 'Cartapacio.app');
    expect(existsSync(join(app, 'Contents', 'MacOS', 'Cartapacio'))).toBe(true);
    const mcp = join(prefix, 'bin', 'cartapacio-mcp');
    expect(existsSync(mcp)).toBe(true);

    const userFiles = [
      join(home, 'Documents', 'Notebook', 'Journal.md'),
      join(home, 'Library', 'Application Support', 'cartapacio', 'config', 'preferences.conf'),
      join(home, 'Library', 'Application Support', 'cartapacio', 'state', 'state.conf'),
      join(home, '.Trash', 'cartapacio', 'deleted.md')
    ];
    for (const [index, file] of userFiles.entries()) {
      mkdirSync(join(file, '..'), { recursive: true });
      writeFileSync(file, `user data ${index}\n`);
    }
    const userBefore = fileSnapshot(userFiles);

    rmSync(join(app, 'Contents', 'MacOS', 'Cartapacio'));
    writeFileSync(join(app, 'damaged.txt'), 'damaged');
    writeFileSync(mcp, '#!/bin/sh\nexit 1\n');
    const second = runInstaller(
      ['--version', '1.2.3', '--prefix', prefix, '--no-modify-path'],
      env
    );
    expect(second.status, second.stderr).toBe(0);
    expect(second.stdout).toContain(`Updating Cartapacio in ${prefix}...`);
    expect(second.stdout).toContain('Cartapacio updated successfully.');
    expect(existsSync(join(app, 'Contents', 'MacOS', 'Cartapacio'))).toBe(true);
    expect(existsSync(join(app, 'damaged.txt'))).toBe(false);
    const mcpVersion = spawnSync(mcp, ['--version'], { encoding: 'utf8', env });
    expect(mcpVersion.status, mcpVersion.stderr).toBe(0);
    expect(mcpVersion.stdout).toContain('cartapacio-mcp 1.2.3');
    expect(fileSnapshot(userFiles)).toEqual(userBefore);
    expect(readFileSync(rcFile, 'utf8')).toBe(rcBefore);
  });

  it('keeps at most one PATH block across repeated installs and honors --no-modify-path', () => {
    const home = tempDir('macos-home-path');
    mkdirSync(home, { recursive: true });
    const rcFile = join(home, '.bashrc');
    writeFileSync(rcFile, '# user line\n');
    const fixture = createReleaseFixture();
    const stubs = createMacStubs(tempDir('macos-stubs-path'));
    const prefix = join(home, 'prefix');
    const env = installEnv({
      home,
      stubs: stubs.bin,
      log: stubs.log,
      extra: {
        FAKE_UNAME_M: 'arm64',
        CARTAPACIO_DOWNLOAD_BASE: `file://${fixture.mirror}`
      }
    });
    for (const flag of [[], []]) {
      const result = runInstaller(['--version', fixture.version, '--prefix', prefix, ...flag], env);
      expect(result.status, result.stderr).toBe(0);
    }
    const rc = readFileSync(rcFile, 'utf8');
    expect(rc.split('# Added by the Cartapacio installer').length - 1).toBe(1);
    expect(rc).toContain(`*":${join(prefix, 'bin')}:"*) ;;`);

    const noPathHome = tempDir('macos-home-nopath');
    mkdirSync(noPathHome, { recursive: true });
    const noPathRc = join(noPathHome, '.bashrc');
    writeFileSync(noPathRc, '# untouched\n');
    const noPath = runInstaller(
      ['--version', fixture.version, '--prefix', join(noPathHome, 'prefix'), '--no-modify-path'],
      installEnv({
        home: noPathHome,
        stubs: stubs.bin,
        log: stubs.log,
        extra: { CARTAPACIO_DOWNLOAD_BASE: `file://${fixture.mirror}` }
      })
    );
    expect(noPath.status, noPath.stderr).toBe(0);
    expect(readFileSync(noPathRc, 'utf8')).toBe('# untouched\n');
    expect(noPath.stdout).toContain('export PATH="');
  });

  it('checksum, missing-checksum, invalid-archive, and signature failures preserve existing installs', () => {
    const home = tempDir('macos-home-failures');
    mkdirSync(home, { recursive: true });
    const fixture = createReleaseFixture();
    const stubs = createMacStubs(tempDir('macos-stubs-failures'));
    const prefix = join(home, 'prefix');
    const baseEnv = installEnv({
      home,
      stubs: stubs.bin,
      log: stubs.log,
      extra: { CARTAPACIO_DOWNLOAD_BASE: `file://${fixture.mirror}` }
    });
    const initial = runInstaller(
      ['--version', fixture.version, '--prefix', prefix, '--no-modify-path'],
      baseEnv
    );
    expect(initial.status, initial.stderr).toBe(0);
    const installedFiles = [
      join(prefix, 'Cartapacio.app', 'Contents', 'MacOS', 'Cartapacio'),
      join(prefix, 'Cartapacio.app', 'Contents', 'Info.plist'),
      join(prefix, 'bin', 'cartapacio-mcp')
    ];
    const before = fileSnapshot(installedFiles);

    const badMirror = tempDir('macos-bad-mirror');
    cpSync(fixture.mirror, badMirror, { recursive: true });
    const checksumPath = join(badMirror, `Cartapacio-${fixture.version}-arm64.zip.sha256`);
    const validChecksum = readFileSync(checksumPath, 'utf8');
    const wrong = (validChecksum[0] === '0' ? '1' : '0') + validChecksum.slice(1);
    writeFileSync(checksumPath, wrong);
    const checksumFailure = runInstaller(
      ['--version', fixture.version, '--prefix', prefix, '--no-modify-path'],
      { ...baseEnv, CARTAPACIO_DOWNLOAD_BASE: `file://${badMirror}` }
    );
    expect(checksumFailure.status).not.toBe(0);
    expect(checksumFailure.stderr).toContain('Checksum verification failed.');
    expect(fileSnapshot(installedFiles)).toEqual(before);

    rmSync(checksumPath);
    const missingChecksum = runInstaller(
      ['--version', fixture.version, '--prefix', prefix, '--no-modify-path'],
      { ...baseEnv, CARTAPACIO_DOWNLOAD_BASE: `file://${badMirror}` }
    );
    expect(missingChecksum.status).not.toBe(0);
    expect(missingChecksum.stderr).toContain('Could not download the checksum');
    expect(fileSnapshot(installedFiles)).toEqual(before);

    const invalidMirror = tempDir('macos-invalid-mirror');
    cpSync(fixture.mirror, invalidMirror, { recursive: true });
    const invalidZip = join(invalidMirror, `Cartapacio-${fixture.version}-arm64.zip`);
    writeFileSync(invalidZip, 'not a zip archive');
    writeFileSync(
      `${invalidZip}.sha256`,
      `${sha256(invalidZip)}  Cartapacio-${fixture.version}-arm64.zip\n`
    );
    const invalidArchive = runInstaller(
      ['--version', fixture.version, '--prefix', prefix, '--no-modify-path'],
      { ...baseEnv, CARTAPACIO_DOWNLOAD_BASE: `file://${invalidMirror}` }
    );
    expect(invalidArchive.status).not.toBe(0);
    expect(invalidArchive.stderr).toContain('Could not extract');
    expect(fileSnapshot(installedFiles)).toEqual(before);

    const missingMemberMirror = tempDir('macos-missing-member');
    cpSync(fixture.mirror, missingMemberMirror, { recursive: true });
    const source = tempDir('macos-bad-source');
    const app = join(source, 'Cartapacio.app');
    mkdirSync(join(app, 'Contents'), { recursive: true });
    writeFileSync(join(app, 'Contents', 'Info.plist'), '<plist/>\n');
    const missingArchive = join(missingMemberMirror, `Cartapacio-${fixture.version}-arm64.zip`);
    rmSync(missingArchive, { force: true });
    mustRun('zip', ['-qr', missingArchive, 'Cartapacio.app'], { cwd: source });
    const badArchive = join(missingMemberMirror, `Cartapacio-${fixture.version}-arm64.zip`);
    writeFileSync(
      `${badArchive}.sha256`,
      `${sha256(badArchive)}  Cartapacio-${fixture.version}-arm64.zip\n`
    );
    const missingMember = runInstaller(
      ['--version', fixture.version, '--prefix', prefix, '--no-modify-path'],
      { ...baseEnv, CARTAPACIO_DOWNLOAD_BASE: `file://${missingMemberMirror}` }
    );
    expect(missingMember.status).not.toBe(0);
    expect(missingMember.stderr).toContain('Release archive is missing Contents/MacOS/Cartapacio.');
    expect(fileSnapshot(installedFiles)).toEqual(before);

    for (const [flag, message] of [
      ['FAKE_CODESIGN_FAIL', 'Signature verification failed.']
    ] as const) {
      const failed = runInstaller(
        ['--version', fixture.version, '--prefix', prefix, '--no-modify-path'],
        { ...baseEnv, [flag]: '1' }
      );
      expect(failed.status, flag).not.toBe(0);
      expect(failed.stderr, flag).toContain(message);
      expect(fileSnapshot(installedFiles), flag).toEqual(before);
    }
  });

  it('rejects non-macOS platforms, unsupported architectures, and invalid options before downloading or writing', () => {
    const home = tempDir('macos-home-reject');
    mkdirSync(home, { recursive: true });
    const fixture = createReleaseFixture();
    const stubs = createMacStubs(tempDir('macos-stubs-reject'));
    const prefix = join(home, 'prefix');
    const fakeCurl = createFakeCurl(tempDir('macos-curl-reject'));
    const env = installEnv({
      home,
      stubs: `${fakeCurl.bin}:${stubs.bin}`,
      log: stubs.log,
      extra: {
        FAKE_CURL_LOG: fakeCurl.log,
        FAKE_CURL_MIRROR: fixture.mirror,
        FAKE_CURL_VERSION: fixture.version
      }
    });
    const linux = runInstaller(['--prefix', prefix, '--no-modify-path'], {
      ...env,
      FAKE_UNAME_S: 'Linux'
    });
    expect(linux.status).not.toBe(0);
    expect(linux.stderr).toContain('Cartapacio only supports macOS (detected Linux).');
    expect(existsSync(prefix)).toBe(false);
    expect(existsSync(fakeCurl.log)).toBe(false);

    const unsupported = runInstaller(['--prefix', prefix, '--no-modify-path'], {
      ...env,
      FAKE_UNAME_M: 'riscv64'
    });
    expect(unsupported.status).not.toBe(0);
    expect(unsupported.stderr).toContain(
      'Unsupported CPU architecture: riscv64. Supported: arm64, x86_64.'
    );
    expect(existsSync(prefix)).toBe(false);
    expect(existsSync(fakeCurl.log)).toBe(false);

    const missingVersion = runInstaller(['--version'], env);
    expect(missingVersion.status).not.toBe(0);
    expect(missingVersion.stderr).toContain('--version requires a value');
    const unknown = runInstaller(['--bogus'], env);
    expect(unknown.status).not.toBe(0);
    expect(unknown.stderr).toContain('unknown option: --bogus');
    const help = runInstaller(['--help'], env);
    expect(help.status, help.stderr).toBe(0);
    expect(help.stdout).toContain('--no-modify-path');
    expect(help.stdout).toContain('--prefix DIR');
    expect(mustRun(BASH, ['-n', 'install/install-macos.sh'])).toBe('');
  });
});
