import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const ROOT = process.cwd();
const DOCKERFILE = readFileSync(join(ROOT, '.devcontainer', 'Dockerfile'), 'utf8');
const DEVCONTAINER = JSON.parse(
  readFileSync(join(ROOT, '.devcontainer', 'devcontainer.json'), 'utf8')
) as { remoteUser: string };
const PACKAGE = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  scripts: Record<string, string>;
  devDependencies: Record<string, string>;
};

function run(
  command: string,
  args: string[]
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    env: process.env
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe('development environment scenarios', () => {
  it('bundled SVG assets and Electron packaging tooling are available from project dependencies', () => {
    for (const asset of ['app-icon.svg', 'notebook-illustration.svg']) {
      const path = join(ROOT, 'assets', asset);
      expect(existsSync(path), asset).toBe(true);
      const svg = readFileSync(path, 'utf8');
      expect(svg, asset).toMatch(/<svg[\s>]/);
      expect(svg, asset).toContain('</svg>');
    }
    const placeholder = readFileSync(
      join(ROOT, 'src', 'renderer', 'src', 'components', 'NoNotebookPlaceholder.vue'),
      'utf8'
    );
    expect(placeholder).toContain("import illustration from '../assets/notebook-illustration.svg'");
    const packaging = readFileSync(
      join(ROOT, 'scripts', 'release', 'linux', 'package-release.sh'),
      'utf8'
    );
    expect(packaging).toContain('assets/app-icon.svg');
    expect(packaging).toContain('io.github.cartapacio.Cartapacio.svg');

    expect(PACKAGE.devDependencies.electron).toMatch(/^\^?\d+\.\d+\.\d+/);
    expect(PACKAGE.devDependencies['electron-vite']).toMatch(/^\^?\d+\.\d+\.\d+/);
    expect(PACKAGE.scripts.build).toBe(
      'electron-vite build --config config/electron.vite.config.ts'
    );
    const tool = join(ROOT, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js');
    expect(existsSync(tool)).toBe(true);
    const version = run(process.execPath, [tool, '--version']);
    expect(version.status, version.stderr).toBe(0);
    expect(version.stdout).toContain('electron-vite');

    const electronPath = run(process.execPath, ['-e', "process.stdout.write(require('electron'))"]);
    expect(electronPath.status, electronPath.stderr).toBe(0);
    const resolvedElectron = electronPath.stdout.trim().split(/\r?\n/u).filter(Boolean).at(-1);
    expect(resolvedElectron, electronPath.stdout).toBeTruthy();
    expect(existsSync(resolvedElectron ?? ''), electronPath.stdout).toBe(true);
  });

  it('devcontainer installs opencode and openspec and exposes them on PATH for non-interactive shells', () => {
    expect(DEVCONTAINER.remoteUser).toBe('vscode');
    expect(DOCKERFILE).toContain('curl -fsSL https://openspec.dev/cli/install.sh | sh');
    expect(DOCKERFILE).toContain('curl -fsSL https://opencode.ai/install | bash');
    const pathLine = DOCKERFILE.split(/\r?\n/).find((line) => line.startsWith('ENV PATH='));
    expect(pathLine).toBeTruthy();
    expect(pathLine).toContain('/home/vscode/.local/bin');
    expect(pathLine).toContain('/home/vscode/.opencode/bin');
    expect(pathLine).toMatch(/:?\$\{?PATH\}?"?$/);
    expect(DOCKERFILE).toContain('USER vscode');
  });

  it('GNU gettext catalog tools are available on PATH in the development environment', () => {
    for (const tool of ['xgettext', 'msgfmt', 'msgmerge']) {
      const result = run(tool, ['--version']);
      expect(result.status, `${tool}: ${result.stderr}`).toBe(0);
      expect(result.stdout).toContain(tool);
      expect(result.stdout).toMatch(/GNU gettext/i);
    }
    expect(DOCKERFILE).toContain('gettext');
    const verify = readFileSync(join(ROOT, '.github', 'workflows', 'verify.yml'), 'utf8');
    expect(verify).toContain('gettext');
    const release = readFileSync(join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
    expect(release).toContain('gettext');
  });

  it.skipIf(process.platform !== 'linux')(
    'provides RPM packaging tooling and a Fedora validation environment',
    () => {
      for (const tool of ['rpmbuild', 'rpm']) {
        const result = run(tool, ['--version']);
        expect(result.status, `${tool}: ${result.stderr}`).toBe(0);
      }
      expect(DOCKERFILE).toContain('rpm');
      expect(DOCKERFILE).toContain('cpio');
      expect(DOCKERFILE).toContain('file');
      const verify = parse(
        readFileSync(join(ROOT, '.github', 'workflows', 'verify.yml'), 'utf8')
      ) as {
        on: Record<string, unknown>;
        jobs: Record<
          string,
          {
            strategy?: {
              matrix?: { include?: { runner?: string; arch?: string; platform?: string }[] };
            };
            steps: { run?: string; uses?: string; with?: Record<string, unknown> }[];
          }
        >;
      };
      expect(verify.on).toHaveProperty('workflow_dispatch');
      const verifyText = verify.jobs.verify?.steps.map((step) => step.run ?? '').join('\n') ?? '';
      expect(verifyText).toContain('rpm');
      expect(verifyText).toContain('cpio');
      expect(verifyText).toContain('file');
      expect(verify.jobs.linux).toBeTruthy();
      expect(verify.jobs.deb).toBeUndefined();
      expect(verify.jobs.rpm).toBeUndefined();
      expect(verify.jobs['rpm-fedora']).toBeUndefined();
      const expectedMatrix = expect.arrayContaining([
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
      ]);
      expect(verify.jobs.linux?.strategy?.matrix?.include).toEqual(expectedMatrix);
      const uploads = (verify.jobs.linux?.steps ?? []).filter((step) =>
        step.uses?.startsWith('actions/upload-artifact')
      );
      expect(uploads.map((step) => step.with?.name)).toEqual(
        expect.arrayContaining(['deb-dry-run-${{ matrix.arch }}', 'rpm-dry-run-${{ matrix.arch }}'])
      );
      const rpmUpload = uploads.find(
        (step) => step.with?.name === 'rpm-dry-run-${{ matrix.arch }}'
      );
      expect(rpmUpload?.with?.path).toContain('dist/cartapacio-*.rpm');
      const fedoraText = verify.jobs.linux?.steps.map((step) => step.run ?? '').join('\n') ?? '';
      expect(fedoraText).toContain('docker run --rm --platform "$platform"');
      expect(fedoraText).toContain('fedora:43');
      expect(fedoraText).toContain('scripts/release/linux/rpm-fedora-smoke.sh');
      const release = readFileSync(join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
      expect(release).toContain('rpm cpio file');
      expect(release).toContain('scripts/release/linux/rpm-fedora-smoke.sh');
      expect(release).toContain('dist/cartapacio-*.rpm');
    }
  );
});
