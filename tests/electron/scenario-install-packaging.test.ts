import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { nodeTsArgs, TSX_LOADER } from '../helpers/tsx.js';
import { parse } from 'yaml';

const ROOT = process.cwd();
const BASH = '/bin/bash';
const temps: string[] = [];
const fixtureTemps: string[] = [];

interface PackagingFixture {
  base: string;
  dist: string;
  out: string;
  electron: string;
  locales: string[];
}

let fixture: PackagingFixture;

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

function buildPackagingFixture(): PackagingFixture {
  const base = persistentTempDir('packaging-release');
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
  for (const arch of ['x86_64', 'aarch64']) {
    mustRun(BASH, ['scripts/release/linux/package-release.sh', '--arch', arch, '--output', dist], {
      env
    });
  }
  const localeOut = join(base, 'locale');
  mustRun(process.execPath, nodeTsArgs('scripts/i18n/i18n.ts', ['compile', localeOut]));
  const locales = shippedLocales();
  for (const locale of locales) {
    cpSync(
      join(localeOut, locale, 'LC_MESSAGES', 'cartapacio.mo'),
      join(dist, `cartapacio-locale-${locale}.mo`)
    );
  }
  return { base, dist, out, electron, locales };
}

beforeAll(() => {
  if (process.platform !== 'linux') return;
  fixture = buildPackagingFixture();
}, 120000);

