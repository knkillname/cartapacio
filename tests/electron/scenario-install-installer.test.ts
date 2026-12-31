import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { nodeTsArgs } from '../helpers/tsx.js';

const ROOT = process.cwd();
const BASH = '/bin/bash';
const temps: string[] = [];
const fixtureTemps: string[] = [];

interface ReleaseFixture {
  base: string;
  dist: string;
  locales: string[];
}

let fixture: ReleaseFixture;

function tempDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}

function persistentTempDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  fixtureTemps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

afterAll(() => {
  for (const dir of fixtureTemps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function mustRun(command: string, args: string[], env: NodeJS.ProcessEnv = process.env): string {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    env
  });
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

function buildReleaseFixture(): ReleaseFixture {
  const base = persistentTempDir('installer-release');
  const electron = join(base, 'electron-dist');
  mkdirSync(join(electron, 'resources'), { recursive: true });
  writeFileSync(join(electron, 'electron'), '#!/bin/sh\nexit 0\n');
  chmodSync(join(electron, 'electron'), 0o755);
  writeFileSync(join(electron, 'resources', 'default_app.asar'), 'default');
  writeFileSync(join(electron, 'chrome-sandbox'), 'sandbox');
  writeFileSync(join(electron, 'libffmpeg.so'), 'lib');

  const out = join(base, 'out');
  mkdirSync(join(out, 'main'), { recursive: true });
  mkdirSync(join(out, 'preload'), { recursive: true });
  mkdirSync(join(out, 'renderer'), { recursive: true });
  writeFileSync(join(out, 'main', 'index.js'), '// main\n');
  writeFileSync(join(out, 'main', 'worker.js'), '// worker\n');
  writeFileSync(
    join(out, 'main', 'mcp.js'),
    "if (process.argv.includes('--version')) console.log('cartapacio-mcp 1.0.0');\n"
  );
  writeFileSync(join(out, 'preload', 'index.cjs'), '// preload\n');
  writeFileSync(join(out, 'renderer', 'index.html'), '<!doctype html>\n');

  const dist = join(base, 'dist');
  const env = {
    ...process.env,
    CARTAPACIO_SKIP_BUILD: '1',
    CARTAPACIO_OUT_DIR: out,
    CARTAPACIO_ELECTRON_DIST: electron
  };
  mustRun(
    BASH,
    ['scripts/release/linux/package-release.sh', '--arch', 'x86_64', '--output', dist],
    env
  );

  const localeOut = join(base, 'locale');
  mustRun(process.execPath, nodeTsArgs('scripts/i18n/i18n.ts', ['compile', localeOut]));
  const locales = shippedLocales();
  for (const locale of locales) {
    cpSync(
      join(localeOut, locale, 'LC_MESSAGES', 'cartapacio.mo'),
      join(dist, `cartapacio-locale-${locale}.mo`)
    );
  }
  return { base, dist, locales };
}

beforeAll(() => {
  if (process.platform !== 'linux') return;
  fixture = buildReleaseFixture();
}, 120000);

function createFakeCurl(): { bin: string; log: string } {
  const base = tempDir('fake-curl');
  const bin = join(base, 'bin');
  mkdirSync(bin, { recursive: true });
  const log = join(base, 'requests.log');
  const script = `#!/bin/bash
set -eu
out=""
url=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    -o|--output) out=$2; shift 2 ;;
    --connect-timeout|--max-time|--retry) shift 2 ;;
    -*) shift ;;
    *) url=$1; shift ;;
  esac
done
printf '%s\\n' "$url" >> "\${FAKE_CURL_LOG:?}"
if [[ "$url" =~ ^https://github\\.com/[^/]+/[^/]+/releases/(latest/download|download/(dev|v([^/]+)))/(.+)$ ]]; then
  tag="\${BASH_REMATCH[2]:-}"
  version="\${BASH_REMATCH[3]:-}"
  asset="\${BASH_REMATCH[4]}"
else
  exit 22
fi
source_file="\${FAKE_CURL_MIRROR:?}/\${asset}"
if [ "\${tag:-}" != "dev" ] && [ -n "\${version:-}" ] && [ -f "\${FAKE_CURL_MIRROR}/v\${version}/\${asset}" ]; then
  source_file="\${FAKE_CURL_MIRROR}/v\${version}/\${asset}"
fi
[ -f "$source_file" ] || exit 22
[ -n "$out" ] || exit 22
/bin/cp "$source_file" "$out"
`;
  writeFileSync(join(bin, 'curl'), script);
  chmodSync(join(bin, 'curl'), 0o755);
  return { bin, log };
}

function createFakeUname(dir: string): string {
  mkdirSync(dir, { recursive: true });
  const script = `#!/bin/bash
case "\${1:-}" in
  -s) printf '%s\\n' "\${FAKE_UNAME_S:?}" ;;
  -m) printf '%s\\n' "\${FAKE_UNAME_M:?}" ;;
  *) exit 1 ;;
esac
`;
  writeFileSync(join(dir, 'uname'), script);
  chmodSync(join(dir, 'uname'), 0o755);
  return dir;
}

const INSTALL_TOOLS = [
  'bash',
  'sh',
  'env',
  'dirname',
  'mktemp',
  'tar',
  'gzip',
  'sha256sum',
  'find',
  'install',
  'mv',
  'rm',
  'mkdir',
  'cp',
  'grep',
  'touch',
  'uname',
  'cat',
  'tr',
  'chmod',
  'basename',
  'head',
  'tail',
  'sort',
  'locale',
  'gettext'
];

function createRestrictedBin(dir: string, excluded: string[] = []): string {
  mkdirSync(dir, { recursive: true });
  for (const tool of INSTALL_TOOLS) {
    if (excluded.includes(tool)) continue;
    const found = spawnSync(BASH, ['-c', `command -v ${tool}`], {
      encoding: 'utf8',
      env: process.env
    });
    if (found.status !== 0) continue;
    const target = found.stdout.trim();
    if (!target) continue;
    symlinkSync(target, join(dir, tool));
  }
  return dir;
}

function copyMirror(label: string): string {
  const mirror = tempDir(label);
  cpSync(fixture.dist, mirror, { recursive: true });
  return mirror;
}

function corruptChecksum(mirror: string): void {
  const asset = 'cartapacio-linux-x86_64.tar.gz';
  const checksumPath = join(mirror, `${asset}.sha256`);
  const real = readFileSync(checksumPath, 'utf8').match(/^[0-9a-f]+/)?.[0] ?? '';
  const wrong = real.startsWith('0') ? `1${real.slice(1)}` : `0${real.slice(1)}`;
  writeFileSync(checksumPath, `${wrong}  ${asset}\n`);
}

function removeArchiveMember(mirror: string, member: string): void {
  const asset = 'cartapacio-linux-x86_64.tar.gz';
  const top = 'cartapacio-linux-x86_64';
  const work = tempDir('bad-archive');
  mustRun('tar', ['-xzf', join(mirror, asset), '-C', work]);
  rmSync(join(work, top, member), { recursive: true, force: true });
  mustRun('tar', [
    '--sort=name',
    '--owner=0',
    '--group=0',
    '--numeric-owner',
    '-C',
    work,
    '-czf',
    join(mirror, asset),
    top
  ]);
  const hash = createHash('sha256')
    .update(readFileSync(join(mirror, asset)))
    .digest('hex');
  writeFileSync(join(mirror, `${asset}.sha256`), `${hash}  ${asset}\n`);
}

function installEnv(options: {
  home: string;
  path?: string;
  mirror: string;
  log: string;
  extra?: NodeJS.ProcessEnv;
}): NodeJS.ProcessEnv {
  return {
    PATH: options.path ?? process.env.PATH ?? '/usr/bin:/bin',
    HOME: options.home,
    SHELL: '/bin/bash',
    LANG: 'C.UTF-8',
    TMPDIR: tmpdir(),
    FAKE_CURL_MIRROR: options.mirror,
    FAKE_CURL_LOG: options.log,
    ...options.extra
  };
}

function runInstaller(
  args: string[],
  env: NodeJS.ProcessEnv
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(BASH, [join(ROOT, 'install', 'install-linux.sh'), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function fileSnapshot(prefix: string, locales: string[]): Record<string, string> {
  const files = [
    'bin/cartapacio',
    'bin/cartapacio-mcp',
    'lib/cartapacio/cartapacio',
    'lib/cartapacio/resources/app/package.json',
    'lib/cartapacio/resources/app/out/main/index.js',
    'share/applications/io.github.cartapacio.Cartapacio.desktop',
    'share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg',
    ...locales.map((locale) => `share/locale/${locale}/LC_MESSAGES/cartapacio.mo`)
  ];
  const snapshot: Record<string, string> = {};
  for (const relative of files) {
    const path = join(prefix, relative);
    const mode = statSync(path).mode & 0o777;
    const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
    snapshot[relative] = `${mode.toString(8)}:${hash}`;
  }
  return snapshot;
}

function defaultPrefix(home: string): string {
  return join(home, '.local');
}

function assertDefaultLayout(home: string): void {
  const prefix = defaultPrefix(home);
  const bin = join(prefix, 'bin', 'cartapacio');
  const mcp = join(prefix, 'bin', 'cartapacio-mcp');
  for (const launcher of [bin, mcp]) {
    expect(existsSync(launcher), launcher).toBe(true);
    expect(statSync(launcher).mode & 0o111).toBeGreaterThan(0);
  }
  expect(existsSync(join(prefix, 'lib', 'cartapacio', 'cartapacio'))).toBe(true);
  expect(existsSync(join(prefix, 'lib', 'cartapacio', 'resources', 'app', 'package.json'))).toBe(
    true
  );
  const desktop = join(prefix, 'share', 'applications', 'io.github.cartapacio.Cartapacio.desktop');
  expect(readFileSync(desktop, 'utf8')).toContain(`Exec="${join(prefix, 'bin', 'cartapacio')}" %f`);
  expect(
    existsSync(
      join(
        prefix,
        'share',
        'icons',
        'hicolor',
        'scalable',
        'apps',
        'io.github.cartapacio.Cartapacio.svg'
      )
    )
  ).toBe(true);
  for (const locale of fixture.locales) {
    expect(
      existsSync(join(prefix, 'share', 'locale', locale, 'LC_MESSAGES', 'cartapacio.mo')),
      locale
    ).toBe(true);
  }
}

describe.skipIf(process.platform !== 'linux')('release installer scenarios', () => {
  it('latest release installation downloads and verifies the matching latest release asset', () => {
    const home = tempDir('home-latest');
    mkdirSync(home, { recursive: true });
    const prefix = join(home, 'custom');
    const { bin, log } = createFakeCurl();
    const result = runInstaller(
      ['--prefix', prefix, '--no-modify-path'],
      installEnv({ home, path: `${bin}:${process.env.PATH}`, mirror: fixture.dist, log })
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Downloading Cartapacio (latest)...');
    expect(result.stdout).toContain('Verifying SHA-256 checksum...');
    expect(result.stdout).toContain('Cartapacio installed successfully.');
    const requests = readFileSync(log, 'utf8');
    expect(requests).toContain(
      'https://github.com/knkillname/cartapacio/releases/latest/download/cartapacio-linux-x86_64.tar.gz'
    );
    expect(requests).toContain(
      'https://github.com/knkillname/cartapacio/releases/latest/download/cartapacio-linux-x86_64.tar.gz.sha256'
    );
    expect(existsSync(join(prefix, 'bin', 'cartapacio'))).toBe(true);
    expect(existsSync(join(prefix, 'lib', 'cartapacio', 'cartapacio'))).toBe(true);
  });

  it('dev installation uses the dev prerelease with a warning and rejects a pinned version', () => {
    const home = tempDir('home-dev');
    mkdirSync(home, { recursive: true });
    const prefix = join(home, 'prefix');
    const { bin, log } = createFakeCurl();
    const env = installEnv({
      home,
      path: `${bin}:${process.env.PATH}`,
      mirror: fixture.dist,
      log
    });
    const result = runInstaller(['--dev', '--prefix', prefix, '--no-modify-path'], env);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toContain('Warning: development builds come from the latest main branch');
    expect(result.stdout).toContain('Downloading Cartapacio (dev)...');
    expect(result.stdout).toContain('Cartapacio installed successfully.');
    const requests = readFileSync(log, 'utf8');
    expect(requests).toContain(
      'https://github.com/knkillname/cartapacio/releases/download/dev/cartapacio-linux-x86_64.tar.gz'
    );
    expect(requests).not.toContain('/releases/latest/download/');
    expect(existsSync(join(prefix, 'bin', 'cartapacio'))).toBe(true);
    const conflictHome = tempDir('home-dev-conflict');
    mkdirSync(conflictHome, { recursive: true });
    const conflictPrefix = join(conflictHome, 'prefix');
    const conflictLog = join(conflictHome, 'requests.log');
    const conflict = runInstaller(
      ['--dev', '--version', '1.0.0', '--prefix', conflictPrefix, '--no-modify-path'],
      installEnv({
        home: conflictHome,
        path: `${bin}:${process.env.PATH}`,
        mirror: fixture.dist,
        log: conflictLog
      })
    );
    expect(conflict.status).not.toBe(0);
    expect(conflict.stderr).toContain('Error: --dev cannot be combined with --version');
    expect(existsSync(conflictPrefix)).toBe(false);
    expect(existsSync(conflictLog)).toBe(false);
    const failureHome = tempDir('home-dev-failure');
    mkdirSync(failureHome, { recursive: true });
    const missingMirror = tempDir('mirror-dev-missing');
    const failure = runInstaller(
      ['--dev', '--prefix', join(failureHome, 'prefix')],
      installEnv({
        home: failureHome,
        path: `${bin}:${process.env.PATH}`,
        mirror: missingMirror,
        log: join(failureHome, 'requests.log')
      })
    );
    expect(failure.status).not.toBe(0);
    expect(failure.stderr).toContain(
      'Error: Could not download the latest development build from the dev prerelease.'
    );
    expect(existsSync(join(failureHome, 'prefix'))).toBe(false);
    const help = runInstaller(['--help'], env);
    expect(help.stdout).toContain('--dev');
  });

  it('pinned version installation downloads assets from the requested release tag', () => {
    const { bin, log } = createFakeCurl();
    for (const requested of ['0.1.0', 'v0.1.0']) {
      const home = tempDir(`home-pinned-${requested}`);
      mkdirSync(home, { recursive: true });
      const prefix = join(home, 'prefix');
      writeFileSync(log, '');
      const result = runInstaller(
        ['--version', requested, '--prefix', prefix, '--no-modify-path'],
        installEnv({ home, path: `${bin}:${process.env.PATH}`, mirror: fixture.dist, log })
      );
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain('Downloading Cartapacio (0.1.0)...');
      const requests = readFileSync(log, 'utf8');
      expect(requests).toContain(
        'https://github.com/knkillname/cartapacio/releases/download/v0.1.0/cartapacio-linux-x86_64.tar.gz'
      );
      expect(requests).toContain(
        'https://github.com/knkillname/cartapacio/releases/download/v0.1.0/cartapacio-linux-x86_64.tar.gz.sha256'
      );
      expect(requests).not.toContain('/releases/latest/download/');
      expect(existsSync(join(prefix, 'bin', 'cartapacio'))).toBe(true);
    }
  });

  it('unsupported platform rejection blocks non-Linux and unsupported CPU before downloading or writing', () => {
    const home = tempDir('home-unsupported');
    mkdirSync(home, { recursive: true });
    const prefix = join(home, 'prefix');
    const { bin, log } = createFakeCurl();
    const unameBin = createFakeUname(tempDir('fake-uname'));
    const path = `${unameBin}:${bin}:${process.env.PATH}`;

    const nonLinux = runInstaller(
      ['--prefix', prefix, '--no-modify-path'],
      installEnv({
        home,
        path,
        mirror: fixture.dist,
        log,
        extra: { FAKE_UNAME_S: 'Darwin', FAKE_UNAME_M: 'x86_64' }
      })
    );
    expect(nonLinux.status).not.toBe(0);
    expect(nonLinux.stderr).toContain('Cartapacio only supports Linux (detected Darwin).');
    expect(existsSync(prefix)).toBe(false);
    expect(existsSync(log)).toBe(false);

    const unsupportedArch = runInstaller(
      ['--prefix', prefix, '--no-modify-path'],
      installEnv({
        home,
        path,
        mirror: fixture.dist,
        log,
        extra: { FAKE_UNAME_S: 'Linux', FAKE_UNAME_M: 'riscv64' }
      })
    );
    expect(unsupportedArch.status).not.toBe(0);
    expect(unsupportedArch.stderr).toContain(
      'Unsupported CPU architecture: riscv64. Supported: x86_64, aarch64.'
    );
    expect(existsSync(prefix)).toBe(false);
    expect(existsSync(log)).toBe(false);
  });

  it('checksum mismatch aborts and preserves previously installed files', () => {
    const home = tempDir('home-checksum');
    mkdirSync(home, { recursive: true });
    const prefix = join(home, 'prefix');
    const valid = createFakeCurl();
    const first = runInstaller(
      ['--version', '1.0.0', '--prefix', prefix, '--no-modify-path'],
      installEnv({
        home,
        path: `${valid.bin}:${process.env.PATH}`,
        mirror: fixture.dist,
        log: valid.log
      })
    );
    expect(first.status, first.stderr).toBe(0);
    const before = fileSnapshot(prefix, fixture.locales);

    const mirror = copyMirror('checksum-mirror');
    corruptChecksum(mirror);
    const broken = createFakeCurl();
    const mismatch = runInstaller(
      ['--version', '1.0.0', '--prefix', prefix, '--no-modify-path'],
      installEnv({ home, path: `${broken.bin}:${process.env.PATH}`, mirror, log: broken.log })
    );
    expect(mismatch.status).not.toBe(0);
    expect(mismatch.stderr).toContain('Error: Checksum verification failed.');
    expect(fileSnapshot(prefix, fixture.locales)).toEqual(before);

    rmSync(join(mirror, 'cartapacio-linux-x86_64.tar.gz.sha256'));
    const missing = runInstaller(
      ['--version', '1.0.0', '--prefix', prefix, '--no-modify-path'],
      installEnv({ home, path: `${broken.bin}:${process.env.PATH}`, mirror, log: broken.log })
    );
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).toContain(
      'Error: Could not download the checksum for cartapacio-linux-x86_64.tar.gz.'
    );
    expect(fileSnapshot(prefix, fixture.locales)).toEqual(before);
  });

  it('default installation layout uses home local XDG paths with absolute desktop Exec', () => {
    const home = tempDir('home-default');
    mkdirSync(home, { recursive: true });
    const { bin, log } = createFakeCurl();
    const result = runInstaller(
      ['--no-modify-path'],
      installEnv({ home, path: `${bin}:${process.env.PATH}`, mirror: fixture.dist, log })
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(`Installing Cartapacio in ${defaultPrefix(home)}...`);
    assertDefaultLayout(home);
    const desktop = readFileSync(
      join(home, '.local', 'share', 'applications', 'io.github.cartapacio.Cartapacio.desktop'),
      'utf8'
    );
    expect(desktop).toContain(`Exec="${join(home, '.local', 'bin', 'cartapacio')}" %f`);
    expect(desktop).toContain('MimeType=inode/directory;');
  });

  it('desktop install succeeds without Node.js while cartapacio-mcp reports the missing runtime', () => {
    const home = tempDir('home-no-node');
    mkdirSync(home, { recursive: true });
    const prefix = join(home, 'prefix');
    const { bin, log } = createFakeCurl();
    const restricted = createRestrictedBin(tempDir('bin-no-node'), ['node', 'nodejs']);
    const path = `${bin}:${restricted}`;
    const result = runInstaller(
      ['--prefix', prefix, '--no-modify-path'],
      installEnv({ home, path, mirror: fixture.dist, log })
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Cartapacio installed successfully.');
    assertDefaultLayoutFields(prefix);

    const notebook = join(home, 'notebook');
    mkdirSync(notebook, { recursive: true });
    const desktopRun = spawnSync(join(prefix, 'bin', 'cartapacio'), [notebook], {
      encoding: 'utf8',
      env: installEnv({ home, path, mirror: fixture.dist, log })
    });
    expect(desktopRun.status, desktopRun.stderr).toBe(0);

    const mcpRun = spawnSync(join(prefix, 'bin', 'cartapacio-mcp'), ['--version'], {
      encoding: 'utf8',
      env: installEnv({ home, path, mirror: fixture.dist, log })
    });
    expect(mcpRun.status).not.toBe(0);
    expect(mcpRun.stderr).toContain('Node.js 22 or newer is required for cartapacio-mcp');
  });

  it('PATH update adds one guarded PATH block to the shell rc file', () => {
    const home = tempDir('home-path');
    mkdirSync(home, { recursive: true });
    const prefix = join(home, 'prefix');
    const binDir = join(prefix, 'bin');
    const rcFile = join(home, '.bashrc');
    const { bin, log } = createFakeCurl();
    const result = runInstaller(
      ['--prefix', prefix],
      installEnv({ home, path: `${bin}:${process.env.PATH}`, mirror: fixture.dist, log })
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(
      `Added ${binDir} to PATH in ${rcFile} (open a new terminal to use it).`
    );
    const rc = readFileSync(rcFile, 'utf8');
    expect(rc).toContain('# Added by the Cartapacio installer');
    expect(rc).toContain(`*":${binDir}:"*) ;;`);
    expect(rc).toContain(`*) export PATH="${binDir}:$PATH" ;;`);
  });

  it('PATH update is skipped with no-modify-path and prints the manual export command', () => {
    const home = tempDir('home-skip-path');
    mkdirSync(home, { recursive: true });
    const rcFile = join(home, '.bashrc');
    writeFileSync(rcFile, '# existing shell config\nexport EDITOR=vim\n');
    const before = readFileSync(rcFile, 'utf8');
    const prefix = join(home, 'prefix');
    const binDir = join(prefix, 'bin');
    const { bin, log } = createFakeCurl();
    const result = runInstaller(
      ['--prefix', prefix, '--no-modify-path'],
      installEnv({
        home,
        path: `${bin}:${process.env.PATH}`,
        mirror: fixture.dist,
        log,
        extra: { SHELL: '/bin/bash' }
      })
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(
      `Add ${binDir} to your PATH to run cartapacio from a terminal:`
    );
    expect(result.stdout).toContain(`export PATH="${binDir}:$PATH"`);
    expect(readFileSync(rcFile, 'utf8')).toBe(before);
  });

  it('PATH update is idempotent across repeated installer runs', () => {
    const home = tempDir('home-idempotent');
    mkdirSync(home, { recursive: true });
    const rcFile = join(home, '.bashrc');
    const { bin, log } = createFakeCurl();
    const env = installEnv({
      home,
      path: `${bin}:${process.env.PATH}`,
      mirror: fixture.dist,
      log
    });
    writeFileSync(rcFile, '# user line\n');
    const marker = '# Added by the Cartapacio installer';
    const first = runInstaller([], env);
    expect(first.status, first.stderr).toBe(0);
    const afterFirst = readFileSync(rcFile, 'utf8');
    expect(afterFirst.split(marker).length - 1).toBe(1);
    const second = runInstaller([], env);
    expect(second.status, second.stderr).toBe(0);
    expect(second.stdout).toContain('Cartapacio updated successfully.');
    const afterSecond = readFileSync(rcFile, 'utf8');
    expect(afterSecond.split(marker).length - 1).toBe(1);
    expect(afterSecond).toBe(afterFirst);
  });

  it('in-place update preserves user data and shell configuration', () => {
    const home = tempDir('home-update');
    mkdirSync(home, { recursive: true });
    const rcFile = join(home, '.bashrc');
    const { bin, log } = createFakeCurl();
    const env = installEnv({
      home,
      path: `${bin}:${process.env.PATH}`,
      mirror: fixture.dist,
      log
    });
    const first = runInstaller([], env);
    expect(first.status, first.stderr).toBe(0);
    const rcAfterFirst = readFileSync(rcFile, 'utf8');
    const notebook = join(home, 'Documents', 'Notebooks', 'Journal.md');
    const preferences = join(home, '.config', 'cartapacio', 'preferences.json');
    const state = join(home, '.local', 'state', 'cartapacio', 'state.conf');
    for (const [file, content] of [
      [notebook, '---\nmime: application/x-cartapacio-note\ntitle: Journal\n---\n\n# Journal\n'],
      [preferences, '{"colorTheme":"zim-light"}\n'],
      [state, 'last_notebook=/home/user/Notebooks\n']
    ] as const) {
      mkdirSync(join(file, '..'), { recursive: true });
      writeFileSync(file, content);
    }
    const second = runInstaller([], env);
    expect(second.status, second.stderr).toBe(0);
    expect(second.stdout).toContain('Cartapacio updated successfully.');
    expect(readFileSync(notebook, 'utf8')).toContain('title: Journal');
    expect(readFileSync(preferences, 'utf8')).toBe('{"colorTheme":"zim-light"}\n');
    expect(readFileSync(state, 'utf8')).toBe('last_notebook=/home/user/Notebooks\n');
    expect(readFileSync(rcFile, 'utf8')).toBe(rcAfterFirst);
    expect(rcAfterFirst.split('# Added by the Cartapacio installer').length - 1).toBe(1);
    assertDefaultLayout(home);
  });

  it('failed update leaves the existing installation untouched', () => {
    const home = tempDir('home-failed-update');
    mkdirSync(home, { recursive: true });
    const prefix = join(home, 'prefix');
    const valid = createFakeCurl();
    const first = runInstaller(
      ['--version', '1.0.0', '--prefix', prefix, '--no-modify-path'],
      installEnv({
        home,
        path: `${valid.bin}:${process.env.PATH}`,
        mirror: fixture.dist,
        log: valid.log
      })
    );
    expect(first.status, first.stderr).toBe(0);
    const before = fileSnapshot(prefix, fixture.locales);

    const mirror = copyMirror('missing-member-mirror');
    removeArchiveMember(mirror, 'cartapacio-mcp');
    const broken = createFakeCurl();
    const update = runInstaller(
      ['--version', '1.0.0', '--prefix', prefix, '--no-modify-path'],
      installEnv({
        home,
        path: `${broken.bin}:${process.env.PATH}`,
        mirror,
        log: broken.log
      })
    );
    expect(update.status).not.toBe(0);
    expect(update.stderr).toContain('Error: Release archive is missing cartapacio-mcp.');
    expect(fileSnapshot(prefix, fixture.locales)).toEqual(before);
  });

  it('failed reinstall preserves existing files when checksum verification fails', () => {
    const home = tempDir('home-failed-reinstall');
    mkdirSync(home, { recursive: true });
    const prefix = join(home, 'prefix');
    const valid = createFakeCurl();
    const first = runInstaller(
      ['--version', '1.0.0', '--prefix', prefix, '--no-modify-path'],
      installEnv({
        home,
        path: `${valid.bin}:${process.env.PATH}`,
        mirror: fixture.dist,
        log: valid.log
      })
    );
    expect(first.status, first.stderr).toBe(0);
    const before = fileSnapshot(prefix, fixture.locales);

    const mirror = copyMirror('reinstall-bad-checksum');
    corruptChecksum(mirror);
    const broken = createFakeCurl();
    const reinstall = runInstaller(
      ['--version', '1.0.0', '--prefix', prefix, '--no-modify-path'],
      installEnv({
        home,
        path: `${broken.bin}:${process.env.PATH}`,
        mirror,
        log: broken.log
      })
    );
    expect(reinstall.status).not.toBe(0);
    expect(reinstall.stderr).toContain('Error: Checksum verification failed.');
    expect(fileSnapshot(prefix, fixture.locales)).toEqual(before);
  });

  it('matching locale translates installer help, error, progress, update, and success output', () => {
    const home = tempDir('home-es');
    mkdirSync(home, { recursive: true });
    const prefix = join(home, 'prefix');
    const { bin, log } = createFakeCurl();
    const spanish = {
      LANGUAGE: 'es',
      LANG: 'es_ES.UTF-8'
    };
    const env = installEnv({
      home,
      path: `${bin}:${process.env.PATH}`,
      mirror: fixture.dist,
      log,
      extra: spanish
    });

    const help = runInstaller(['--help'], env);
    expect(help.status, help.stderr).toBe(0);
    expect(help.stdout).toContain('Instala Cartapacio desde una versión de GitHub.');
    expect(help.stdout).toContain('Opciones:');
    expect(help.stdout).toContain('install-linux.sh [OPTIONS]');

    const error = runInstaller(['--version'], env);
    expect(error.status).not.toBe(0);
    expect(error.stderr).toContain('Error: --version requiere un valor');

    const install = runInstaller(['--prefix', prefix, '--no-modify-path'], env);
    expect(install.status, install.stderr).toBe(0);
    expect(install.stdout).toContain('Descargando Cartapacio (latest)...');
    expect(install.stdout).toContain('Verificando la suma SHA-256...');
    expect(install.stdout).toContain(`Instalando Cartapacio en ${prefix}...`);
    expect(install.stdout).toContain('Cartapacio se instaló correctamente.');

    const update = runInstaller(['--prefix', prefix, '--no-modify-path'], env);
    expect(update.status, update.stderr).toBe(0);
    expect(update.stdout).toContain(`Actualizando Cartapacio en ${prefix}...`);
    expect(update.stdout).toContain('Cartapacio se actualizó correctamente.');
    const requests = readFileSync(log, 'utf8');
    expect(requests).toContain('/cartapacio-locale-es.mo');
  });

  it('regional locales resolve to their shipped Brazilian Portuguese catalog', () => {
    const { bin, log } = createFakeCurl();
    const variants = [
      { LANGUAGE: 'pt_BR.UTF-8', LANG: 'C.UTF-8' },
      { LANGUAGE: 'pt-BR', LANG: 'C.UTF-8' }
    ];
    for (const extra of variants) {
      const home = tempDir('home-pt-br');
      mkdirSync(home, { recursive: true });
      const prefix = join(home, 'prefix');
      writeFileSync(log, '');
      const result = runInstaller(
        ['--prefix', prefix, '--no-modify-path'],
        installEnv({
          home,
          path: `${bin}:${process.env.PATH}`,
          mirror: fixture.dist,
          log,
          extra
        })
      );
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain('Cartapacio instalado com sucesso.');
      expect(result.stdout).toContain('Baixando o Cartapacio (latest)...');
      const requests = readFileSync(log, 'utf8');
      expect(requests).toContain('/releases/latest/download/cartapacio-locale-pt_BR.mo');
      expect(requests).not.toContain('cartapacio-locale-pt.mo');
    }
  });

  it('unsupported, English, or unloadable catalogs fall back silently to English output', () => {
    const invalidMirror = copyMirror('invalid-catalog-mirror');
    writeFileSync(join(invalidMirror, 'cartapacio-locale-es.mo'), 'not a compiled gettext catalog');
    const cases = [
      {
        label: 'missing',
        extra: { LANGUAGE: 'xx', LANG: 'xx_XX.UTF-8' },
        mirror: fixture.dist,
        requested: 'cartapacio-locale-xx.mo'
      },
      {
        label: 'english',
        extra: { LANGUAGE: 'en', LANG: 'C.UTF-8' },
        mirror: fixture.dist,
        requested: null
      },
      {
        label: 'unloadable',
        extra: { LANGUAGE: 'es', LANG: 'es_ES.UTF-8' },
        mirror: invalidMirror,
        requested: 'cartapacio-locale-es.mo'
      }
    ];

    for (const scenario of cases) {
      const home = tempDir(`home-fallback-${scenario.label}`);
      mkdirSync(home, { recursive: true });
      const prefix = join(home, 'prefix');
      const localCurl = createFakeCurl();
      const result = runInstaller(
        ['--prefix', prefix, '--no-modify-path'],
        installEnv({
          home,
          path: `${localCurl.bin}:${process.env.PATH}`,
          mirror: scenario.mirror,
          log: localCurl.log,
          extra: scenario.extra
        })
      );
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain('Cartapacio installed successfully.');
      expect(result.stdout).not.toContain('localization');
      expect(result.stderr).toBe('');
      expect(existsSync(join(prefix, 'bin', 'cartapacio'))).toBe(true);
      const requests = readFileSync(localCurl.log, 'utf8');
      if (scenario.requested) expect(requests).toContain(scenario.requested);
      else expect(requests).not.toContain('cartapacio-locale-');
    }
  });

  it('missing gettext command skips catalog localization and installs normally in English', () => {
    const home = tempDir('home-no-gettext');
    mkdirSync(home, { recursive: true });
    const prefix = join(home, 'prefix');
    const { bin, log } = createFakeCurl();
    const restricted = createRestrictedBin(tempDir('bin-no-gettext'), ['gettext']);
    const result = runInstaller(
      ['--prefix', prefix, '--no-modify-path'],
      installEnv({
        home,
        path: `${bin}:${restricted}`,
        mirror: fixture.dist,
        log,
        extra: { LANGUAGE: 'es', LANG: 'es_ES.UTF-8' }
      })
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Cartapacio installed successfully.');
    expect(result.stdout).not.toContain('Cartapacio se instaló');
    expect(readFileSync(log, 'utf8')).not.toContain('cartapacio-locale-es.mo');
    expect(existsSync(join(prefix, 'share', 'locale', 'es', 'LC_MESSAGES', 'cartapacio.mo'))).toBe(
      true
    );
  });

  it('localization never weakens install safety across success, update, and failure flows', () => {
    const home = tempDir('home-localization-safety');
    mkdirSync(home, { recursive: true });
    const prefix = join(home, 'prefix');
    const badMirror = copyMirror('safety-bad-mirror');
    corruptChecksum(badMirror);

    const runFlow = (extra: NodeJS.ProcessEnv) => {
      rmSync(prefix, { recursive: true, force: true });
      const good = createFakeCurl();
      const goodEnv = installEnv({
        home,
        path: `${good.bin}:${process.env.PATH}`,
        mirror: fixture.dist,
        log: good.log,
        extra
      });
      const install = runInstaller(
        ['--version', '1.0.0', '--prefix', prefix, '--no-modify-path'],
        goodEnv
      );
      expect(install.status, install.stderr).toBe(0);
      const installedSnapshot = fileSnapshot(prefix, fixture.locales);

      const bad = createFakeCurl();
      const badEnv = installEnv({
        home,
        path: `${bad.bin}:${process.env.PATH}`,
        mirror: badMirror,
        log: bad.log,
        extra
      });
      const failedUpdate = runInstaller(
        ['--version', '1.0.0', '--prefix', prefix, '--no-modify-path'],
        badEnv
      );
      expect(failedUpdate.status).not.toBe(0);
      const afterFailedUpdate = fileSnapshot(prefix, fixture.locales);

      const update = runInstaller(
        ['--version', '1.0.0', '--prefix', prefix, '--no-modify-path'],
        goodEnv
      );
      expect(update.status, update.stderr).toBe(0);
      const afterUpdate = fileSnapshot(prefix, fixture.locales);
      return {
        install,
        failedUpdate,
        update,
        installedSnapshot,
        afterFailedUpdate,
        afterUpdate
      };
    };

    const english = runFlow({});
    const spanish = runFlow({ LANGUAGE: 'es', LANG: 'es_ES.UTF-8' });
    expect(spanish.install.status).toBe(english.install.status);
    expect(spanish.failedUpdate.status).toBe(english.failedUpdate.status);
    expect(spanish.update.status).toBe(english.update.status);
    expect(spanish.installedSnapshot).toEqual(english.installedSnapshot);
    expect(spanish.afterFailedUpdate).toEqual(english.afterFailedUpdate);
    expect(spanish.afterFailedUpdate).toEqual(spanish.installedSnapshot);
    expect(spanish.afterUpdate).toEqual(english.afterUpdate);
    expect(english.install.stdout).toContain('Cartapacio installed successfully.');
    expect(spanish.install.stdout).toContain('Cartapacio se instaló correctamente.');
    expect(english.failedUpdate.stderr).toContain('Error: Checksum verification failed.');
    expect(spanish.failedUpdate.stderr).toContain('Error: la verificación de la suma falló.');
  });
});

function assertDefaultLayoutFields(prefix: string): void {
  for (const file of [
    ['bin', 'cartapacio'],
    ['bin', 'cartapacio-mcp'],
    ['lib', 'cartapacio', 'cartapacio'],
    ['share', 'applications', 'io.github.cartapacio.Cartapacio.desktop'],
    ['share', 'icons', 'hicolor', 'scalable', 'apps', 'io.github.cartapacio.Cartapacio.svg']
  ]) {
    expect(existsSync(join(prefix, ...file)), file.join('/')).toBe(true);
  }
}
