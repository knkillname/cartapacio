import { existsSync, readFileSync } from 'node:fs';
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
  'runs-on'?: string;
  strategy?: {
    failFast?: boolean;
    matrix?: { include?: { runner?: string; arch?: string }[] };
  };
  steps?: WorkflowStep[];
}

describe('Windows host, installer, staging, and CI verification workflow', () => {
  it('uses shared file URLs, Electron/Windows locale inputs, userData paths, and capability-aware storage', () => {
    const main = readRepo('src/electron/main/index.ts');
    expect(main).toContain('resolveRendererUrl');
    expect(main).toContain('void window.loadURL(appUrl)');
    expect(main).not.toContain('loadFile(');
    expect(main).toContain('app.getLocale()');
    expect(main).toContain('app.getPreferredSystemLanguages()');
    expect(main).toContain(
      "process.platform === 'linux' ? {} : { userData: app.getPath('userData') }"
    );
    expect(main).toContain("app.on('second-instance'");
    expect(main).toContain('parseOpenPathArg(argv');
    expect(main).toContain('app.setAppUserModelId(APP_ID)');

    const lifecycle = readRepo('src/electron/main/lifecycle.ts');
    expect(lifecycle).toContain('pathToFileURL(resolve(options.rendererHtmlPath)).href');
    expect(lifecycle).toContain('class OpenPathQueue');
    const locale = readRepo('src/electron/main/adapters/locale.ts');
    expect(locale).toContain('appLocale?: string');
    expect(locale).toContain('preferredLanguages?: readonly string[]');
    const storage = readRepo('src/electron/main/adapters/node-storage.ts');
    for (const token of [
      'NodeStorageAdapterOptions',
      'caseInsensitive',
      'DIRECTORY_FSYNC_UNSUPPORTED',
      'LINK_UNSUPPORTED',
      'COPYFILE_EXCL',
      'Case collision path rejected',
      "fsyncDir: this.platform !== 'win32'",
      "preserveMode: this.platform !== 'win32'"
    ]) {
      expect(storage, token).toContain(token);
    }
    expect(readRepo('src/electron/main/adapters/folder-trash-area.ts')).toContain(
      "openSync(temporary, 'r+')"
    );
    expect(readRepo('src/electron/main/adapters/zip-storage.ts')).toContain('writeTempArchive');
    expect(readRepo('src/electron/main/adapters/zip-archive-executor.ts')).toContain(
      'await handle.sync()'
    );
    const platformPaths = readRepo('src/electron/main/adapters/platform-paths.ts');
    expect(platformPaths).toContain("input.platform === 'win32'");
    expect(platformPaths).toContain('LOCALAPPDATA');

    const packaging = readRepo('scripts/release/windows/package-windows.ts');
    const finalize = readRepo('scripts/release/windows/finalize-windows.ts');
    const installer = readRepo('install/install-windows.ps1');
    const smoke = readRepo('scripts/release/windows/windows-smoke.ps1');
    expect(packaging).toContain('createDeterministicZip');
    expect(packaging).toContain("const BUNDLE_DIR = 'Cartapacio-win32-x64'");
    expect(packaging).toContain("'cartapacio-mcp.cmd'");
    expect(packaging).toContain('Node.js 22 or newer is required for cartapacio-mcp');
    expect(finalize).toContain('signtool');
    expect(finalize).toContain('/tr');
    expect(finalize).toContain('Missing Windows Authenticode signing credentials');
    expect(finalize).toContain('REDACTED');
    expect(installer).toContain('[string]$Version');
    expect(installer).toContain('[string]$InstallDir');
    expect(installer).toContain('[switch]$DesktopShortcut');
    expect(installer).toContain('[switch]$Dev');
    expect(installer).toContain('[switch]$Uninstall');
    expect(installer).toContain('development builds come from the latest main branch');
    expect(installer).toContain('-Dev cannot be combined with -Version');
    expect(installer).toContain('releases/download/dev');
    expect(installer).toContain("$resolvedVersion = 'dev'");
    expect(installer).toContain('Cartapacio-$resolvedVersion-win32-x64.zip');
    expect(installer).toContain('Get-FileHash -Algorithm SHA256');
    expect(installer).toContain('SmartScreen');
    expect(installer).toContain('Cartapacio Windows builds are unsigned');
    expect(installer).not.toContain('Get-AuthenticodeSignature');
    expect(installer).toContain('Expand-Archive');
    expect(installer).toContain('LOCALAPPDATA');
    expect(installer).toContain('Microsoft\\Windows\\Start Menu\\Programs\\Cartapacio.lnk');
    expect(installer).toContain('HKCU:\\Software\\Classes\\Directory\\shell\\Cartapacio');
    expect(installer).toContain('"%1"');
    expect(installer).toContain('Cartapacio updated successfully.');
    expect(installer).toContain('Cartapacio uninstalled successfully.');
    expect(installer).not.toMatch(/RunAsAdministrator|Verb RunAs|MSIX|NSIS/u);
    expect(smoke).toContain("ValidateSet('ci', 'release')");
    expect(smoke).toContain('install/install-windows.ps1');
    expect(smoke).toContain('Get-AuthenticodeSignature');
    expect(smoke).toContain('artifact unexpectedly has a valid Authenticode signature');
    expect(smoke).not.toContain('New-SelfSignedCertificate');
    expect(smoke).not.toContain('certutil.exe');
    expect(smoke).toContain('Cartapacio uninstalled successfully.');
    expect(existsSync(join(ROOT, 'assets', 'app-icon.ico'))).toBe(true);
    expect(
      readFileSync(join(ROOT, 'assets', 'app-icon.ico'))
        .subarray(0, 4)
        .toString('hex')
    ).toBe('00000100');
  });

  it('runs a Windows x64 verification job with cross-platform tests, E2E, portable ZIP smoke, and dry-run artifacts', () => {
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
    const windows = verify.jobs.windows;
    expect(windows).toBeTruthy();
    expect(windows?.['runs-on']).toBe('windows-2025');
    const allText = normalize(
      (windows?.steps ?? []).map((step) => `${step.run ?? ''} ${step.uses ?? ''}`).join('\n')
    );
    expect(allText).toContain('choco install gettext');
    expect(allText).toContain('openspec.dev/cli/install.ps1');
    expect(allText).toContain('scripts/verify/verify-platform.sh');
    expect(allText).toContain('npm run test:e2e');
    expect(allText).not.toContain('xvfb-run');
    expect(allText).toContain('scripts/release/windows/package-windows.ts');
    expect(allText).toContain('scripts/release/windows/windows-smoke.ps1');
    expect(allText).toContain('-Mode ci');
    expect(allText).not.toContain('gh release');
    const smokeIndex = (windows?.steps ?? []).findIndex((step) =>
      (step.run ?? '').includes('scripts/release/windows/windows-smoke.ps1')
    );
    const uploadIndex = (windows?.steps ?? []).findIndex((step) =>
      step.uses?.startsWith('actions/upload-artifact')
    );
    expect(smokeIndex).toBeGreaterThanOrEqual(0);
    expect(uploadIndex).toBeGreaterThan(smokeIndex);
    const upload = (windows?.steps ?? [])[uploadIndex];
    expect(upload?.with?.name).toBe('windows-dry-run-x64');
    expect(String(upload?.with?.path)).toContain('dist/Cartapacio-*-win32-x64.zip');
    expect(String(upload?.with?.path)).toContain('dist/Cartapacio-*-win32-x64.zip.sha256');
    expect(String(upload?.with?.path)).toContain('dist/windows-validation-x64.log');
    expect(upload?.with?.['if-no-files-found']).toBe('error');

    for (const [file, guard] of [
      ['tests/electron/macos-packaging.test.ts', "describe.skipIf(process.platform === 'win32')"],
      [
        'tests/electron/scenario-install-macos.test.ts',
        "describe.skipIf(process.platform === 'win32')"
      ],
      [
        'tests/electron/macos-release-workflows.test.ts',
        "describe.skipIf(process.platform === 'win32')"
      ],
      ['tests/electron/release-readiness.test.ts', "describe.skipIf(process.platform === 'win32')"],
      ['tests/electron/scenario-caps-resources.test.ts', "it.skipIf(process.platform === 'win32')"],
      ['tests/electron/scenario-caps-trash.test.ts', "it.skipIf(process.platform === 'win32')"],
      ['tests/electron/node-storage.test.ts', "it.skipIf(process.platform === 'win32')"],
      [
        'tests/electron/scenario-install-installer.test.ts',
        "describe.skipIf(process.platform !== 'linux')"
      ],
      ['tests/electron/release-packaging.test.ts', "describe.skipIf(process.platform !== 'linux')"],
      ['tests/electron/rpm-packaging.test.ts', "describe.skipIf(process.platform !== 'linux')"]
    ] as const) {
      expect(readRepo(file), file).toContain(guard);
    }
  });

  it('release workflow builds an unsigned Windows ZIP without signing secrets, smoke-tests, and gates publication', () => {
    const release = parse(readRepo('.github/workflows/release.yml')) as {
      on: { push: { tags: string[] } };
      jobs: Record<string, WorkflowJob>;
    };
    expect(release.on.push.tags).toContain('v*');
    const windows = release.jobs.windows;
    expect(windows).toBeTruthy();
    expect(windows?.needs).toEqual(expect.arrayContaining(['verify', 'metadata']));
    expect(windows?.['runs-on']).toBe('windows-2025');
    const steps = windows?.steps ?? [];
    const macText = normalize(
      steps
        .map(
          (step) =>
            `${step.name ?? ''} ${step.run ?? ''} ${step.env ? JSON.stringify(step.env) : ''}`
        )
        .join('\n')
    );
    expect(macText).not.toContain('WINDOWS_CERTIFICATE');
    expect(macText).not.toContain('Locate Windows SDK signtool');
    expect(macText).not.toContain('--mode signed');
    expect(macText).toContain('scripts/release/check-release-metadata.sh');
    expect(macText).toContain('bash scripts/i18n/i18n.sh check');
    expect(macText).toContain('C:\\Program Files\\gettext-iconv');
    expect(macText).toContain('npm run build');
    expect(macText).toContain('scripts/release/windows/package-windows.ts');
    expect(macText).toContain('--stage-only');
    expect(macText).toContain('scripts/release/windows/finalize-windows.ts');
    expect(macText).toContain('--mode unsigned');
    expect(macText).toContain('Get-FileHash');
    expect(macText).toContain('scripts/release/windows/windows-smoke.ps1');
    expect(macText).toContain('-Mode release');
    expect(macText).toContain('Finalize unsigned Windows ZIP');
    expect(macText).toContain('Validate unsigned Windows ZIP and run installer smoke');
    expect(macText).not.toMatch(/MSIX|NSIS/u);
    const releaseSmokeIndex = steps.findIndex((step) => (step.run ?? '').includes('-Mode release'));
    const releaseUploadIndex = steps.findIndex((step) =>
      step.uses?.startsWith('actions/upload-artifact')
    );
    expect(releaseSmokeIndex).toBeGreaterThanOrEqual(0);
    expect(releaseUploadIndex).toBeGreaterThan(releaseSmokeIndex);
    const upload = steps[releaseUploadIndex];
    expect(upload?.with?.name).toBe('release-windows-x64');
    expect(String(upload?.with?.path)).toContain('dist/Cartapacio-*-win32-x64.zip');
    expect(String(upload?.with?.path)).toContain('dist/Cartapacio-*-win32-x64.zip.sha256');

    const publish = release.jobs.publish;
    expect(publish?.needs).toEqual(
      expect.arrayContaining(['verify', 'metadata', 'build', 'macos', 'windows'])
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
      'win_zip="dist/Cartapacio-${version}-win32-x64.zip"',
      'Cartapacio-${version}-win32-x64.zip.sha256',
      'unzip -tq "$win_zip"',
      'Cartapacio-win32-x64/Cartapacio.exe',
      'Cartapacio-win32-x64/cartapacio-mcp.cmd',
      'Cartapacio-win32-x64/Cartapacio.ico',
      'Cartapacio-win32-x64/resources/locale/cartapacio.es.json'
    ]) {
      expect(validationScript, token).toContain(token);
    }
    const notesStep = publishSteps.find((step) => step.name === 'Prepare release notes');
    expect(notesStep?.run ?? '').toContain('ad-hoc signed and not notarized');
    expect(notesStep?.run ?? '').toContain('unknown publisher');
    const publishScript = publishSteps[publishIndex]?.run ?? '';
    expect(publishScript).toContain('dist/Cartapacio-*.zip');
    expect(publishScript).toContain('dist/Cartapacio-*.zip.sha256');
    expect(publishScript).toContain('gh release');
    expect(publishScript).toContain('--notes-file dist/release-notes.md');
    expect(readRepo('.github/workflows/release.yml')).not.toMatch(/MSIX|NSIS/u);
    expect(existsSync(join(ROOT, 'scripts', 'release', 'windows', 'finalize-windows.ts'))).toBe(
      true
    );
  });
});
