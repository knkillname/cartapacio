import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

function metadataFixture(version = '1.0.0'): string {
  const dir = tempDir('metadata');
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'cartapacio', version }));
  writeFileSync(
    join(dir, 'CHANGELOG.md'),
    `# Changelog\n\n## [Unreleased]\n\n## [${version}] - 2026-12-19\n\n- Added.\n\n[Unreleased]: https://example.com/compare/v${version}...HEAD\n[${version}]: https://example.com/compare/v0.3.0...v${version}\n`
  );
  return dir;
}

function runMetadata(root: string, tag?: string): string {
  const args = ['scripts/release/check-release-metadata.sh', '--root', root];
  if (tag) args.push(tag);
  return execFileSync('bash', args, { cwd: ROOT, encoding: 'utf8' });
}

describe.skipIf(process.platform === 'win32')('release metadata validation', () => {
  it('accepts matching package version, tag, dated changelog section, and comparison links', () => {
    const root = metadataFixture();
    expect(runMetadata(root, 'v1.0.0')).toContain('version 1.0.0');
    expect(runMetadata(root)).toContain('version 1.0.0');
  });

  it('rejects tag mismatch, malformed semver, missing dated section, and missing comparison links', () => {
    const root = metadataFixture();
    expect(() => runMetadata(root, 'v1.0.1')).toThrow();
    expect(() => runMetadata(root, 'v')).toThrow();
    const missingSection = metadataFixture();
    writeFileSync(
      join(missingSection, 'CHANGELOG.md'),
      '# Changelog\n\n## [Unreleased]\n\n[Unreleased]: x\n[1.0.0]: y\n'
    );
    expect(() => runMetadata(missingSection)).toThrow();
    const missingLink = metadataFixture();
    writeFileSync(
      join(missingLink, 'CHANGELOG.md'),
      '# Changelog\n\n## [Unreleased]\n\n## [1.0.0] - 2026-12-19\n\n[Unreleased]: x\n'
    );
    expect(() => runMetadata(missingLink)).toThrow();
    const missingUnreleased = metadataFixture();
    writeFileSync(
      join(missingUnreleased, 'CHANGELOG.md'),
      '# Changelog\n\n## [Unreleased]\n\n## [1.0.0] - 2026-12-19\n\n[1.0.0]: y\n'
    );
    expect(() => runMetadata(missingUnreleased)).toThrow();
    const badSemver = tempDir('bad-semver');
    writeFileSync(join(badSemver, 'package.json'), JSON.stringify({ version: 'one' }));
    writeFileSync(join(badSemver, 'CHANGELOG.md'), '## [Unreleased]\n');
    expect(() => runMetadata(badSemver)).toThrow();
    // Current repository metadata is valid for its package version.
    expect(runMetadata(ROOT, 'v1.0.0')).toContain('Release metadata valid');
  });
});

