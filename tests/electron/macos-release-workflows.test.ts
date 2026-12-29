import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const ROOT = process.cwd();

function readRepo(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

function normalize(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

interface WorkflowStep {
  name?: string;
  run?: string;
  uses?: string;
  with?: Record<string, unknown>;
  env?: Record<string, unknown>;
  if?: string;
}

interface WorkflowJob {
  needs?: string[];
  runs_on?: string;
  strategy?: {
    failFast?: boolean;
    matrix?: { include?: { runner?: string; arch?: string; platform?: string }[] };
  };
  steps?: WorkflowStep[];
}

describe.skipIf(process.platform === 'win32')('macOS host and CI verification workflow', () => {
  it('uses file URLs, Finder open-file queueing, Electron locale inputs, and preserved macOS lifecycle', () => {
    const main = readRepo('src/electron/main/index.ts');
    expect(main).toContain('resolveRendererUrl');
    expect(main).toContain('rendererHtmlPath');
    expect(main).toContain('void window.loadURL(appUrl)');
    expect(main).not.toContain('loadFile(');
    expect(main).not.toContain('`file://${join(');
    expect(main).toContain("app.on('open-file', (event, filePath) => {");
    expect(main).toContain('event.preventDefault();');
    expect(main).toContain('macOpenFileQueue.handle(filePath)');
    expect(main).toContain('macOpenFileQueue.setPathListener');
    expect(main).toContain('macOpenFileQueue.setErrorListener');
    expect(main).toContain('macOpenFileQueue.setReady(true)');
    expect(main).toContain('app.getLocale()');
    expect(main).toContain('app.getPreferredSystemLanguages()');
    expect(main).toContain("if (process.platform !== 'darwin') Menu.setApplicationMenu(null);");
    expect(main).toContain("if (process.platform !== 'darwin') app.quit();");
    expect(main).toContain('app.requestSingleInstanceLock()');
    expect(main).toContain("app.on('activate'");
    expect(main).toContain("app.on('second-instance'");
    expect(main).toContain("app.on('before-quit'");

    const lifecycle = readRepo('src/electron/main/lifecycle.ts');
    expect(lifecycle).toContain("import { pathToFileURL } from 'node:url';");
    expect(lifecycle).toContain('pathToFileURL(resolve(options.rendererHtmlPath)).href');
    expect(lifecycle).toContain('class MacOpenFileQueue');
    const locale = readRepo('src/electron/main/adapters/locale.ts');
    expect(locale).toContain('appLocale?: string');
    expect(locale).toContain('preferredLanguages?: readonly string[]');
    expect(locale).toContain('localeCandidatesFromElectron');
  });

  it('runs macOS arm64 and x64 verification jobs with E2E, ad-hoc packaging, installer smoke, and dry-run artifacts', () => {
    const verify = parse(readRepo('.github/workflows/verify.yml')) as {
      on: Record<string, unknown>;
      permissions?: { contents?: string };
      jobs: Record<string, WorkflowJob>;
    };
    expect(verify.on).toHaveProperty('push');
    expect(verify.on).toHaveProperty('pull_request');
    expect(verify.on).toHaveProperty('workflow_call');
    expect(verify.on).toHaveProperty('workflow_dispatch');
    expect(verify.permissions?.contents).toBe('read');
    const macos = verify.jobs.macos;
    expect(macos).toBeTruthy();
    expect(macos?.strategy?.matrix?.include).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ runner: 'macos-15', arch: 'arm64' }),
        expect.objectContaining({ runner: 'macos-15-intel', arch: 'x64' })
      ])
    );
    const allText = normalize(
      (macos?.steps ?? []).map((step) => `${step.run ?? ''} ${step.uses ?? ''}`).join('\n')
    );
    expect(allText).toContain('brew install gettext');
    expect(allText).toContain('openspec.dev/cli/install.sh');
    expect(allText).toContain('scripts/verify/verify-platform.sh');
    expect(allText).toContain('npm run test:e2e');
    expect(allText).not.toContain('xvfb-run');
    expect(allText).toContain('scripts/release/macos/package-macos.ts');
    expect(allText).toContain('scripts/release/macos/finalize-macos.ts');
    expect(allText).toContain('--mode adhoc');
    expect(allText).toContain('scripts/release/macos/macos-ci-smoke.sh');
    expect(allText).not.toContain('gh release');
    const upload = (macos?.steps ?? []).find((step) =>
      step.uses?.startsWith('actions/upload-artifact')
    );
    expect(upload?.with?.name).toBe('macos-dry-run-${{ matrix.arch }}');
    expect(String(upload?.with?.path)).toContain('dist/Cartapacio-*.zip');
    expect(String(upload?.with?.path)).toContain('dist/Cartapacio-*.zip.sha256');
    expect(String(upload?.with?.path)).toContain('dist/macos-validation-*.log');
    expect(upload?.with?.['if-no-files-found']).toBe('error');

    const smoke = readRepo('scripts/release/macos/macos-ci-smoke.sh');
    for (const token of [
      'shasum -a 256 -c',
      'unzip -tq',
      'install/install-macos.sh',
      'cartapacio-mcp',
      'damaged-marker',
      'Documents/Notebook/Journal.md',
      'preferences.conf',
      'Cartapacio.app/Contents/MacOS/Cartapacio',
      'packaged-app-smoke.ts'
    ]) {
      expect(smoke, token).toContain(token);
    }
    expect(
      spawnSync('/bin/bash', ['-n', join(ROOT, 'scripts/release/macos/macos-ci-smoke.sh')]).status
    ).toBe(0);

    const platformScript = readRepo('scripts/verify/verify-platform.sh');
    expect(statSync(join(ROOT, 'scripts/verify/verify-platform.sh')).mode & 0o111).toBeGreaterThan(
      0
    );
    for (const command of [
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
    ]) {
      expect(platformScript, command).toContain(command);
    }
    const packageJson = JSON.parse(readRepo('package.json')) as {
      scripts: Record<string, string>;
    };
    expect(packageJson.scripts['verify:platform']).toBe('bash scripts/verify/verify-platform.sh');
    for (const [file, guard] of [
      [
        'tests/electron/scenario-install-installer.test.ts',
        "describe.skipIf(process.platform !== 'linux')"
      ],
      [
        'tests/electron/scenario-install-packaging.test.ts',
        "describe.skipIf(process.platform !== 'linux')"
      ],
      ['tests/electron/release-packaging.test.ts', "describe.skipIf(process.platform !== 'linux')"],
      ['tests/electron/rpm-packaging.test.ts', "describe.skipIf(process.platform !== 'linux')"],
      ['tests/electron/mcp-stdio.test.ts', "it.skipIf(process.platform !== 'linux')"],
      [
        'tests/unit-core/scenario-install-development-environment.test.ts',
        "it.skipIf(process.platform !== 'linux')"
      ],
      ['tests/docs-scenarios-app-shell.test.ts', "it.skipIf(process.platform !== 'linux')"]
    ] as const) {
      expect(readRepo(file), file).toContain(guard);
    }
  });

  it('release workflow fails closed on missing secrets, signs Developer ID, notarizes, validates, and publishes mac ZIPs', () => {
    const release = parse(readRepo('.github/workflows/release.yml')) as {
      on: { push: { tags: string[] } };
      jobs: Record<string, WorkflowJob>;
    };
    expect(release.on.push.tags).toContain('v*');
    const macos = release.jobs.macos;
    expect(macos).toBeTruthy();
    expect(macos?.needs).toEqual(expect.arrayContaining(['verify', 'metadata']));
    expect(macos?.strategy?.matrix?.include).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ runner: 'macos-15', arch: 'arm64' }),
        expect.objectContaining({ runner: 'macos-15-intel', arch: 'x64' })
      ])
    );
    const steps = macos?.steps ?? [];
    const secretStep = steps.find(
      (step) => step.name === 'Fail closed when macOS signing and notarization secrets are missing'
    );
    expect(secretStep).toBeTruthy();
    const secretNames = [
      'MACOS_CERTIFICATE_P12',
      'MACOS_CERTIFICATE_PASSWORD',
      'MACOS_SIGNING_IDENTITY',
      'MACOS_NOTARY_APPLE_ID',
      'MACOS_NOTARY_TEAM_ID',
      'MACOS_NOTARY_PASSWORD'
    ];
    for (const name of secretNames) {
      expect(JSON.stringify(secretStep?.env ?? {})).toContain(name);
      expect(secretStep?.run ?? '').toContain(name);
    }
    const cleanEnv: NodeJS.ProcessEnv = { PATH: process.env.PATH, HOME: process.env.HOME };
    const missingSecrets = spawnSync('/bin/bash', ['-c', secretStep?.run ?? ''], {
      encoding: 'utf8',
      env: cleanEnv
    });
    expect(missingSecrets.status).not.toBe(0);
    expect(missingSecrets.stderr).toContain('MACOS_CERTIFICATE_P12');
    expect(missingSecrets.stderr).toContain('MACOS_NOTARY_PASSWORD');
    const providedEnv: NodeJS.ProcessEnv = { ...cleanEnv };
    for (const name of secretNames) providedEnv[name] = `value-${name}`;
    const secretsPresent = spawnSync('/bin/bash', ['-c', secretStep?.run ?? ''], {
      encoding: 'utf8',
      env: providedEnv
    });
    expect(secretsPresent.status, secretsPresent.stderr).toBe(0);

    const macText = normalize(steps.map((step) => step.run ?? '').join('\n'));
    expect(macText).toContain('scripts/release/check-release-metadata.sh');
    expect(macText).toContain('bash scripts/i18n/i18n.sh check');
    expect(macText).toContain('npm run build');
    expect(macText).toContain('security import');
    expect(macText).toContain('security delete-keychain');
    expect(macText).toContain('scripts/release/macos/package-macos.ts');
    expect(macText).toContain('scripts/release/macos/finalize-macos.ts');
    expect(macText).toContain('--mode developer-id');
    expect(macText).toContain('shasum -a 256 -c');
    expect(macText).toContain('unzip -tq');
    expect(macText).not.toContain('hdiutil');
    const upload = steps.find((step) => step.uses?.startsWith('actions/upload-artifact'));
    expect(upload?.with?.name).toBe('release-macos-${{ matrix.arch }}');
    expect(String(upload?.with?.path)).toContain('dist/Cartapacio-*.zip');
    expect(String(upload?.with?.path)).toContain('dist/Cartapacio-*.zip.sha256');

    const publish = release.jobs.publish;
    expect(publish?.needs).toEqual(
      expect.arrayContaining(['verify', 'metadata', 'build', 'macos'])
    );
    const publishSteps = publish?.steps ?? [];
    const validationIndex = publishSteps.findIndex(
      (step) => step.name === 'Validate complete release asset set before publishing'
    );
    const publishIndex = publishSteps.findIndex((step) => step.name === 'Publish GitHub Release');
    expect(validationIndex).toBeGreaterThanOrEqual(0);
    expect(publishIndex).toBeGreaterThan(validationIndex);
    const validationScript = publishSteps[validationIndex]?.run ?? '';
    for (const token of [
      'for mac_arch in arm64 x64; do',
      'mac_zip="dist/Cartapacio-${version}-${mac_arch}.zip"',
      'Cartapacio-${version}-${mac_arch}.zip.sha256',
      'unzip -tq "$mac_zip"',
      'Cartapacio.app/Contents/MacOS/Cartapacio',
      'Cartapacio.app/Contents/MacOS/cartapacio-mcp',
      'Cartapacio.app/Contents/Resources/locale/cartapacio.es.json'
    ]) {
      expect(validationScript, token).toContain(token);
    }
    const publishScript = publishSteps[publishIndex]?.run ?? '';
    expect(publishScript).toContain('dist/Cartapacio-*.zip');
    expect(publishScript).toContain('dist/Cartapacio-*.zip.sha256');
    expect(publishScript).toContain('gh release');
    expect(readRepo('.github/workflows/release.yml')).not.toMatch(/hdiutil|\.dmg|\bDMG\b/u);
    expect(readRepo('scripts/release/macos/finalize-macos.ts')).not.toMatch(
      /hdiutil|\.dmg|\bDMG\b/u
    );
    expect(existsSync(join(ROOT, 'scripts', 'release', 'macos', 'finalize-macos.ts'))).toBe(true);
  });
});
