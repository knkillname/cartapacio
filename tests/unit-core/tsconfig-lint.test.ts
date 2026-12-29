import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { nodeTsArgs } from '../helpers/tsx.js';

const ROOT = process.cwd();
const temps: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'cartapacio-tsconfig-'));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function check(root: string) {
  return spawnSync(
    process.execPath,
    nodeTsArgs('scripts/verify/check-tsconfig.ts', ['--root', root]),
    {
      cwd: ROOT,
      encoding: 'utf8'
    }
  );
}

describe('TypeScript configuration lint', () => {
  it('accepts current configurations and JSONC comments', () => {
    const dir = tempDir();
    writeFileSync(
      join(dir, 'tsconfig.json'),
      `{
        // comments and trailing commas are valid tsconfig syntax
        "compilerOptions": {
          "target": "ES2022",
          "module": "ESNext",
          "moduleResolution": "Bundler",
          "strict": true,
          "noEmit": true,
        }
      }`
    );
    const result = spawnSync(process.execPath, nodeTsArgs('scripts/verify/check-tsconfig.ts'), {
      cwd: ROOT,
      encoding: 'utf8'
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('TypeScript configuration options OK');
    expect(check(dir).status).toBe(0);
  });

  it('reports deprecated compiler options and deprecated option values', () => {
    const dir = tempDir();
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          target: 'ES3',
          moduleResolution: 'node',
          module: 'amd',
          baseUrl: '.',
          esModuleInterop: true,
          allowSyntheticDefaultImports: true,
          importsNotUsedAsValues: 'preserve'
        }
      })
    );
    const result = check(dir);
    expect(result.status).not.toBe(0);
    for (const token of [
      'compilerOptions.baseUrl is deprecated or removed',
      'compilerOptions.esModuleInterop is deprecated or removed',
      'compilerOptions.allowSyntheticDefaultImports is deprecated or removed',
      'compilerOptions.importsNotUsedAsValues is deprecated or removed',
      'compilerOptions.target value "ES3" is deprecated',
      'compilerOptions.moduleResolution value "node" is deprecated',
      'compilerOptions.module value "amd" is deprecated'
    ]) {
      expect(result.stderr, token).toContain(token);
    }
  });

  it('reports malformed tsconfig JSON', () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'tsconfig.json'), '{ "compilerOptions": {');
    const result = check(dir);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('tsconfig.json');
  });
});