describe('CI workflows and devcontainer', () => {
  it('wires strict verification on push/PR and tag release quality gates for both architectures', () => {
    const verify = parse(readFileSync(join(ROOT, '.github/workflows/verify.yml'), 'utf8')) as {
      on: Record<string, unknown>;
      jobs: { verify: { steps: { name?: string; run?: string; uses?: string }[] } };
    };
    expect(verify.on).toHaveProperty('push');
    expect(verify.on).toHaveProperty('pull_request');
    expect(verify.on).toHaveProperty('workflow_call');
    const verifySteps = verify.jobs.verify.steps;
    const verifyUses = verifySteps
      .map((step) => step.uses)
      .filter((uses): uses is string => Boolean(uses));
    expect(verifyUses).toEqual(
      expect.arrayContaining(['actions/checkout@v7', 'actions/setup-node@v7'])
    );
    const verifyText = verifySteps.map((step) => step.run ?? '').join('\n');
    expect(verifyText).toContain('scripts/verify/verify.sh');
    expect(verifyText).toContain('gettext');
    expect(verifyText).toContain('dpkg-dev');
    expect(verifyText).toContain('npm ci');
    expect(verifyText).toContain('openspec');
    expect(verifyText).toContain('xvfb-run');
    expect(verifyText).toContain('npm run test:e2e');
    expect(verifyText).toContain('npm run check:scenarios');
    const playwrightIndex = verifySteps.findIndex((step) =>
      (step.run ?? '').includes('npm run test:e2e')
    );
    const coverageIndex = verifySteps.findIndex((step) =>
      (step.run ?? '').includes('npm run check:scenarios')
    );
    expect(playwrightIndex).toBeGreaterThanOrEqual(0);
    expect(coverageIndex).toBeGreaterThan(playwrightIndex);

    const release = parse(readFileSync(join(ROOT, '.github/workflows/release.yml'), 'utf8')) as {
      on: { push: { tags: string[] } };
      jobs: Record<
        string,
        {
          uses?: string;
          needs?: string[];
          runs_on?: string;
          strategy?: { matrix: { include: { runner: string; arch: string }[] } };
          steps: { name?: string; run?: string; uses?: string }[];
        }
      >;
    };
    expect(release.on.push.tags).toContain('v*');
    expect(release.jobs.verify?.uses).toBe('./.github/workflows/verify.yml');
    expect(release.jobs.build!.needs).toEqual(expect.arrayContaining(['verify', 'metadata']));
    expect(release.jobs.publish!.needs).toEqual(
      expect.arrayContaining(['verify', 'metadata', 'build'])
    );
    const matrix = release.jobs.build!.strategy?.matrix.include ?? [];
    expect(matrix).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ runner: 'ubuntu-26.04', arch: 'x86_64' }),
        expect.objectContaining({ runner: 'ubuntu-26.04-arm', arch: 'aarch64' })
      ])
    );
    const releaseSteps = Object.values(release.jobs).flatMap((job) => job.steps ?? []);
    const releaseUses = releaseSteps
      .map((step) => step.uses)
      .filter((uses): uses is string => Boolean(uses));
    expect(releaseUses).toEqual(
      expect.arrayContaining([
        'actions/checkout@v7',
        'actions/setup-node@v7',
        'actions/upload-artifact@v7',
        'actions/download-artifact@v8'
      ])
    );
    const allWorkflowUses = [...verifyUses, ...releaseUses];
    expect(
      allWorkflowUses.filter((uses) =>
        /^actions\/(?:checkout|setup-node|upload-artifact|download-artifact)@v[1-4](?:$|\.)/u.test(
          uses
        )
      )
    ).toEqual([]);
    const releaseText = releaseSteps.map((step) => step.run ?? '').join('\n');
    expect(releaseText).toContain('check-release-metadata.sh');
    expect(releaseText).toContain('package-release.sh');
    expect(releaseText).toContain('cartapacio-mcp');
    expect(releaseText).toContain('cartapacio-locale-');
    expect(releaseText).toContain('sha256sum -c');
    expect(releaseText).toContain('dpkg-deb --info');
    expect(releaseText).toContain('gh release');
    expect(releaseText).toContain('x86_64');
    expect(releaseText).toContain('aarch64');
  });

  it('publishes a rolling dev prerelease from main without changing stable latest resolution', () => {
    const dev = parse(readFileSync(join(ROOT, '.github/workflows/dev.yml'), 'utf8')) as {
      on: { push?: { branches?: string[] }; workflow_dispatch?: unknown };
      permissions?: { contents?: string };
      concurrency?: { group?: string; 'cancel-in-progress'?: boolean };
      jobs: Record<
        string,
        {
          needs?: string[];
          strategy?: { matrix?: { include?: { arch?: string; runner?: string }[] } };
          steps?: { name?: string; run?: string; uses?: string; with?: Record<string, unknown> }[];
        }
      >;
    };
    expect(dev.on.push?.branches).toEqual(['main']);
    expect(dev.on).toHaveProperty('workflow_dispatch');
    expect(dev.permissions?.contents).toBe('write');
    expect(dev.concurrency?.group).toBe('development-release');
    expect(dev.concurrency?.['cancel-in-progress']).toBe(true);
    expect(dev.jobs.linux?.strategy?.matrix?.include).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ runner: 'ubuntu-26.04', arch: 'x86_64' }),
        expect.objectContaining({ runner: 'ubuntu-26.04-arm', arch: 'aarch64' })
      ])
    );
    expect(dev.jobs.macos?.strategy?.matrix?.include).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ runner: 'macos-15', arch: 'arm64' }),
        expect.objectContaining({ runner: 'macos-15-intel', arch: 'x64' })
      ])
    );
    expect(dev.jobs.publish?.needs).toEqual(expect.arrayContaining(['linux', 'macos', 'windows']));
    const allSteps = Object.values(dev.jobs).flatMap((job) => job.steps ?? []);
    const text = allSteps.map((step) => step.run ?? '').join('\n');
    expect(text).toContain('scripts/release/linux/package-release.sh');
    expect(text).toContain('scripts/i18n/i18n.ts compile');
    expect(text).toContain('--version dev');
    expect(text).toContain('scripts/release/macos/finalize-macos.ts');
    expect(text).toContain('scripts/release/windows/finalize-windows.ts');
    expect(text).toContain('gh release view dev');
    expect(text).toContain('gh release create dev');
    expect(text).toContain('gh release upload dev');
    expect(text).toContain('--prerelease');
    expect(text).toContain('--clobber');
    expect(text).toContain('Cartapacio-dev-win32-x64.zip');
    expect(text).not.toContain('/releases/latest');
  });

  it('enables every platform verification job and builds a Debian package dry-run artifact on Ubuntu 26.04', () => {
    const verify = parse(readFileSync(join(ROOT, '.github/workflows/verify.yml'), 'utf8')) as {
      jobs: Record<
        string,
        {
          name?: string;
          if?: unknown;
          'runs-on'?: string;
          strategy?: {
            matrix?: {
              include?: { runner?: string; arch?: string; deb_arch?: string; platform?: string }[];
            };
          };
          steps?: { name?: string; run?: string; uses?: string; with?: Record<string, unknown> }[];
        }
      >;
    };
    expect(Object.keys(verify.jobs)).toEqual(['verify', 'linux', 'windows', 'macos']);
    for (const [job, name] of [
      ['verify', 'Verify'],
      ['linux', 'Linux'],
      ['windows', 'Windows'],
      ['macos', 'MacOS']
    ] as const) {
      expect(verify.jobs[job], job).toBeTruthy();
      expect(verify.jobs[job]?.name, job).toBe(name);
      expect(verify.jobs[job]?.if, `${job} must not be gated`).toBeUndefined();
    }
    const verifyText = (verify.jobs.verify?.steps ?? []).map((step) => step.run ?? '').join('\n');
    expect(verifyText).toContain('xvfb-run -a npm run test:e2e');
    expect(verifyText).not.toContain('when configured');
    expect(verifyText).not.toContain('if [ -f config/playwright.config.ts ]');
    expect(verifyText).not.toContain('CARTAPACIO_ENABLE_');

    const linux = verify.jobs.linux!;
    expect(linux['runs-on']).toBe('${{ matrix.runner }}');
    expect(linux.strategy?.matrix?.include).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          runner: 'ubuntu-26.04',
          arch: 'x86_64',
          deb_arch: 'amd64',
          platform: 'linux/amd64'
        }),
        expect.objectContaining({
          runner: 'ubuntu-26.04-arm',
          arch: 'aarch64',
          deb_arch: 'arm64',
          platform: 'linux/arm64'
        })
      ])
    );
    const linuxText = (linux.steps ?? []).map((step) => step.run ?? '').join('\n');
    expect(linuxText).toContain(
      'scripts/release/linux/package-release.sh --arch "${{ matrix.arch }}" --output dist'
    );
    expect(linuxText).toContain('cartapacio_${version}_${deb_arch}.deb');
    expect(linuxText).toContain('sha256sum -c');
    expect(linuxText).toContain('dpkg-deb --info "$deb"');
    expect(linuxText).toContain('dpkg-deb --contents "$deb"');
    expect(linuxText).toContain('dpkg-deb --field "$deb" Package');
    expect(linuxText).toContain('dpkg-deb --field "$deb" Architecture');
    expect(linuxText).toContain('rpm -qp --qf');
    expect(linuxText).toContain('docker run --rm --platform "$platform"');
    expect(linuxText).toContain('fedora:43');
    expect(linuxText).toContain('scripts/release/linux/rpm-fedora-smoke.sh');
    const uploads = (linux.steps ?? []).filter((step) =>
      step.uses?.startsWith('actions/upload-artifact')
    );
    const debUpload = uploads.find((step) => step.with?.name === 'deb-dry-run-${{ matrix.arch }}');
    expect(debUpload).toBeTruthy();
    expect(String(debUpload?.with?.path)).toContain('dist/cartapacio_*.deb');
    expect(String(debUpload?.with?.path)).toContain('dist/cartapacio_*.deb.sha256');
    expect(debUpload?.with?.['if-no-files-found']).toBe('error');
    const rpmUpload = uploads.find((step) => step.with?.name === 'rpm-dry-run-${{ matrix.arch }}');
    expect(rpmUpload).toBeTruthy();
    expect(String(rpmUpload?.with?.path)).toContain('dist/cartapacio-*.rpm');
    expect(String(rpmUpload?.with?.path)).toContain('dist/cartapacio-*.rpm.sha256');
    expect(rpmUpload?.with?.['if-no-files-found']).toBe('error');
  });

  it('devcontainer provides Node, Electron runtime libraries, Playwright display, gettext, and dpkg tooling', () => {
    const config = JSON.parse(
      readFileSync(join(ROOT, '.devcontainer/devcontainer.json'), 'utf8')
    ) as {
      features: Record<string, unknown>;
      remoteUser: string;
      runArgs: string[];
      mounts: string[];
      containerEnv: Record<string, string>;
    };
    expect(Object.keys(config.features)).toEqual(
      expect.arrayContaining([
        'ghcr.io/devcontainers/features/node:1',
        'ghcr.io/devcontainers/features/github-cli:1'
      ])
    );
    expect(config.remoteUser).toBe('vscode');
    expect(config.runArgs).toEqual(
      expect.arrayContaining(['DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR'])
    );
    expect(config.mounts.join('\n')).toContain('/tmp/.X11-unix');
    expect(config.mounts.join('\n')).toContain('XDG_RUNTIME_DIR');
    expect(config.containerEnv.LIBGL_ALWAYS_SOFTWARE).toBe('1');
    const dockerfile = readFileSync(join(ROOT, '.devcontainer/Dockerfile'), 'utf8');
    for (const token of [
      'gettext',
      'dpkg-dev',
      'fakeroot',
      'xvfb',
      'libgtk-3-0t64',
      'libnss3',
      'fonts-cantarell',
      'openspec',
      'opencode'
    ]) {
      expect(dockerfile).toContain(token);
    }
  });
});
