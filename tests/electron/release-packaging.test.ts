import { execFileSync } from 'node:child_process';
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

function run(command: string, args: string[], env: Record<string, string> = {}): string {
  return execFileSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

function createFixture() {
  const base = tempDir('release');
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
    CARTAPACIO_SKIP_BUILD: '1',
    CARTAPACIO_OUT_DIR: out,
    CARTAPACIO_ELECTRON_DIST: electron
  };
  const output = run(
    'bash',
    ['scripts/release/linux/package-release.sh', '--arch', 'x86_64', '--output', dist],
    env
  );
  expect(output).toContain('Release assets written');
  return { base, dist };
}

describe.skipIf(process.platform !== 'linux')('Linux release packaging', () => {
  it('builds checksummed Electron tarball, localized assets, and Debian package from staged inputs', () => {
    const { base, dist } = createFixture();
    const archive = join(dist, 'cartapacio-linux-x86_64.tar.gz');
    const deb = join(dist, 'cartapacio_1.0.0_amd64.deb');
    expect(existsSync(archive)).toBe(true);
    expect(existsSync(`${archive}.sha256`)).toBe(true);
    expect(existsSync(deb)).toBe(true);
    expect(existsSync(`${deb}.sha256`)).toBe(true);
    expect(
      execFileSync('sha256sum', ['-c', 'cartapacio-linux-x86_64.tar.gz.sha256'], {
        cwd: dist,
        encoding: 'utf8'
      }).length
    ).toBeGreaterThan(0);

    const listing = run('tar', ['-tzf', archive]);
    for (const expected of [
      'cartapacio-linux-x86_64/cartapacio',
      'cartapacio-linux-x86_64/cartapacio-mcp',
      'cartapacio-linux-x86_64/lib/cartapacio/resources/app/out/main/mcp.js',
      'cartapacio-linux-x86_64/lib/cartapacio/cartapacio',
      'cartapacio-linux-x86_64/lib/cartapacio/resources/app/package.json',
      'cartapacio-linux-x86_64/lib/cartapacio/resources/app/out/main/index.js',
      'cartapacio-linux-x86_64/lib/cartapacio/resources/app/out/preload/index.cjs',
      'cartapacio-linux-x86_64/lib/cartapacio/resources/app/out/renderer/index.html',
      'cartapacio-linux-x86_64/lib/cartapacio/resources/locale/cartapacio.es.json',
      'cartapacio-linux-x86_64/share/locale/es/LC_MESSAGES/cartapacio.mo',
      'cartapacio-linux-x86_64/share/locale/cartapacio.fr.json',
      'cartapacio-linux-x86_64/io.github.cartapacio.Cartapacio.desktop',
      'cartapacio-linux-x86_64/io.github.cartapacio.Cartapacio.svg',
      'cartapacio-linux-x86_64/LICENSE'
    ]) {
      expect(listing, expected).toContain(expected);
    }
    expect(listing).not.toContain('default_app.asar');

    const info = run('dpkg-deb', ['--info', deb]);
    expect(info).toContain('Version: 1.0.0');
    expect(info).toContain('Architecture: amd64');
    expect(info).toMatch(/Depends:.*libgtk-3-0t64/);
    expect(info).not.toMatch(/Depends:.*libgtk-4-1/);
    expect(info).not.toMatch(/Depends:.*libadwaita-1-0/);
    expect(info).toMatch(/Depends:.*nodejs/);
    const contents = run('dpkg-deb', ['--contents', deb]);
    for (const expected of [
      './usr/bin/cartapacio',
      './usr/bin/cartapacio-mcp',
      './usr/lib/cartapacio/cartapacio',
      './usr/lib/cartapacio/resources/app/package.json',
      './usr/share/applications/io.github.cartapacio.Cartapacio.desktop',
      './usr/share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg',
      './usr/share/locale/pt_BR/LC_MESSAGES/cartapacio.mo',
      './etc/apparmor.d/io.github.cartapacio.Cartapacio'
    ]) {
      expect(contents, expected).toContain(expected);
    }
    const postinst = run('dpkg-deb', ['--ctrl-tarfile', deb]);
    expect(Buffer.from(postinst, 'binary').length).toBeGreaterThan(0);
    const controlDir = join(base, 'control');
    run('dpkg-deb', ['--control', deb, controlDir]);
    const md5sums = readFileSync(join(controlDir, 'md5sums'), 'utf8');
    expect(md5sums).toContain('  usr/bin/cartapacio');
    expect(md5sums).toContain('  usr/bin/cartapacio-mcp');
    expect(md5sums).toContain('  usr/lib/cartapacio/cartapacio');
    expect(md5sums).toContain('  usr/share/doc/cartapacio/LICENSE');
    const rootDir = join(base, 'root');
    run('dpkg-deb', ['--extract', deb, rootDir]);
    expect(
      execFileSync('md5sum', ['-c', join(controlDir, 'md5sums')], {
        cwd: rootDir,
        encoding: 'utf8'
      }).trim().length
    ).toBeGreaterThan(0);

    const rpm = join(dist, 'cartapacio-1.0.0-1.x86_64.rpm');
    expect(existsSync(rpm)).toBe(true);
    expect(existsSync(`${rpm}.sha256`)).toBe(true);
    expect(
      execFileSync('sha256sum', ['-c', 'cartapacio-1.0.0-1.x86_64.rpm.sha256'], {
        cwd: dist,
        encoding: 'utf8'
      }).length
    ).toBeGreaterThan(0);
    expect(run('rpm', ['-qp', '--queryformat', '%{NAME}|%{VERSION}|%{ARCH}\n', rpm]).trim()).toBe(
      'cartapacio|1.0.0|x86_64'
    );
    const rpmFiles = run('rpm', ['-qpl', rpm]);
    for (const expected of [
      '/usr/bin/cartapacio',
      '/usr/bin/cartapacio-mcp',
      '/usr/lib64/cartapacio/cartapacio',
      '/usr/share/applications/io.github.cartapacio.Cartapacio.desktop',
      '/usr/share/locale/es/LC_MESSAGES/cartapacio.mo'
    ]) {
      expect(rpmFiles, expected).toContain(expected);
    }
    expect(rpmFiles).not.toContain('apparmor');
    const rpmRoot = join(base, 'rpm-root');
    mkdirSync(rpmRoot, { recursive: true });
    run('bash', ['-c', 'rpm2cpio "$1" | (cd "$2" && cpio -idmu --quiet)', '--', rpm, rpmRoot]);
    const rpmBin = join(rpmRoot, 'usr', 'bin', 'cartapacio');
    const rpmNotebook = join(base, 'rpm-notebook');
    mkdirSync(rpmNotebook, { recursive: true });
    run(rpmBin, [rpmNotebook]);

    // Installer installs and updates an existing prefix atomically from a local fixture mirror.
    const prefix = join(base, 'prefix');
    const installEnv = {
      CARTAPACIO_DOWNLOAD_BASE: `file://${dist}`,
      HOME: join(base, 'home')
    };
    const first = run(
      'bash',
      ['install/install-linux.sh', '--version', '1.0.0', '--prefix', prefix, '--no-modify-path'],
      installEnv
    );
    expect(first).toContain('Cartapacio installed successfully.');
    expect(existsSync(join(prefix, 'bin', 'cartapacio'))).toBe(true);
    expect(existsSync(join(prefix, 'bin', 'cartapacio-mcp'))).toBe(true);
    expect(existsSync(join(prefix, 'lib', 'cartapacio', 'resources', 'app', 'package.json'))).toBe(
      true
    );
    expect(existsSync(join(prefix, 'share', 'locale', 'es', 'LC_MESSAGES', 'cartapacio.mo'))).toBe(
      true
    );
    const desktop = readFileSync(
      join(prefix, 'share', 'applications', 'io.github.cartapacio.Cartapacio.desktop'),
      'utf8'
    );
    expect(desktop).toContain(`Exec="${join(prefix, 'bin', 'cartapacio')}" %f`);
    const second = run(
      'bash',
      ['install/install-linux.sh', '--version', '1.0.0', '--prefix', prefix, '--no-modify-path'],
      installEnv
    );
    expect(second).toContain('Cartapacio updated successfully.');
    expect(existsSync(join(prefix, 'bin', 'cartapacio-mcp'))).toBe(true);
    const mcpVersion = execFileSync(join(prefix, 'bin', 'cartapacio-mcp'), ['--version'], {
      encoding: 'utf8'
    });
    expect(mcpVersion).toContain('cartapacio-mcp');
  });

  it('builds an arm64 package and rejects missing staged inputs before writing output', () => {
    const base = tempDir('arm-release');
    const stage = join(base, 'stage');
    mkdirSync(join(stage, 'lib', 'cartapacio', 'resources'), { recursive: true });
    mkdirSync(join(stage, 'share', 'locale', 'es', 'LC_MESSAGES'), { recursive: true });
    for (const [file, contents] of [
      ['cartapacio', '#!/bin/sh\nexit 0\n'],
      ['cartapacio-mcp', '#!/bin/sh\nexit 0\n'],
      ['lib/cartapacio/cartapacio', '#!/bin/sh\nexit 0\n'],
      ['io.github.cartapacio.Cartapacio.desktop', '[Desktop Entry]\n'],
      ['io.github.cartapacio.Cartapacio.svg', '<svg/>\n'],
      ['LICENSE', 'MIT\n'],
      ['share/locale/es/LC_MESSAGES/cartapacio.mo', 'catalog']
    ] as const) {
      writeFileSync(join(stage, file), contents);
    }
    chmodSync(join(stage, 'cartapacio'), 0o755);
    chmodSync(join(stage, 'cartapacio-mcp'), 0o755);
    chmodSync(join(stage, 'lib', 'cartapacio', 'cartapacio'), 0o755);
    const deb = join(base, 'cartapacio_1.0.0_arm64.deb');
    run('bash', [
      'scripts/release/linux/build-deb.sh',
      '--stage',
      stage,
      '--version',
      '1.0.0',
      '--arch',
      'arm64',
      '--output',
      deb
    ]);
    const info = run('dpkg-deb', ['--info', deb]);
    expect(info).toContain('Version: 1.0.0');
    expect(info).toContain('Architecture: arm64');
    expect(info).toContain('Package: cartapacio');
    expect(info).toContain('Section: editors');
    expect(info).toContain('Priority: optional');
    expect(info).toContain('Maintainer: Cartapacio Contributors');
    expect(info).toContain('Homepage: https://github.com/knkillname/cartapacio');
    expect(info).toContain('Installed-Size:');
    expect(info).toMatch(/Depends:.*nodejs/);

    const bad = join(base, 'bad.deb');
    rmSync(join(stage, 'cartapacio-mcp'));
    expect(() =>
      run('bash', [
        'scripts/release/linux/build-deb.sh',
        '--stage',
        stage,
        '--version',
        '1.0.0',
        '--arch',
        'amd64',
        '--output',
        bad
      ])
    ).toThrow();
    expect(existsSync(bad)).toBe(false);
    writeFileSync(join(stage, 'cartapacio-mcp'), '#!/bin/sh\nexit 0\n');
    chmodSync(join(stage, 'cartapacio-mcp'), 0o755);
    rmSync(join(stage, 'share', 'locale'), { recursive: true, force: true });
    expect(() =>
      run('bash', [
        'scripts/release/linux/build-deb.sh',
        '--stage',
        stage,
        '--version',
        '1.0.0',
        '--arch',
        'amd64',
        '--output',
        bad
      ])
    ).toThrow();
    expect(existsSync(bad)).toBe(false);
  });

  it('keeps Electron fuses, Debian control template, AppArmor profile, and script syntax valid', () => {
    const fuses = JSON.parse(readFileSync(join(ROOT, 'packaging/electron-fuses.json'), 'utf8'));
    expect(fuses.RunAsNode).toBe(false);
    expect(fuses.EnableNodeOptionsEnvironmentVariable).toBe(false);
    expect(fuses.EnableNodeCliInspectArguments).toBe(false);
    const control = readFileSync(join(ROOT, 'packaging/debian/control.in'), 'utf8');
    expect(control).toContain('@VERSION@');
    expect(control).toContain('@ARCHITECTURE@');
    expect(control).toContain('@DEPENDS@');
    const profile = readFileSync(
      join(ROOT, 'packaging/apparmor/io.github.cartapacio.Cartapacio'),
      'utf8'
    );
    expect(profile).toContain('userns,');
    run('bash', ['-n', 'install/install-linux.sh']);
    run('bash', ['-n', 'scripts/release/linux/package-release.sh']);
    run('bash', ['-n', 'scripts/release/linux/build-deb.sh']);
  });
});
