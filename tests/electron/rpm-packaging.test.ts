import { spawnSync } from 'node:child_process';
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
import { parse } from 'yaml';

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

function shippedLocales(): string[] {
  return readFileSync(join(ROOT, 'po', 'LINGUAS'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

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

function createStage(base: string): string {
  const stage = join(base, 'stage');
  mkdirSync(join(stage, 'lib', 'cartapacio', 'resources', 'app'), { recursive: true });
  mkdirSync(join(stage, 'lib', 'cartapacio', 'resources', 'locale'), { recursive: true });
  writeFileSync(join(stage, 'cartapacio'), '#!/bin/sh\nexit 0\n');
  chmodSync(join(stage, 'cartapacio'), 0o755);
  writeFileSync(join(stage, 'cartapacio-mcp'), '#!/bin/sh\nexit 0\n');
  chmodSync(join(stage, 'cartapacio-mcp'), 0o755);
  writeFileSync(join(stage, 'lib', 'cartapacio', 'cartapacio'), readFileSync('/bin/true'));
  chmodSync(join(stage, 'lib', 'cartapacio', 'cartapacio'), 0o755);
  writeFileSync(join(stage, 'lib', 'cartapacio', 'chrome-sandbox'), 'sandbox');
  writeFileSync(
    join(stage, 'lib', 'cartapacio', 'resources', 'app', 'package.json'),
    '{"name":"cartapacio","main":"out/main/index.js"}\n'
  );
  writeFileSync(
    join(stage, 'io.github.cartapacio.Cartapacio.desktop'),
    '[Desktop Entry]\nExec=cartapacio %f\n'
  );
  writeFileSync(
    join(stage, 'io.github.cartapacio.Cartapacio.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg"/>\n'
  );
  writeFileSync(join(stage, 'LICENSE'), readFileSync(join(ROOT, 'LICENSE')));
  for (const locale of shippedLocales()) {
    const localeDir = join(stage, 'share', 'locale', locale, 'LC_MESSAGES');
    mkdirSync(localeDir, { recursive: true });
    writeFileSync(join(localeDir, 'cartapacio.mo'), `mo-${locale}`);
    writeFileSync(
      join(stage, 'share', 'locale', `cartapacio.${locale}.json`),
      `{"locale":"${locale}"}\n`
    );
    writeFileSync(
      join(stage, 'lib', 'cartapacio', 'resources', 'locale', `cartapacio.${locale}.json`),
      `{"locale":"${locale}"}\n`
    );
  }
  return stage;
}

function buildRpm(
  base: string,
  stage: string,
  arch: 'x86_64' | 'aarch64',
  version = '1.0.0'
): string {
  const rpm = join(base, 'out', `cartapacio-${version}-1.${arch}.rpm`);
  const result = run('bash', [
    'scripts/release/linux/build-rpm.sh',
    '--stage',
    stage,
    '--version',
    version,
    '--arch',
    arch,
    '--output',
    rpm
  ]);
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain('Built RPM package');
  return rpm;
}

describe.skipIf(process.platform !== 'linux')('RPM packaging', () => {
  it('builds a checksummed native RPM with metadata, payload layout, dependencies, and scriptlet', () => {
    const base = tempDir('rpm-build');
    const stage = createStage(base);
    const rpm = buildRpm(base, stage, 'x86_64');
    expect(existsSync(rpm)).toBe(true);
    expect(existsSync(`${rpm}.sha256`)).toBe(true);
    expect(
      mustRun('sha256sum', ['-c', `${rpm.split('/').at(-1)}.sha256`], {
        cwd: join(base, 'out')
      })
    ).toContain('OK');

    const metadata = mustRun('rpm', [
      '-qp',
      '--queryformat',
      '%{NAME}|%{VERSION}|%{RELEASE}|%{ARCH}|%{LICENSE}|%{URL}\\n%{SUMMARY}\\n',
      rpm
    ]);
    expect(metadata).toContain(
      'cartapacio|1.0.0|1|x86_64|MIT|https://github.com/knkillname/cartapacio'
    );
    expect(metadata).toContain('Personal desktop wiki for local Markdown pages');

    const requires = mustRun('rpm', ['-qp', '--requires', rpm]);
    expect(requires.split('\n')).toContain('nodejs');
    expect(requires).toContain('libc.so.6()(64bit)');
    for (const debianOnly of [
      'libgtk-3-0t64',
      'libasound2t64',
      'libnss3',
      'libgbm1',
      'libxss1',
      'libxtst6',
      'libatspi2.0-0'
    ]) {
      expect(requires).not.toContain(debianOnly);
    }

    const files = mustRun('rpm', ['-qpl', rpm]);
    for (const expected of [
      '/usr/bin/cartapacio',
      '/usr/bin/cartapacio-mcp',
      '/usr/lib64/cartapacio/cartapacio',
      '/usr/lib64/cartapacio/chrome-sandbox',
      '/usr/lib64/cartapacio/resources/app/package.json',
      '/usr/share/applications/io.github.cartapacio.Cartapacio.desktop',
      '/usr/share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg',
      '/usr/share/doc/cartapacio/LICENSE',
      ...shippedLocales().flatMap((locale) => [
        `/usr/share/locale/${locale}/LC_MESSAGES/cartapacio.mo`,
        `/usr/share/locale/cartapacio.${locale}.json`
      ])
    ]) {
      expect(files, expected).toContain(expected);
    }
    expect(files).not.toContain('/etc/apparmor.d/io.github.cartapacio.Cartapacio');
    expect(files).not.toContain('/usr/lib/cartapacio/cartapacio');
    expect(files).not.toContain('md5sums');

    const scripts = mustRun('rpm', ['-qp', '--scripts', rpm]);
    expect(scripts).toContain('chmod 4755 /usr/lib64/cartapacio/chrome-sandbox');

    const extract = join(base, 'extract');
    mkdirSync(extract, { recursive: true });
    mustRun('bash', ['-c', 'rpm2cpio "$1" | (cd "$2" && cpio -idmu --quiet)', '--', rpm, extract]);
    expect(existsSync(join(extract, 'usr', 'bin', 'cartapacio'))).toBe(true);
    expect(
      existsSync(join(extract, 'usr', 'lib64', 'cartapacio', 'resources', 'app', 'package.json'))
    ).toBe(true);
    expect(existsSync(join(extract, 'etc', 'apparmor.d'))).toBe(false);
    const spec = readFileSync(join(ROOT, 'packaging/rpm/cartapacio.spec'), 'utf8');
    expect(spec).toContain('%global _libdir /usr/lib64');
    expect(spec).toContain('%{_libdir}/cartapacio');
    expect(spec).not.toContain('cartapacio_libdir');
  });

  it('rejects missing staged inputs and unsupported architectures before writing output', () => {
    const base = tempDir('rpm-invalid');
    const stage = createStage(base);
    const out = join(base, 'out');
    const unsupported = join(out, 'unsupported.rpm');
    let result = run('bash', [
      'scripts/release/linux/build-rpm.sh',
      '--stage',
      stage,
      '--version',
      '1.0.0',
      '--arch',
      'sparc',
      '--output',
      unsupported
    ]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Unsupported RPM architecture');
    expect(existsSync(unsupported)).toBe(false);

    rmSync(join(stage, 'cartapacio-mcp'));
    const missingFile = join(out, 'missing-file.rpm');
    result = run('bash', [
      'scripts/release/linux/build-rpm.sh',
      '--stage',
      stage,
      '--version',
      '1.0.0',
      '--arch',
      'x86_64',
      '--output',
      missingFile
    ]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Staged release is missing cartapacio-mcp');
    expect(existsSync(missingFile)).toBe(false);

    writeFileSync(join(stage, 'cartapacio-mcp'), '#!/bin/sh\nexit 0\n');
    chmodSync(join(stage, 'cartapacio-mcp'), 0o755);
    rmSync(join(stage, 'share', 'locale'), { recursive: true, force: true });
    const missingLocale = join(out, 'missing-locale.rpm');
    result = run('bash', [
      'scripts/release/linux/build-rpm.sh',
      '--stage',
      stage,
      '--version',
      '1.0.0',
      '--arch',
      'x86_64',
      '--output',
      missingLocale
    ]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('shipped locale catalogs');
    expect(existsSync(missingLocale)).toBe(false);
  });

  it('targets aarch64 fixtures and keeps Debian-only hardening out of the RPM', () => {
    const base = tempDir('rpm-arm64');
    const stage = createStage(base);
    const rpm = buildRpm(base, stage, 'aarch64');
    expect(mustRun('rpm', ['-qp', '--queryformat', '%{NAME}|%{VERSION}|%{ARCH}\n', rpm])).toContain(
      'cartapacio|1.0.0|aarch64'
    );
    const files = mustRun('rpm', ['-qpl', rpm]);
    expect(files).not.toContain('apparmor');
    expect(files).not.toContain('md5sums');
  });

  it('documents the Fedora container validation and CI dry-run artifact workflow', () => {
    const verify = parse(readFileSync(join(ROOT, '.github/workflows/verify.yml'), 'utf8')) as {
      on: Record<string, unknown>;
      jobs: Record<
        string,
        {
          strategy?: {
            matrix?: { include?: { runner?: string; arch?: string; platform?: string }[] };
          };
          steps: { name?: string; run?: string; uses?: string; with?: Record<string, unknown> }[];
        }
      >;
    };
    expect(verify.on).toHaveProperty('push');
    expect(verify.on).toHaveProperty('pull_request');
    expect(verify.on).toHaveProperty('workflow_dispatch');
    const verifyInstall = verify.jobs.verify?.steps.map((step) => step.run ?? '').join('\n') ?? '';
    expect(verifyInstall).toContain('rpm');
    expect(verifyInstall).toContain('cpio');
    const rpmJob = verify.jobs.rpm;
    expect(rpmJob).toBeTruthy();
    expect(rpmJob?.strategy?.matrix?.include).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          runner: 'ubuntu-26.04',
          arch: 'x86_64',
          platform: 'linux/amd64'
        }),
        expect.objectContaining({
          runner: 'ubuntu-26.04-arm',
          arch: 'aarch64',
          platform: 'linux/arm64'
        })
      ])
    );
    const rpmSteps = rpmJob?.steps ?? [];
    expect(
      rpmSteps.some((step) => (step.run ?? '').includes('scripts/release/linux/package-release.sh'))
    ).toBe(true);
    expect(rpmSteps.map((step) => step.run ?? '').join('\n')).toContain(
      '--arch "${{ matrix.arch }}"'
    );
    const upload = rpmSteps.find((step) => step.uses?.startsWith('actions/upload-artifact'));
    expect(upload).toBeTruthy();
    expect(upload?.with?.name).toBe('rpm-dry-run-${{ matrix.arch }}');
    expect(upload?.with?.path).toContain('dist/cartapacio-*.rpm');
    expect(upload?.with?.path).toContain('dist/cartapacio-*.rpm.sha256');
    const fedora = verify.jobs['rpm-fedora'];
    expect(fedora).toBeTruthy();
    expect(fedora?.strategy?.matrix?.include).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          runner: 'ubuntu-26.04',
          arch: 'x86_64',
          platform: 'linux/amd64'
        }),
        expect.objectContaining({
          runner: 'ubuntu-26.04-arm',
          arch: 'aarch64',
          platform: 'linux/arm64'
        })
      ])
    );
    const download = fedora?.steps.find((step) =>
      step.uses?.startsWith('actions/download-artifact')
    );
    expect(download?.with?.name).toBe('rpm-dry-run-${{ matrix.arch }}');
    const fedoraText = fedora?.steps.map((step) => step.run ?? '').join('\n') ?? '';
    expect(fedoraText).toContain('docker run --rm --platform "$platform"');
    expect(fedoraText).toContain('fedora:43');
    expect(fedoraText).toContain('scripts/release/linux/rpm-fedora-smoke.sh');

    const smoke = readFileSync(join(ROOT, 'scripts/release/linux/rpm-fedora-smoke.sh'), 'utf8');
    for (const command of [
      'dnf install -y --nogpgcheck',
      'dnf reinstall',
      'dnf remove -y cartapacio',
      'xvfb-run -a node',
      'scripts/release/linux/rpm-smoke.ts',
      'sha256sum',
      'rpm -q cartapacio'
    ]) {
      expect(smoke, command).toContain(command);
    }
    const smokeRunner = readFileSync(
      join(ROOT, 'scripts/release/smoke/packaged-app-smoke.ts'),
      'utf8'
    );
    expect(smokeRunner).not.toContain('playwright');
    expect(smokeRunner).toContain('Target.attachToTarget');
    expect(smokeRunner).toContain('Page content');
    expect(readFileSync(join(ROOT, 'scripts/release/linux/rpm-smoke.ts'), 'utf8')).toContain(
      '../smoke/packaged-app-smoke.ts'
    );

    const release = parse(readFileSync(join(ROOT, '.github/workflows/release.yml'), 'utf8')) as {
      on: { push: { tags: string[] } };
      jobs: {
        build: {
          steps: { name?: string; run?: string; uses?: string; with?: Record<string, unknown> }[];
        };
        publish: { steps: { name?: string; run?: string }[] };
      };
    };
    expect(release.on.push.tags).toContain('v*');
    const buildSteps = release.jobs.build.steps;
    const buildDeps = buildSteps.map((step) => step.run ?? '').join('\n');
    expect(buildDeps).toContain('rpm cpio file');
    const buildText = buildSteps.map((step) => step.run ?? '').join('\n');
    expect(buildText).toContain('scripts/release/linux/package-release.sh');
    expect(buildText).toContain('sha256sum -c');
    expect(buildText).toContain('rpm -qp --qf');
    expect(buildText).toContain('rpm -qp --requires');
    expect(buildText).toContain('scripts/release/linux/rpm-fedora-smoke.sh');
    expect(buildText).toContain('fedora:43');
    const buildUpload = buildSteps.find((step) => step.uses?.startsWith('actions/upload-artifact'));
    expect(buildUpload?.with?.path).toContain('dist/cartapacio-*.rpm');
    expect(buildUpload?.with?.path).toContain('dist/cartapacio-*.rpm.sha256');

    const publishText = release.jobs.publish.steps.map((step) => step.run ?? '').join('\n');
    expect(publishText).toContain('rpm cpio');
    expect(publishText).toContain('cartapacio-${version}-1.${rpm_arch}.rpm');
    expect(publishText).toContain('cartapacio-${version}-1.${rpm_arch}.rpm.sha256');
    expect(publishText).toContain('rpm -qp --qf');
    expect(publishText).toContain('rpm -qp --requires');
    expect(publishText).toContain('dist/cartapacio-*.rpm');
    expect(publishText).toContain('dist/cartapacio-*.rpm.sha256');
  });
});
