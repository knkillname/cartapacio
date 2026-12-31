import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const README = readFileSync(join(ROOT, 'README.md'), 'utf8');
const INSTALL = readFileSync(join(ROOT, 'docs', 'installation.md'), 'utf8');
const CHANGELOG = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');
const CHECKLIST = readFileSync(join(ROOT, 'docs', 'development', 'release-checklist.md'), 'utf8');

function quickStart(): string {
  const match = /^## Quick start\s*([\s\S]*?)^## /m.exec(README);
  expect(match, 'README Quick start section').not.toBeNull();
  return match?.[1] ?? '';
}

function numberedChecklistItems(): string[] {
  const items: string[] = [];
  for (const line of CHECKLIST.split(/\r?\n/)) {
    const match = /^(\d+)\. (.*)$/.exec(line);
    if (match?.[1] && match[2] !== undefined) {
      items[Number(match[1]) - 1] = line;
    }
  }
  return items;
}

describe('release and installation documentation scenarios', () => {
  it('README quick start and installation guide expose one-line install commands and options', () => {
    const start = quickStart();
    for (const text of [start, INSTALL]) {
      expect(text).toContain(
        'wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash'
      );
      expect(text).toContain(
        'curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash'
      );
      for (const flag of ['--version', '--prefix', '--no-modify-path']) {
        expect(text, flag).toContain(flag);
      }
    }
    expect(INSTALL).toContain('bash -s -- --version 1.0.0');
    expect(INSTALL).toContain('bash -s -- --prefix "$HOME/apps/cartapacio" --no-modify-path');
    expect(README).toContain('[Installation](docs/installation.md)');
    expect(existsSync(join(ROOT, 'docs', 'installation.md'))).toBe(true);
  });

  it('installation guide documents cartapacio-mcp Node.js 22 requirement and configuration link', () => {
    expect(INSTALL).toContain('`cartapacio-mcp`');
    expect(INSTALL).toMatch(/Node\.js 22(?: or newer|\+)/);
    expect(INSTALL).toContain('(development/mcp-server.md)');
    expect(existsSync(join(ROOT, 'docs', 'development', 'mcp-server.md'))).toBe(true);
    expect(INSTALL).toContain('does not block desktop installation when Node is absent');
  });

  it('documents the explicit development-channel installer options and stability warning', () => {
    for (const text of [INSTALL, README]) {
      expect(text).toContain('--dev');
      expect(text).toContain('-Dev');
      expect(text).toContain('dev');
      expect(text).toMatch(/unstable|inestable|risk|riesgo/i);
    }
    expect(INSTALL).toMatch(/releases\/download\/dev|prerelease.*dev/i);
  });

  it('README quick start documents rerunning the installer updates while preserving notebooks and preferences', () => {
    const start = quickStart();
    expect(start).toMatch(/Rerunning the install command updates or repairs/i);
    expect(start).toMatch(/preserving notebooks, preferences, and state/i);
    expect(INSTALL).toContain(
      'Running the same install command again updates or reinstalls an existing Cartapacio installation in place'
    );
    expect(INSTALL).toContain(
      'notebooks, preferences, saved state, and shell configuration stay untouched'
    );
    expect(INSTALL).toContain(
      'a failed download or checksum verification leaves the existing installation unchanged'
    );
  });

  it('CHANGELOG follows Keep a Changelog with unreleased, dated releases, categories, and comparison links', () => {
    expect(CHANGELOG).toContain('Keep a Changelog');
    expect(CHANGELOG).toContain('keepachangelog.com');
    expect(CHANGELOG).toContain('Semantic Versioning');
    expect(CHANGELOG).toContain('semver.org');
    expect(CHANGELOG).toMatch(/^## \[Unreleased\]$/m);

    const dated = [
      ...CHANGELOG.matchAll(/^## \[([0-9]+\.[0-9]+\.[0-9]+)\] - (\d{4}-\d{2}-\d{2})$/gm)
    ];
    const datedVersions = dated.map((match) => match[1]);
    expect(datedVersions).toEqual(
      expect.arrayContaining(['0.1.0', '0.1.1', '0.2.0', '0.3.0', '1.0.0'])
    );

    const comparisonVersions = [
      ...CHANGELOG.matchAll(
        /^\[([0-9]+\.[0-9]+\.[0-9]+)\]: (https:\/\/github\.com\/knkillname\/cartapacio\/\S+)$/gm
      )
    ].map((match) => match[1]);
    expect(comparisonVersions).toEqual(expect.arrayContaining(datedVersions));
    expect(CHANGELOG).toMatch(
      /^\[Unreleased\]: https:\/\/github\.com\/knkillname\/cartapacio\/compare\/\S+$/m
    );

    const sections = CHANGELOG.split(/^## \[/m).slice(1);
    for (const section of sections) {
      expect(section).toMatch(/^### (?:Added|Changed|Deprecated|Removed|Fixed|Security)/m);
    }
  });

  it('installation publishing instructions link to CHANGELOG release history', () => {
    const publishStart = INSTALL.indexOf('## Publish releases');
    expect(publishStart).toBeGreaterThanOrEqual(0);
    const publishSection = INSTALL.slice(publishStart);
    expect(publishSection).toContain(
      '[CHANGELOG.md](https://github.com/knkillname/cartapacio/blob/main/CHANGELOG.md)'
    );
    expect(publishSection).toMatch(/release history/i);
    expect(existsSync(join(ROOT, 'CHANGELOG.md'))).toBe(true);
  });

  it('installation guide and README show both release installer and Debian package paths with architectures', () => {
    for (const text of [quickStart(), INSTALL]) {
      expect(text).toContain(
        'wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash'
      );
      expect(text).toContain('sudo apt install ./cartapacio_<version>_amd64.deb');
    }
    expect(README).toContain('`amd64` or `arm64`');
    expect(INSTALL).toMatch(/`amd64` and `arm64`/);
    expect(INSTALL).toContain('cartapacio_<version>_arm64.deb');
    expect(INSTALL).toContain('aarch64');
    expect(INSTALL).toContain(
      'one-line user-local installer below remains available as an alternative'
    );
  });

  it('installation guide documents Debian upgrade and removal preserving notebooks and preferences', () => {
    expect(INSTALL).toContain('sudo apt install ./cartapacio_<newer-version>_<arch>.deb');
    expect(INSTALL).toContain('sudo apt remove cartapacio');
    expect(INSTALL).toMatch(/removal preserves your notebooks, preferences/i);
    expect(INSTALL).toMatch(/outside the package/i);
    expect(INSTALL).toMatch(
      /one-line user-local installer below remains available as an alternative/i
    );
  });

  it('release checklist names ordered automated, manual, locale, metadata, and asset verification steps', () => {
    const items = numberedChecklistItems();
    expect(items.length).toBeGreaterThanOrEqual(8);
    expect(items.every((item) => Boolean(item))).toBe(true);
    expect(items[0]).toContain('openspec validate --all --strict');
    expect(items[1]).toContain('package.json');
    expect(items[1]).toContain('CHANGELOG.md');
    expect(items[1]).toContain('scripts/release/check-release-metadata.sh');
    expect(items[2]).toContain('node --import tsx scripts/i18n/i18n.ts extract');
    expect(items[2]).toContain('bash scripts/i18n/i18n.sh check');
    expect(items[3]).toContain('bash scripts/verify/verify.sh');
    for (const tool of [
      'formatting',
      'ESLint',
      'vue-tsc',
      'source line limits',
      'Vitest',
      'build',
      'warning-free TypeDoc',
      'strict OpenSpec validation',
      'scenario link validation',
      'catalog validation'
    ]) {
      expect(items[3], tool).toContain(tool);
    }
    expect(items[3]).toContain('npm run test:e2e');
    expect(items[3]).toContain('npm run check:scenarios');
    expect(items[4]).toContain('Manual UI Verification');
    expect(items[5]).toContain('Locale Verification');
    expect(items[6]).toContain('scripts/release/linux/package-release.sh');
    expect(items[6]).toContain('scripts/release/linux/build-deb.sh');
    expect(items[6]).toContain('dpkg-deb --info');
    expect(items[6]).toContain('dpkg-deb --contents');
    expect(items[7]).toMatch(/Publish and verify/);
    expect(CHECKLIST).toContain('(verification.md)');
    expect(CHECKLIST).toContain('(manual-ui-verification.md)');
    expect(CHECKLIST).toContain('(locale-verification.md)');
  });

  it('release checklist records manual UI and locale verification evidence and limitations', () => {
    const recordStart = CHECKLIST.indexOf('## 1.0.0 verification record');
    expect(recordStart).toBeGreaterThanOrEqual(0);
    const record = CHECKLIST.slice(recordStart);
    expect(record).toContain('2026-12-27');
    expect(record).toContain('Ubuntu 26.04');
    expect(record).toContain('development container');
    expect(record).toContain('headless');
    expect(record).toContain('Host manual UI verification');
    expect(record).toMatch(/pending host .*GNOME/i);
    expect(record).toContain('before announcement');
    expect(record).toContain('Per-locale verification');
    expect(record).toMatch(/unavailable in this container/i);
    expect(record).toMatch(/host with the required locales/i);
    expect(record).toContain('macOS development-target limitations');
    expect(record).toContain('Automated verification');
  });
});
