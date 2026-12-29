import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
import { afterAll, afterEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const BASH = '/bin/bash';
const temps: string[] = [];
const fixtures: string[] = [];
let fixture: { mirror: string } | null = null;

function tempDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}

function fixtureDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  fixtures.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

afterAll(() => {
  for (const dir of fixtures.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function writeExecutable(path: string, content: string): void {
  writeFileSync(path, content);
  chmodSync(path, 0o755);
}

function buildFixture(): { mirror: string } {
  const base = fixtureDir('apparmor-release');
  const top = join(base, 'cartapacio-linux-x86_64');
  mkdirSync(join(top, 'lib', 'cartapacio', 'resources', 'app', 'out', 'main'), {
    recursive: true
  });
  writeFileSync(
    join(top, 'cartapacio'),
    '#!/usr/bin/env bash\nSELF_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)\nexec "$SELF_DIR/lib/cartapacio/cartapacio" "$@"\n'
  );
  chmodSync(join(top, 'cartapacio'), 0o755);
  writeExecutable(join(top, 'cartapacio-mcp'), '#!/bin/sh\nexit 0\n');
  writeFileSync(
    join(top, 'io.github.cartapacio.Cartapacio.desktop'),
    '[Desktop Entry]\nType=Application\nName=Cartapacio\nExec=cartapacio %f\nIcon=io.github.cartapacio.Cartapacio\nMimeType=inode/directory;\n'
  );
  writeFileSync(join(top, 'io.github.cartapacio.Cartapacio.svg'), '<svg></svg>\n');
  writeExecutable(join(top, 'lib', 'cartapacio', 'cartapacio'), '#!/bin/sh\nexit 0\n');
  writeFileSync(join(top, 'lib', 'cartapacio', 'chrome-sandbox'), 'sandbox');
  writeFileSync(
    join(top, 'lib', 'cartapacio', 'resources', 'app', 'package.json'),
    '{"name":"cartapacio","version":"1.0.0","main":"out/main/index.js"}\n'
  );
  writeFileSync(
    join(top, 'lib', 'cartapacio', 'resources', 'app', 'out', 'main', 'index.js'),
    '// main\n'
  );
  const mirror = join(base, 'mirror');
  mkdirSync(mirror, { recursive: true });
  const archive = join(mirror, 'cartapacio-linux-x86_64.tar.gz');
  const tar = spawnSync(
    'tar',
    [
      '--sort=name',
      '--owner=0',
      '--group=0',
      '--numeric-owner',
      '-C',
      base,
      '-czf',
      archive,
      'cartapacio-linux-x86_64'
    ],
    { encoding: 'utf8' }
  );
  if (tar.status !== 0) throw new Error(`tar failed: ${tar.stderr}`);
  const hash = createHash('sha256').update(readFileSync(archive)).digest('hex');
  writeFileSync(`${archive}.sha256`, `${hash}  cartapacio-linux-x86_64.tar.gz\n`);
  return { mirror };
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

function createAppArmorTools(label: string): {
  root: string;
  restrictFile: string;
  profileDir: string;
  sudoLog: string;
  parserLog: string;
  sudoScript: string;
  parserScript: string;
} {
  const root = tempDir(`apparmor-tools-${label}`);
  const restrictFile = join(root, 'restrict-userns');
  writeFileSync(restrictFile, '1\n');
  const profileDir = join(root, 'apparmor.d');
  mkdirSync(profileDir, { recursive: true });
  const sudoLog = join(root, 'sudo.log');
  const parserLog = join(root, 'parser.log');
  const sudoScript = join(root, 'fake-sudo');
  writeExecutable(
    sudoScript,
    `#!/bin/bash
set -eu
printf '%s\\n' "$*" >> "${sudoLog}"
exec "$@"
`
  );
  const parserScript = join(root, 'fake-apparmor-parser');
  writeExecutable(
    parserScript,
    `#!/bin/bash
set -eu
printf '%s\\n' "$*" >> "${parserLog}"
exit 0
`
  );
  return { root, restrictFile, profileDir, sudoLog, parserLog, sudoScript, parserScript };
}

function baseEnv(home: string, extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: home,
    SHELL: '/bin/bash',
    LANG: 'C.UTF-8',
    TMPDIR: tmpdir(),
    ...extra
  };
}

describe.skipIf(process.platform !== 'linux')(
  'release installer AppArmor sandbox scenarios',
  () => {
    it('installs and reloads a user AppArmor sandbox profile when unprivileged user namespaces are restricted', () => {
      fixture = fixture ?? buildFixture();
      const home = tempDir('home-apparmor');
      mkdirSync(home, { recursive: true });
      const prefix = join(home, 'My Apps');
      const tools = createAppArmorTools('success');
      const env = baseEnv(home, {
        CARTAPACIO_DOWNLOAD_BASE: `file://${fixture.mirror}`,
        CARTAPACIO_APPARMOR_RESTRICT_FILE: tools.restrictFile,
        CARTAPACIO_APPARMOR_PROFILE_DIR: tools.profileDir,
        CARTAPACIO_APPARMOR_PARSER: tools.parserScript,
        CARTAPACIO_SUDO: tools.sudoScript
      });
      const args = ['--version', '1.0.0', '--prefix', prefix, '--no-modify-path'];
      const result = runInstaller(args, env);
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain(
        'Installing the AppArmor profile requires administrator permission.'
      );
      const profilePath = join(tools.profileDir, 'io.github.cartapacio.Cartapacio-user');
      const profile = readFileSync(profilePath, 'utf8');
      expect(profile).toContain(
        `profile io.github.cartapacio.Cartapacio-user "${join(prefix, 'lib', 'cartapacio', 'cartapacio')}" flags=(unconfined) {`
      );
      expect(profile).toContain('userns,');
      expect(profile).toContain('include <abstractions/base>');
      expect(readFileSync(tools.sudoLog, 'utf8')).toContain('install -m 0644');
      expect(readFileSync(tools.parserLog, 'utf8')).toContain(`-r ${profilePath}`);

      const sudoBefore = readFileSync(tools.sudoLog, 'utf8');
      const parserBefore = readFileSync(tools.parserLog, 'utf8');
      const second = runInstaller(args, env);
      expect(second.status, second.stderr).toBe(0);
      expect(readFileSync(tools.sudoLog, 'utf8')).toBe(sudoBefore);
      expect(readFileSync(tools.parserLog, 'utf8')).toBe(parserBefore);
      expect(existsSync(join(prefix, 'lib', 'cartapacio', 'cartapacio'))).toBe(true);
    });

    it('skips AppArmor prompts non-interactively and warns when profile installation fails', () => {
      fixture = fixture ?? buildFixture();
      const nonInteractiveHome = tempDir('home-apparmor-skip');
      mkdirSync(nonInteractiveHome, { recursive: true });
      const nonInteractiveTools = createAppArmorTools('skip');
      const skipped = runInstaller(
        ['--version', '1.0.0', '--prefix', join(nonInteractiveHome, 'prefix'), '--no-modify-path'],
        baseEnv(nonInteractiveHome, {
          CARTAPACIO_DOWNLOAD_BASE: `file://${fixture.mirror}`,
          CARTAPACIO_APPARMOR_RESTRICT_FILE: nonInteractiveTools.restrictFile,
          CARTAPACIO_APPARMOR_PROFILE_DIR: nonInteractiveTools.profileDir,
          CARTAPACIO_APPARMOR_PARSER: nonInteractiveTools.parserScript
        })
      );
      expect(skipped.status, skipped.stderr).toBe(0);
      expect(skipped.stdout).not.toContain(
        'Installing the AppArmor profile requires administrator permission.'
      );
      expect(
        existsSync(join(nonInteractiveTools.profileDir, 'io.github.cartapacio.Cartapacio-user'))
      ).toBe(false);

      const failingHome = tempDir('home-apparmor-fail');
      mkdirSync(failingHome, { recursive: true });
      const failingTools = createAppArmorTools('fail');
      const failingSudo = join(failingTools.root, 'failing-sudo');
      writeExecutable(failingSudo, '#!/bin/bash\nexit 1\n');
      const failed = runInstaller(
        ['--version', '1.0.0', '--prefix', join(failingHome, 'prefix'), '--no-modify-path'],
        baseEnv(failingHome, {
          CARTAPACIO_DOWNLOAD_BASE: `file://${fixture.mirror}`,
          CARTAPACIO_APPARMOR_RESTRICT_FILE: failingTools.restrictFile,
          CARTAPACIO_APPARMOR_PROFILE_DIR: failingTools.profileDir,
          CARTAPACIO_APPARMOR_PARSER: failingTools.parserScript,
          CARTAPACIO_SUDO: failingSudo
        })
      );
      expect(failed.status, failed.stderr).toBe(0);
      expect(failed.stderr).toContain('Warning: Could not install the AppArmor sandbox profile.');
      expect(
        existsSync(join(failingTools.profileDir, 'io.github.cartapacio.Cartapacio-user'))
      ).toBe(false);
      expect(existsSync(join(failingHome, 'prefix', 'bin', 'cartapacio'))).toBe(true);
    });
  }
);
