// @vitest-environment happy-dom
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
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
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { nodeTsArgs } from './helpers/tsx.js';
import { parse } from 'yaml';
import Icon from '../src/renderer/src/components/Icon.vue';
import { CloseCoordinator, WindowStateTracker } from '../src/electron/main/lifecycle.js';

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

function readRepo(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

function createDebStage(base: string, binary: string | Buffer): string {
  const stage = join(base, 'stage');
  mkdirSync(join(stage, 'lib', 'cartapacio', 'resources', 'app'), { recursive: true });
  mkdirSync(join(stage, 'lib', 'cartapacio', 'resources', 'locale'), { recursive: true });
  mkdirSync(join(stage, 'share', 'locale', 'es', 'LC_MESSAGES'), { recursive: true });
  for (const [file, contents] of [
    ['cartapacio', '#!/bin/sh\nexit 0\n'],
    ['cartapacio-mcp', '#!/bin/sh\nexit 0\n'],
    ['io.github.cartapacio.Cartapacio.desktop', '[Desktop Entry]\nExec=cartapacio %f\n'],
    ['io.github.cartapacio.Cartapacio.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>\n'],
    ['LICENSE', 'MIT License\n'],
    ['lib/cartapacio/resources/app/package.json', '{"name":"cartapacio"}\n'],
    ['lib/cartapacio/resources/locale/cartapacio.es.json', '{"locale":"es"}\n'],
    ['share/locale/es/LC_MESSAGES/cartapacio.mo', 'catalog']
  ] as const) {
    writeFileSync(join(stage, file), contents);
  }
  writeFileSync(join(stage, 'lib', 'cartapacio', 'cartapacio'), binary);
  chmodSync(join(stage, 'cartapacio'), 0o755);
  chmodSync(join(stage, 'cartapacio-mcp'), 0o755);
  chmodSync(join(stage, 'lib', 'cartapacio', 'cartapacio'), 0o755);
  return stage;
}

function buildDeb(base: string, stage: string): string {
  const deb = join(base, 'cartapacio_1.0.0_amd64.deb');
  execFileSync(
    'bash',
    [
      'scripts/release/linux/build-deb.sh',
      '--stage',
      stage,
      '--version',
      '1.0.0',
      '--arch',
      'amd64',
      '--output',
      deb
    ],
    { cwd: ROOT, stdio: 'ignore' }
  );
  return deb;
}

describe('app-shell scenarios', () => {
  it('flushes pending edits and persisted window state during a clean window close', async () => {
    const coordinator = new CloseCoordinator();
    const flushed: string[] = [];
    const request = coordinator.requestClose(false, () => flushed.push('flush-pending-edits'));
    expect(flushed).toEqual(['flush-pending-edits']);
    expect(coordinator.isWaiting()).toBe(true);
    coordinator.resolveClose(true);
    await expect(request).resolves.toBe(true);
    expect(coordinator.isClosing()).toBe(true);
    expect(coordinator.isWaiting()).toBe(false);

    const saved: { width: number; height: number; maximized: boolean }[] = [];
    const tracker = new WindowStateTracker(null, (state) => saved.push(state), 1000);
    tracker.update({ width: 1280, height: 800 }, false);
    tracker.flush();
    expect(saved).toEqual([{ width: 1280, height: 800, maximized: false }]);

    const main = readRepo('src/electron/main/index.ts');
    expect(main).toContain("window.webContents.send('lifecycle:before-close')");
    expect(main).toContain('stateTracker.flush()');
    expect(main).toContain('window.destroy()');
    expect(main).toContain('if (quitting) app.quit()');
    expect(readRepo('src/renderer/src/App.vue')).toContain(
      'notebook.flushPending().then((ok) => bridge.resolveClose(ok))'
    );
  });

  it('renders bundled inline SVG icons without depending on the system icon theme', () => {
    const iconSource = readRepo('src/renderer/src/components/Icon.vue');
    const typeBlock = /export type IconName =([\s\S]*?);/u.exec(iconSource)?.[1] ?? '';
    const names = [...typeBlock.matchAll(/'([a-z-]+)'/gu)].map((match) => match[1]!);
    expect(names.length).toBeGreaterThanOrEqual(20);
    for (const name of names) {
      const wrapper = mount(Icon, { props: { name: name as never, size: 18 } });
      const svg = wrapper.find('svg');
      expect(svg.exists(), name).toBe(true);
      expect(svg.attributes('aria-hidden'), name).toBe('true');
      expect(svg.attributes('focusable'), name).toBe('false');
      expect(svg.attributes('href'), name).toBeUndefined();
      expect(svg.html(), name).not.toContain('<use');
      expect(svg.findAll('path, rect, circle, line, polyline').length, name).toBeGreaterThan(0);
      wrapper.unmount();
    }
    for (const asset of [
      'assets/app-icon.svg',
      'src/renderer/src/assets/app-icon.svg',
      'src/renderer/src/assets/notebook-illustration.svg'
    ]) {
      const text = readRepo(asset);
      expect(text, asset).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
      expect(text, asset).not.toMatch(/href=["']https?:/u);
    }
    expect(readRepo('src/renderer/index.html')).not.toContain('fonts.googleapis');
    expect(iconSource).not.toContain('gtk-');
  });

  it.skipIf(process.platform !== 'linux')(
    'packages the bundled Electron runtime with declared Ubuntu 26.04 system dependencies',
    () => {
      const base = tempDir('deb-runtime');
      const stage = createDebStage(base, '#!/bin/sh\nexit 0\n');
      const deb = buildDeb(base, stage);
      const info = execFileSync('dpkg-deb', ['--info', deb], { encoding: 'utf8' });
      for (const dependency of [
        'libgtk-3-0t64',
        'libnss3',
        'libasound2t64',
        'libgbm1',
        'libxss1',
        'libxtst6',
        'libatspi2.0-0',
        'nodejs'
      ]) {
        expect(info, dependency).toContain(dependency);
      }
      expect(info).not.toContain('libgtk-4-1');
      expect(info).not.toContain('libadwaita-1-0');
      const contents = execFileSync('dpkg-deb', ['--contents', deb], { encoding: 'utf8' });
      expect(contents).toContain('./usr/lib/cartapacio/cartapacio');
      expect(contents).toContain('./usr/lib/cartapacio/resources/app/package.json');
      expect(contents).toContain('./usr/lib/cartapacio/resources/locale/cartapacio.es.json');
      const packageScript = readRepo('scripts/release/linux/package-release.sh');
      expect(packageScript).toContain('cp -a "$ELECTRON_DIST/." "$TOP/lib/cartapacio/"');
      expect(packageScript).toContain('rm -f "$TOP/lib/cartapacio/resources/default_app.asar"');
      expect(packageScript).toContain('resources/locale/cartapacio.${locale}.json');
      expect(packageScript).toContain('share/locale/${locale}/LC_MESSAGES/cartapacio.mo');
    }
  );

  it.skipIf(process.platform !== 'linux')(
    'verifies dynamic library dependencies from the packaged Electron binary through dpkg-shlibdeps',
    () => {
      const probe = spawnSync('dpkg-shlibdeps', ['--version'], { encoding: 'utf8' });
      expect(probe.status).toBe(0);
      const base = tempDir('deb-shlibs');
      const stage = createDebStage(base, readFileSync(process.execPath));
      const deb = buildDeb(base, stage);
      const info = execFileSync('dpkg-deb', ['--info', deb], { encoding: 'utf8' });
      expect(info).toMatch(/Depends:.*libgtk-3-0t64/u);
      expect(info).toMatch(/Depends:.*libc6/u);
      const buildScript = readRepo('scripts/release/linux/build-deb.sh');
      expect(buildScript).toContain(
        'dpkg-shlibdeps -O usr/lib/cartapacio/cartapacio --ignore-missing-info'
      );
      expect(buildScript).toContain('merge_depends "$BASE_DEPENDS" "$SHLIBS_DEPENDS"');
    },
    120000
  );

  it('runs the ordered strict verification commands from scripts/verify/verify.sh', () => {
    const script = readRepo('scripts/verify/verify.sh');
    expect(script).toContain('#!/usr/bin/env bash');
    expect(script).toContain('set -euo pipefail');
    const commands = [
      'npm run format:check',
      'npm run lint',
      'npm run typecheck',
      'npm run check:limits',
      'npm test',
      'npm run build',
      'npm run docs:check',
      'openspec validate --all --strict',
      'node --import "$TSX_LOADER" scripts/coverage/check-spec-coverage.ts --links-only',
      'scripts/i18n/i18n.sh check'
    ];
    let previous = -1;
    for (const command of commands) {
      const index = script.indexOf(command);
      expect(index, command).toBeGreaterThan(previous);
      previous = index;
    }
    const packageJson = JSON.parse(readRepo('package.json')) as {
      scripts: Record<string, string>;
    };
    for (const key of [
      'format:check',
      'lint',
      'typecheck',
      'check:limits',
      'test',
      'build',
      'docs:check'
    ]) {
      expect(packageJson.scripts[key], key).toBeTruthy();
    }
    for (const file of [
      'scripts/verify/check-source-limits.ts',
      'scripts/verify/check-tsconfig.ts',
      'scripts/coverage/check-spec-coverage.ts',
      'scripts/i18n/i18n.sh',
      'scripts/verify/verify-platform.sh'
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
    const workflow = parse(readRepo('.github/workflows/verify.yml')) as {
      jobs: { windows?: { steps: { run?: string; uses?: string }[] } };
    };
    expect(workflow.jobs.windows).toBeTruthy();
    expect((workflow.jobs.windows?.steps ?? []).map((step) => step.run ?? '').join('\n')).toContain(
      'scripts/verify/verify-platform.sh'
    );
  });

  it('keeps standard root entry points and groups tool configuration under config/', () => {
    for (const file of [
      'AGENTS.md',
      'CHANGELOG.md',
      'LICENSE',
      'README.md',
      '.gitignore',
      'openmcp.json',
      'package-lock.json',
      'package.json',
      'tsconfig.json'
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
    for (const legacy of ['install.sh', 'install-macos.sh', 'install-windows.ps1']) {
      expect(existsSync(join(ROOT, legacy)), legacy).toBe(false);
    }
    for (const file of [
      'install/install-linux.sh',
      'install/install-macos.sh',
      'install/install-windows.ps1'
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
    if (process.platform !== 'win32') {
      for (const file of ['install/install-linux.sh', 'install/install-macos.sh']) {
        expect(statSync(join(ROOT, file)).mode & 0o111, file).toBeGreaterThan(0);
      }
    }
    for (const legacy of [
      'scripts/verify.sh',
      'scripts/verify-platform.sh',
      'scripts/check-source-limits.ts',
      'scripts/check-tsconfig.ts',
      'scripts/check-spec-coverage.ts',
      'scripts/spec-scenario-coverage',
      'scripts/i18n.sh',
      'scripts/i18n.ts',
      'scripts/check-release-metadata.sh',
      'scripts/package-release.sh',
      'scripts/build-deb.sh',
      'scripts/build-rpm.sh',
      'scripts/rpm-fedora-smoke.sh',
      'scripts/rpm-smoke.ts',
      'scripts/package-macos.ts',
      'scripts/finalize-macos.ts',
      'scripts/macos-release-common.ts',
      'scripts/macos-ci-smoke.sh',
      'scripts/package-windows.ts',
      'scripts/finalize-windows.ts',
      'scripts/windows-release-common.ts',
      'scripts/windows-smoke.ps1',
      'scripts/packaged-app-smoke.ts',
      'scripts/tooling-runtime.ts'
    ]) {
      expect(existsSync(join(ROOT, legacy)), legacy).toBe(false);
    }
    for (const file of [
      'scripts/lib/tooling-runtime.ts',
      'scripts/verify/verify.sh',
      'scripts/verify/verify-platform.sh',
      'scripts/verify/check-source-limits.ts',
      'scripts/verify/check-tsconfig.ts',
      'scripts/coverage/check-spec-coverage.ts',
      'scripts/coverage/spec-scenario-coverage/coverage.ts',
      'scripts/coverage/spec-scenario-coverage/manifest.ts',
      'scripts/coverage/spec-scenario-coverage/reports.ts',
      'scripts/coverage/spec-scenario-coverage/scenarios.ts',
      'scripts/coverage/spec-scenario-coverage/types.ts',
      'scripts/i18n/i18n.sh',
      'scripts/i18n/i18n.ts',
      'scripts/release/check-release-metadata.sh',
      'scripts/release/linux/package-release.sh',
      'scripts/release/linux/build-deb.sh',
      'scripts/release/linux/build-rpm.sh',
      'scripts/release/linux/rpm-fedora-smoke.sh',
      'scripts/release/linux/rpm-smoke.ts',
      'scripts/release/macos/package-macos.ts',
      'scripts/release/macos/finalize-macos.ts',
      'scripts/release/macos/macos-release-common.ts',
      'scripts/release/macos/macos-ci-smoke.sh',
      'scripts/release/windows/package-windows.ts',
      'scripts/release/windows/finalize-windows.ts',
      'scripts/release/windows/windows-release-common.ts',
      'scripts/release/windows/windows-smoke.ps1',
      'scripts/release/smoke/packaged-app-smoke.ts'
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
    if (process.platform !== 'win32') {
      for (const file of [
        'scripts/verify/verify.sh',
        'scripts/verify/verify-platform.sh',
        'scripts/i18n/i18n.sh',
        'scripts/release/check-release-metadata.sh',
        'scripts/release/linux/package-release.sh',
        'scripts/release/linux/build-deb.sh',
        'scripts/release/linux/build-rpm.sh',
        'scripts/release/linux/rpm-fedora-smoke.sh',
        'scripts/release/macos/macos-ci-smoke.sh'
      ]) {
        expect(statSync(join(ROOT, file)).mode & 0o111, file).toBeGreaterThan(0);
      }
    }
    for (const file of [
      'config/electron.vite.config.ts',
      'config/eslint.config.ts',
      'config/playwright.config.ts',
      'config/prettier.json',
      'config/prettierignore',
      'config/tsconfig.typedoc.json',
      'config/typedoc.json',
      'config/vitest.config.ts',
      'po/POTFILES'
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
    for (const removed of [
      'electron.vite.config.ts',
      'eslint.config.js',
      'config/eslint.config.js',
      'playwright.config.ts',
      'prettier.json',
      '.prettierrc.json',
      '.prettierignore',
      'tsconfig.typedoc.json',
      'typedoc.json',
      'vitest.config.ts',
      'POTFILES',
      'cartapacio.md'
    ]) {
      expect(existsSync(join(ROOT, removed)), removed).toBe(false);
    }
  });

  it('keeps strict ESLint, Prettier, TypeScript, and Vitest configuration in the repository', () => {
    for (const file of [
      'config/eslint.config.ts',
      'config/prettier.json',
      'tsconfig.json',
      'config/tsconfig.typedoc.json',
      'config/vitest.config.ts',
      'package.json'
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
    const eslint = readRepo('config/eslint.config.ts');
    expect(eslint).toContain("from '@eslint/js'");
    expect(eslint).toContain("from 'typescript-eslint'");
    expect(eslint).toContain("from 'eslint-plugin-vue'");
    expect(eslint).toContain("files: ['src/core/**/*.ts']");
    expect(eslint).toContain("files: ['src/renderer/**/*.{ts,vue}']");
    expect(eslint).toContain('Core must stay isomorphic: no node built-ins.');
    expect(eslint).toContain('Renderer must not import Node built-ins');
    expect(eslint).toContain("group: ['electron', 'electron/*']");
    const prettier = JSON.parse(readRepo('config/prettier.json')) as Record<string, unknown>;
    expect(prettier).toMatchObject({
      singleQuote: true,
      trailingComma: 'none',
      printWidth: 100,
      semi: true
    });
    const tsconfig = JSON.parse(readRepo('tsconfig.json')) as {
      compilerOptions: Record<string, unknown>;
    };
    expect(tsconfig.compilerOptions).toMatchObject({
      strict: true,
      noUncheckedIndexedAccess: true,
      exactOptionalPropertyTypes: true,
      noEmit: true
    });
    const vitest = readRepo('config/vitest.config.ts');
    expect(vitest).toContain("include: ['tests/**/*.test.ts']");
    expect(vitest).toContain("outputFile: 'out/test-results/vitest.json'");
    const packageJson = JSON.parse(readRepo('package.json')) as {
      scripts: Record<string, string>;
    };
    expect(packageJson.scripts.lint).toBe(
      'eslint --config config/eslint.config.ts --max-warnings=0 . && node --import tsx scripts/verify/check-tsconfig.ts'
    );
    expect(packageJson.scripts.format).toBe(
      'prettier --config config/prettier.json --ignore-path config/prettierignore --write .'
    );
    expect(packageJson.scripts.typecheck).toBe('vue-tsc --noEmit');
    expect(packageJson.scripts.test).toBe('vitest run --config config/vitest.config.ts');
  });

  it('keeps every repository source file within the 1000-line limit', () => {
    const result = spawnSync(
      process.execPath,
      nodeTsArgs('scripts/verify/check-source-limits.ts'),
      {
        cwd: ROOT,
        encoding: 'utf8'
      }
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Source file line limit OK');
  });

  it('rejects an oversized source file with its path and line count', () => {
    const fixture = tempDir('limits');
    mkdirSync(join(fixture, 'scripts', 'verify'), { recursive: true });
    mkdirSync(join(fixture, 'src'));
    copyFileSync(
      join(ROOT, 'scripts', 'verify', 'check-source-limits.ts'),
      join(fixture, 'scripts', 'verify', 'check-source-limits.ts')
    );
    writeFileSync(join(fixture, 'src', 'Okay.ts'), Array(1000).fill('const ok = 1;').join('\n'));
    const ok = spawnSync(process.execPath, nodeTsArgs('scripts/verify/check-source-limits.ts'), {
      cwd: fixture,
      encoding: 'utf8'
    });
    expect(ok.status, ok.stderr).toBe(0);

    writeFileSync(
      join(fixture, 'src', 'TooLong.ts'),
      Array(1001).fill('const tooLong = true;').join('\n')
    );
    const rejected = spawnSync(
      process.execPath,
      nodeTsArgs('scripts/verify/check-source-limits.ts'),
      {
        cwd: fixture,
        encoding: 'utf8'
      }
    );
    expect(rejected.status).not.toBe(0);
    expect(rejected.stderr).toContain('src/TooLong.ts: 1001 lines (limit 1000)');
    expect(rejected.stderr).not.toContain('Okay.ts');
  });

  it('declares a desktop folder placeholder and preserves it when generating the desktop entry', () => {
    const template = readRepo('packaging/io.github.cartapacio.Cartapacio.desktop.in');
    expect(template).toContain('Exec=cartapacio %f');
    expect(template).toContain('MimeType=inode/directory;');
    const out = join(tempDir('desktop-folder'), 'Cartapacio.desktop');
    const result = spawnSync(
      process.execPath,
      nodeTsArgs('scripts/i18n/i18n.ts', ['desktop', out]),
      {
        cwd: ROOT,
        encoding: 'utf8'
      }
    );
    expect(result.status, result.stderr).toBe(0);
    const generated = readFileSync(out, 'utf8');
    expect(generated).toContain('Exec=cartapacio %f');
    expect(generated).toContain('MimeType=inode/directory;');
  });
});