function copyI18nSourceTree(destination: string, includePackaging = false): void {
  for (const entry of ['install', 'po', 'packaging']) {
    cpSync(join(ROOT, entry), join(destination, entry), { recursive: true });
  }
  mkdirSync(join(destination, 'scripts', 'i18n'), { recursive: true });
  cpSync(join(ROOT, 'scripts', 'i18n', 'i18n.ts'), join(destination, 'scripts', 'i18n', 'i18n.ts'));
  if (includePackaging) {
    for (const entry of [
      'package.json',
      'LICENSE',
      'assets',
      'scripts/release/linux/package-release.sh',
      'scripts/release/linux/build-deb.sh',
      'scripts/release/linux/build-rpm.sh',
      'scripts/i18n/i18n.sh'
    ]) {
      const target = join(destination, entry);
      mkdirSync(dirname(target), { recursive: true });
      cpSync(join(ROOT, entry), target, { recursive: true });
    }
  }
  const potfiles = readFileSync(join(ROOT, 'po', 'POTFILES'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
  for (const file of potfiles) {
    const target = join(destination, file);
    if (existsSync(target)) continue;
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(ROOT, file), target);
  }
}

describe.skipIf(process.platform !== 'linux')('release packaging and Debian scenarios', () => {
  it('release workflow rejects a tag version mismatch before building or publishing', () => {
    const root = tempDir('metadata-mismatch');
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name: 'cartapacio', version: '1.0.0' })
    );
    writeFileSync(
      join(root, 'CHANGELOG.md'),
      '# Changelog\n\n## [Unreleased]\n\n## [1.0.0] - 2026-12-19\n\n### Added\n\n- Release.\n\n[Unreleased]: https://example.com/compare/v1.0.0...HEAD\n[1.0.0]: https://example.com/compare/v0.3.0...v1.0.0\n'
    );
    const result = run(BASH, [
      'scripts/release/check-release-metadata.sh',
      '--root',
      root,
      'v1.0.1'
    ]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('tag v1.0.1 does not match package.json version 1.0.0');

    const release = parse(readFileSync(join(ROOT, '.github/workflows/release.yml'), 'utf8')) as {
      jobs: Record<
        string,
        {
          needs?: string[];
          steps: { name?: string; run?: string; uses?: string }[];
        }
      >;
    };
    const metadataText = (release.jobs.metadata?.steps ?? [])
      .map((step) => step.run ?? '')
      .join('\n');
    expect(metadataText).toContain('scripts/release/check-release-metadata.sh');
    expect(metadataText).toContain('${GITHUB_REF_NAME}');
    expect(release.jobs.build?.needs).toEqual(expect.arrayContaining(['verify', 'metadata']));
    expect(release.jobs.publish?.needs).toEqual(
      expect.arrayContaining(['verify', 'metadata', 'build'])
    );
  });

  it('invalid shipped catalogs and stale templates fail validation before release publication', () => {
    const repo = tempDir('i18n-invalid');
    copyI18nSourceTree(repo);
    const script = join(repo, 'scripts', 'i18n', 'i18n.ts');
    const esCatalog = join(repo, 'po', 'es', 'LC_MESSAGES', 'cartapacio.po');
    const installScript = join(repo, 'install', 'install-linux.sh');
    const originalEs = readFileSync(esCatalog, 'utf8');
    const originalInstall = readFileSync(installScript, 'utf8');
    const check = () => run(process.execPath, nodeTsArgs(script, ['check']), { cwd: repo });

    expect(check().status).toBe(0);

    writeFileSync(esCatalog, `${originalEs}\nthis is not valid po syntax\n`);
    const syntax = check();
    expect(syntax.status).not.toBe(0);
    expect(`${syntax.stdout}\n${syntax.stderr}`).toContain('Unrecognized PO line');
    writeFileSync(esCatalog, originalEs);

    writeFileSync(esCatalog, originalEs.replace('"Language: es\\n"', '"Language: fr\\n"'));
    const header = check();
    expect(header.status).not.toBe(0);
    expect(`${header.stdout}\n${header.stderr}`).toContain('Language header mismatch');
    writeFileSync(esCatalog, originalEs);

    writeFileSync(
      esCatalog,
      `${originalEs.trimEnd()}\n\nmsgid "Untranslated installer drift string"\nmsgstr ""\n`
    );
    const untranslated = check();
    expect(untranslated.status).not.toBe(0);
    expect(`${untranslated.stdout}\n${untranslated.stderr}`).toContain('untranslated message');
    writeFileSync(esCatalog, originalEs);

    writeFileSync(
      installScript,
      `${originalInstall}\ntranslate 'Brand new installer drift string'\n`
    );
    const stale = check();
    expect(stale.status).not.toBe(0);
    expect(`${stale.stdout}\n${stale.stderr}`).toContain('Stale template: missing msgid');
    writeFileSync(installScript, originalInstall);

    const verify = parse(readFileSync(join(ROOT, '.github/workflows/verify.yml'), 'utf8')) as {
      jobs: { verify: { steps: { run?: string }[] } };
    };
    expect(verify.jobs.verify.steps.map((step) => step.run ?? '').join('\n')).toContain(
      'scripts/verify/verify.sh'
    );
    expect(readFileSync(join(ROOT, 'scripts', 'verify', 'verify.sh'), 'utf8')).toContain(
      'scripts/i18n/i18n.sh check'
    );

    const release = parse(readFileSync(join(ROOT, '.github/workflows/release.yml'), 'utf8')) as {
      jobs: {
        build: { steps: { name?: string; run?: string; uses?: string }[] };
      };
    };
    const steps = release.jobs.build.steps;
    const validation = steps.findIndex((step) =>
      (step.run ?? '').includes('scripts/i18n/i18n.sh check')
    );
    const packaging = steps.findIndex((step) =>
      (step.run ?? '').includes('scripts/release/linux/package-release.sh')
    );
    const upload = steps.findIndex((step) => step.uses?.startsWith('actions/upload-artifact'));
    expect(validation).toBeGreaterThanOrEqual(0);
    expect(packaging).toBeGreaterThan(validation);
    expect(upload).toBeGreaterThan(packaging);
  });

  it('work-in-progress catalogs are excluded from archives, desktop metadata, and published locale assets', () => {
    const repo = tempDir('i18n-wip');
    copyI18nSourceTree(repo, true);
    const wipDir = join(repo, 'po', 'xx', 'LC_MESSAGES');
    mkdirSync(wipDir, { recursive: true });
    writeFileSync(
      join(wipDir, 'cartapacio.po'),
      'msgid ""\nmsgstr ""\n"Language: xx\\n"\n"Content-Type: text/plain; charset=UTF-8\\n"\n"Plural-Forms: nplurals=2; plural=(n != 1);\\n"\n\nmsgid "Open Notebook"\nmsgstr "Abrir caderno"\n'
    );
    expect(readFileSync(join(ROOT, 'po', 'LINGUAS'), 'utf8')).not.toMatch(/^xx$/m);

    const check = run(process.execPath, nodeTsArgs('scripts/i18n/i18n.ts', ['check']), {
      cwd: repo
    });
    expect(check.status, check.stderr).toBe(0);
    expect(check.stdout).toContain('Translation catalogs OK');

    const compile = run(
      process.execPath,
      nodeTsArgs('scripts/i18n/i18n.ts', ['compile', 'target/locale']),
      {
        cwd: repo
      }
    );
    expect(compile.status, compile.stderr).toBe(0);
    const compiledEntries = readdirSync(join(repo, 'target', 'locale'));
    expect(compiledEntries).not.toContain('xx');
    expect(compiledEntries).not.toContain('cartapacio.xx.json');
    for (const locale of fixture.locales) {
      expect(compiledEntries).toContain(locale);
      expect(compiledEntries).toContain(`cartapacio.${locale}.json`);
    }

    const desktopPath = join(tempDir('wip-desktop'), 'io.github.cartapacio.Cartapacio.desktop');
    const desktopRun = run(
      process.execPath,
      nodeTsArgs('scripts/i18n/i18n.ts', ['desktop', desktopPath]),
      {
        cwd: repo
      }
    );
    expect(desktopRun.status, desktopRun.stderr).toBe(0);
    const desktop = readFileSync(desktopPath, 'utf8');
    expect(desktop).not.toContain('[xx]');
    for (const locale of fixture.locales) {
      expect(desktop, locale).toContain(`Name[${locale}]=`);
      expect(desktop, locale).toContain(`Comment[${locale}]=`);
    }

    const outDir = join(repo, 'release-out');
    const packageRun = run(
      BASH,
      ['scripts/release/linux/package-release.sh', '--arch', 'x86_64', '--output', outDir],
      {
        cwd: repo,
        env: {
          ...process.env,
          CARTAPACIO_SKIP_BUILD: '1',
          CARTAPACIO_OUT_DIR: fixture.out,
          CARTAPACIO_ELECTRON_DIST: fixture.electron,
          CARTAPACIO_TSX_LOADER: TSX_LOADER
        }
      }
    );
    expect(packageRun.status, packageRun.stderr).toBe(0);
    const archive = join(outDir, 'cartapacio-linux-x86_64.tar.gz');
    const listing = mustRun('tar', ['-tzf', archive]);
    expect(listing).not.toContain('/xx/');
    expect(listing).not.toContain('.xx.json');
    for (const locale of fixture.locales) {
      expect(listing).toContain(
        `cartapacio-linux-x86_64/share/locale/${locale}/LC_MESSAGES/cartapacio.mo`
      );
      expect(listing).toContain(
        `cartapacio-linux-x86_64/lib/cartapacio/resources/locale/cartapacio.${locale}.json`
      );
    }

    const release = parse(readFileSync(join(ROOT, '.github/workflows/release.yml'), 'utf8')) as {
      jobs: { build: { steps: { name?: string; run?: string }[] } };
    };
    const localeStep = release.jobs.build.steps.find(
      (step) => step.name === 'Compile published locale assets'
    );
    expect(localeStep?.run).toBeTruthy();
    mkdirSync(join(repo, 'dist'), { recursive: true });
    const localeAssets = run(BASH, ['-c', localeStep?.run ?? ''], {
      cwd: repo,
      env: { ...process.env, CARTAPACIO_TSX_LOADER: TSX_LOADER }
    });
    expect(localeAssets.status, localeAssets.stderr).toBe(0);
    const published = readdirSync(join(repo, 'dist'));
    expect(published).not.toContain('cartapacio-locale-xx.mo');
    for (const locale of fixture.locales) {
      expect(published).toContain(`cartapacio-locale-${locale}.mo`);
    }
  });

  it('publish validation rejects missing or invalid Debian packages before publishing', () => {
    const repo = tempDir('publish-validation');
    mkdirSync(join(repo, 'scripts', 'release'), { recursive: true });
    mkdirSync(join(repo, 'po'), { recursive: true });
    cpSync(
      join(ROOT, 'scripts', 'release', 'check-release-metadata.sh'),
      join(repo, 'scripts', 'release', 'check-release-metadata.sh')
    );
    cpSync(join(ROOT, 'package.json'), join(repo, 'package.json'));
    cpSync(join(ROOT, 'CHANGELOG.md'), join(repo, 'CHANGELOG.md'));
    cpSync(join(ROOT, 'po', 'LINGUAS'), join(repo, 'po', 'LINGUAS'));
    cpSync(fixture.dist, join(repo, 'dist'), { recursive: true });

    for (const arch of ['arm64', 'x64']) {
      const source = join(repo, `macos-source-${arch}`);
      const contents = join(source, 'Cartapacio.app', 'Contents');
      mkdirSync(join(contents, 'MacOS'), { recursive: true });
      mkdirSync(join(contents, 'Resources', 'app', 'out', 'main'), { recursive: true });
      mkdirSync(join(contents, 'Resources', 'locale'), { recursive: true });
      writeFileSync(join(contents, 'Info.plist'), '<plist/>\n');
      writeFileSync(join(contents, 'MacOS', 'Cartapacio'), '#!/bin/sh\nexit 0\n');
      writeFileSync(join(contents, 'MacOS', 'cartapacio-mcp'), '#!/bin/sh\nexit 0\n');
      writeFileSync(join(contents, 'Resources', 'app', 'out', 'main', 'mcp.js'), '// mcp\n');
      writeFileSync(join(contents, 'Resources', 'locale', 'cartapacio.es.json'), '{}\n');
      const archiveName = `Cartapacio-1.0.0-${arch}.zip`;
      const archive = join(repo, 'dist', archiveName);
      mustRun('zip', ['-qr', archive, 'Cartapacio.app'], { cwd: source });
      const hash = createHash('sha256').update(readFileSync(archive)).digest('hex');
      writeFileSync(join(repo, 'dist', `${archiveName}.sha256`), `${hash}  ${archiveName}\n`);
    }

    const winSource = join(repo, 'windows-source');
    const winBundle = join(winSource, 'Cartapacio-win32-x64');
    mkdirSync(join(winBundle, 'resources', 'app', 'out', 'main'), { recursive: true });
    mkdirSync(join(winBundle, 'resources', 'locale'), { recursive: true });
    writeFileSync(join(winBundle, 'Cartapacio.exe'), 'MZ fixture\n');
    writeFileSync(join(winBundle, 'Cartapacio.ico'), 'ico fixture\n');
    writeFileSync(join(winBundle, 'LICENSE'), 'MIT\n');
    writeFileSync(join(winBundle, 'cartapacio-mcp.cmd'), '@echo off\n');
    writeFileSync(join(winBundle, 'resources', 'app', 'out', 'main', 'mcp.js'), '// mcp\n');
    writeFileSync(join(winBundle, 'resources', 'locale', 'cartapacio.es.json'), '{}\n');
    const winArchiveName = 'Cartapacio-1.0.0-win32-x64.zip';
    const winArchive = join(repo, 'dist', winArchiveName);
    mustRun('zip', ['-qr', winArchive, 'Cartapacio-win32-x64'], { cwd: winSource });
    const winHash = createHash('sha256').update(readFileSync(winArchive)).digest('hex');
    writeFileSync(
      join(repo, 'dist', `${winArchiveName}.sha256`),
      `${winHash}  ${winArchiveName}\n`
    );

    const release = parse(readFileSync(join(ROOT, '.github/workflows/release.yml'), 'utf8')) as {
      jobs: {
        publish: {
          needs?: string[];
          steps: { name?: string; run?: string }[];
        };
      };
    };
    const steps = release.jobs.publish.steps;
    const validationIndex = steps.findIndex(
      (step) => step.name === 'Validate complete release asset set before publishing'
    );
    const publishIndex = steps.findIndex((step) => step.name === 'Publish GitHub Release');
    expect(validationIndex).toBeGreaterThanOrEqual(0);
    expect(publishIndex).toBeGreaterThan(validationIndex);
    expect(release.jobs.publish.needs).toEqual(
      expect.arrayContaining(['verify', 'metadata', 'build'])
    );
    const validationScript = steps[validationIndex]?.run ?? '';
    const env = { ...process.env, GITHUB_REF_NAME: 'v1.0.0' };
    // Keep the workflow's checks but avoid SIGPIPE failures from `tar | grep -q` on the
    // small fixture archive; the Debian checks below still fail on their own status.
    const isolatedScript = validationScript.replace('set -euo pipefail', 'set -eu');
    const validate = () => run(BASH, ['-c', isolatedScript], { cwd: repo, env });

    const healthy = validate();
    expect(healthy.status, healthy.stderr).toBe(0);

    const debAmd64 = join(repo, 'dist', 'cartapacio_1.0.0_amd64.deb');
    const originalAmd64 = readFileSync(debAmd64);
    rmSync(debAmd64);
    const missing = validate();
    expect(missing.status).not.toBe(0);
    writeFileSync(debAmd64, originalAmd64);

    const debArm64 = join(repo, 'dist', 'cartapacio_1.0.0_arm64.deb');
    const shaArm64 = `${debArm64}.sha256`;
    const originalArm64 = readFileSync(debArm64);
    const originalShaArm64 = readFileSync(shaArm64, 'utf8');
    writeFileSync(debArm64, 'not a debian package\n');
    const garbageHash = createHash('sha256').update(readFileSync(debArm64)).digest('hex');
    writeFileSync(shaArm64, `${garbageHash}  cartapacio_1.0.0_arm64.deb\n`);
    const invalid = validate();
    expect(invalid.status).not.toBe(0);
    writeFileSync(debArm64, originalArm64);
    writeFileSync(shaArm64, originalShaArm64);

    const rpmAmd64 = join(repo, 'dist', 'cartapacio-1.0.0-1.x86_64.rpm');
    const originalRpmAmd64 = readFileSync(rpmAmd64);
    rmSync(rpmAmd64);
    const missingRpm = validate();
    expect(missingRpm.status).not.toBe(0);
    writeFileSync(rpmAmd64, originalRpmAmd64);

    const rpmArm64 = join(repo, 'dist', 'cartapacio-1.0.0-1.aarch64.rpm');
    const shaRpmArm64 = `${rpmArm64}.sha256`;
    const originalRpmArm64 = readFileSync(rpmArm64);
    const originalShaRpmArm64 = readFileSync(shaRpmArm64, 'utf8');
    writeFileSync(rpmArm64, 'not an rpm package\n');
    const garbageRpmHash = createHash('sha256').update(readFileSync(rpmArm64)).digest('hex');
    writeFileSync(shaRpmArm64, `${garbageRpmHash}  cartapacio-1.0.0-1.aarch64.rpm\n`);
    const invalidRpm = validate();
    expect(invalidRpm.status).not.toBe(0);
    writeFileSync(rpmArm64, originalRpmArm64);
    writeFileSync(shaRpmArm64, originalShaRpmArm64);

    const macArm64 = join(repo, 'dist', 'Cartapacio-1.0.0-arm64.zip');
    const macArm64Sha = `${macArm64}.sha256`;
    const originalMacArm64 = readFileSync(macArm64);
    const originalMacArm64Sha = readFileSync(macArm64Sha, 'utf8');
    rmSync(macArm64);
    const missingMacZip = validate();
    expect(missingMacZip.status).not.toBe(0);
    writeFileSync(macArm64, originalMacArm64);

    const macX64 = join(repo, 'dist', 'Cartapacio-1.0.0-x64.zip');
    const macX64Sha = `${macX64}.sha256`;
    const originalMacX64 = readFileSync(macX64);
    const originalMacX64Sha = readFileSync(macX64Sha, 'utf8');
    writeFileSync(macX64, 'not a zip archive\n');
    const garbageMacHash = createHash('sha256').update(readFileSync(macX64)).digest('hex');
    writeFileSync(macX64Sha, `${garbageMacHash}  Cartapacio-1.0.0-x64.zip\n`);
    const invalidMacZip = validate();
    expect(invalidMacZip.status).not.toBe(0);
    writeFileSync(macX64, originalMacX64);
    writeFileSync(macX64Sha, originalMacX64Sha);

    const winZip = join(repo, 'dist', 'Cartapacio-1.0.0-win32-x64.zip');
    const winZipSha = `${winZip}.sha256`;
    const originalWinZip = readFileSync(winZip);
    const originalWinZipSha = readFileSync(winZipSha, 'utf8');
    rmSync(winZip);
    const missingWindowsZip = validate();
    expect(missingWindowsZip.status).not.toBe(0);
    writeFileSync(winZip, originalWinZip);

    writeFileSync(winZip, 'not a zip archive\n');
    const garbageWinHash = createHash('sha256').update(readFileSync(winZip)).digest('hex');
    writeFileSync(winZipSha, `${garbageWinHash}  Cartapacio-1.0.0-win32-x64.zip\n`);
    const invalidWindowsZip = validate();
    expect(invalidWindowsZip.status).not.toBe(0);
    writeFileSync(winZip, originalWinZip);
    writeFileSync(winZipSha, originalWinZipSha);

    writeFileSync(macArm64Sha, originalMacArm64Sha);
    const healthyAgain = validate();
    expect(healthyAgain.status, healthyAgain.stderr).toBe(0);
  });

  it('packaged binary and desktop launcher are usable from extracted system paths', () => {
    const deb = join(fixture.dist, 'cartapacio_1.0.0_amd64.deb');
    const root = tempDir('deb-usable');
    mustRun('dpkg-deb', ['--extract', deb, root]);
    const bin = join(root, 'usr', 'bin', 'cartapacio');
    const mcp = join(root, 'usr', 'bin', 'cartapacio-mcp');
    const bundle = join(root, 'usr', 'lib', 'cartapacio', 'cartapacio');
    for (const executable of [bin, mcp, bundle]) {
      expect(existsSync(executable), executable).toBe(true);
      expect(statSync(executable).mode & 0o111).toBeGreaterThan(0);
    }
    const desktopPath = join(
      root,
      'usr',
      'share',
      'applications',
      'io.github.cartapacio.Cartapacio.desktop'
    );
    const desktop = readFileSync(desktopPath, 'utf8');
    expect(desktop).toContain('Exec=cartapacio %f');
    expect(desktop).toContain('MimeType=inode/directory;');

    const notebook = tempDir('packaged-notebook');
    mkdirSync(notebook, { recursive: true });
    const binDir = join(root, 'usr', 'bin');
    const env = { ...process.env, PATH: `${binDir}:${process.env.PATH}` };
    const launched = run('cartapacio', [notebook], { env });
    expect(launched.status, launched.stderr).toBe(0);
    const mcpRun = run('cartapacio-mcp', ['--version'], { env });
    expect(mcpRun.status, mcpRun.stderr).toBe(0);
    expect(mcpRun.stdout).toContain('cartapacio-mcp');

    const execLine = desktop.split(/\r?\n/).find((line) => line.startsWith('Exec='));
    expect(execLine).toBe('Exec=cartapacio %f');
    const desktopCommand = (execLine ?? '')
      .replace(/^Exec=/, '')
      .replace('%f', JSON.stringify(notebook));
    const desktopLaunch = run(BASH, ['-c', desktopCommand], { env });
    expect(desktopLaunch.status, desktopLaunch.stderr).toBe(0);
  });

  it('Debian package contains compiled catalogs and localized desktop metadata for all shipped locales', () => {
    const deb = join(fixture.dist, 'cartapacio_1.0.0_amd64.deb');
    const contents = mustRun('dpkg-deb', ['--contents', deb]);
    const root = tempDir('deb-locales');
    mustRun('dpkg-deb', ['--extract', deb, root]);
    for (const locale of fixture.locales) {
      expect(contents).toContain(`./usr/share/locale/${locale}/LC_MESSAGES/cartapacio.mo`);
      const catalog = join(root, 'usr', 'share', 'locale', locale, 'LC_MESSAGES', 'cartapacio.mo');
      expect(existsSync(catalog), locale).toBe(true);
      expect(statSync(catalog).size, locale).toBeGreaterThan(0);
    }
    const desktop = readFileSync(
      join(root, 'usr', 'share', 'applications', 'io.github.cartapacio.Cartapacio.desktop'),
      'utf8'
    );
    for (const locale of fixture.locales) {
      expect(desktop, locale).toContain(`Name[${locale}]=`);
      expect(desktop, locale).toContain(`Comment[${locale}]=`);
      expect(desktop, locale).toContain(`Keywords[${locale}]=`);
    }
    expect(desktop).not.toContain('[xx]');
  });

  it('Debian package installs MIT license and copyright information read-only', () => {
    const deb = join(fixture.dist, 'cartapacio_1.0.0_amd64.deb');
    const root = tempDir('deb-license');
    mustRun('dpkg-deb', ['--extract', deb, root]);
    const docDir = join(root, 'usr', 'share', 'doc', 'cartapacio');
    const license = join(docDir, 'LICENSE');
    const changelog = join(docDir, 'changelog.gz');
    expect(existsSync(license)).toBe(true);
    expect(existsSync(changelog)).toBe(true);
    expect(readFileSync(license, 'utf8')).toBe(readFileSync(join(ROOT, 'LICENSE'), 'utf8'));
    expect(readFileSync(license, 'utf8')).toContain('MIT License');
    expect(readFileSync(license, 'utf8')).toContain('Copyright (c) 2026 Cartapacio Contributors');
    const changelogText = gunzipSync(readFileSync(changelog)).toString('utf8');
    expect(changelogText).toContain('cartapacio (1.0.0)');
    expect(changelogText).toContain('Cartapacio Contributors');
    expect(statSync(license).mode & 0o777).toBe(0o644);
    for (const file of [license, changelog]) {
      const mode = statSync(file).mode & 0o777;
      expect(mode & 0o007, file).toBe(0o004);
      expect(mode & 0o111, file).toBe(0);
    }
  });
});
