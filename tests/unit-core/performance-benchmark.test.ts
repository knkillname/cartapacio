import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const GENERATOR = join(ROOT, 'scripts', 'bench', 'generate-don-quijote.mjs');
const temps: string[] = [];

function tempDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}

function walk(dir: string, output: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, output);
    else output.push(full);
  }
  return output;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('Don Quijote performance benchmark corpus', () => {
  it('generates the deterministic literary corpus with links, tasks, tables, formulas, diagrams, and large notes', () => {
    const first = tempDir('don-quijote-a');
    const second = tempDir('don-quijote-b');
    execFileSync(process.execPath, [GENERATOR, first], { cwd: ROOT });
    execFileSync(process.execPath, [GENERATOR, second], { cwd: ROOT });
    const firstFiles = walk(first).sort();
    const secondFiles = walk(second).sort();
    expect(firstFiles.map((file) => relative(first, file))).toEqual(
      secondFiles.map((file) => relative(second, file))
    );
    for (const file of firstFiles) {
      const rel = relative(first, file);
      expect(statSync(file).size, rel).toBe(statSync(join(second, rel)).size);
    }
    expect(firstFiles.filter((file) => file.endsWith('.md'))).toHaveLength(380);
    expect(firstFiles.some((file) => file.endsWith('.svg'))).toBe(true);
    for (const rel of [
      'Don_Quijote.md',
      'Libros/Amadís de Gaula.md',
      'Lugares/La Mancha.md',
      'Personajes/Amigos/Sancho Panza.md',
      'Personajes/Enemigos/El vizcaíno.md',
      'Historias/Manuscrito de la primera salida.md',
      'Bitácora/2026/12/2026-12-01.md',
      'Archivo/Copia 1.md',
      'cartapacio.toml'
    ]) {
      expect(statSync(join(first, rel)).isFile(), rel).toBe(true);
    }
    const main = readFileSync(join(first, 'Don_Quijote.md'), 'utf8');
    expect(main).toContain('| Tramo | Distancia |');
    expect(main).toContain('$$');
    expect(main).toContain('```mermaid');
    expect(main).toContain('- [ ]');
    expect(main).toContain('Personajes/Amigos/Sancho');
    const large = readFileSync(join(first, 'Historias/Manuscrito de la primera salida.md'), 'utf8');
    expect(large.length).toBeGreaterThan(8_000_000);
    expect(large).not.toContain('](');
    expect(readFileSync(join(first, 'cartapacio.toml'), 'utf8')).toContain(
      'ignored_folders = ["Archivo"]'
    );
  });

  it('exposes benchmark scenarios and baseline comparison commands', () => {
    const benchmark = readFileSync(join(ROOT, 'scripts', 'bench', 'bench-don-quijote.ts'), 'utf8');
    for (const metric of [
      'scanNotebookMs',
      'reconcileColdMs',
      'reconcileWarmMs',
      'rewriteLinksMs',
      'searchFinalMs',
      'collectPendingTasksMs',
      'computePageInformationMs',
      'productivityOverviewMs',
      'servicePropertiesFirstMs',
      'servicePropertiesWarmMs',
      'serviceTasksFirstMs',
      'serviceTasksWarmMs',
      'serviceSearchMs',
      'recoveryLargeFirstMs',
      'recoveryRepeatMs',
      'serviceRenameMs',
      'storageBaselineWarmMs',
      'storageHashWarmMs',
      'storageSaveLargeMs',
      'watcherSetupMs',
      'zipRenameLargeMs'
    ]) {
      expect(benchmark, metric).toContain(metric);
    }
    const compare = readFileSync(join(ROOT, 'scripts', 'bench', 'compare-don-quijote.ts'), 'utf8');
    expect(compare).toContain('baselineRef');
    expect(compare).toContain('speedup');
    const packageJson = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };
    expect(packageJson.scripts?.['bench:don-quijote']).toContain('bench-don-quijote.ts');
    expect(packageJson.scripts?.['bench:don-quijote:compare']).toContain('compare-don-quijote.ts');
  });

  it('keeps generated output ignored and avoids personal data or network access', () => {
    expect(readFileSync(join(ROOT, '.gitignore'), 'utf8')).toContain('tmp/');
    for (const file of [
      'generate-don-quijote.mjs',
      'bench-don-quijote.ts',
      'compare-don-quijote.ts'
    ]) {
      const source = readFileSync(join(ROOT, 'scripts', 'bench', file), 'utf8');
      expect(source, file).not.toContain('/home/mario');
      expect(source, file).not.toContain('mnt/cripta');
      expect(source, file).not.toContain('fetch(');
      expect(source, file).not.toMatch(/from\s+['"]https?:/u);
      expect(source, file).not.toContain('node:http');
      expect(source, file).not.toContain('node:https');
    }
  });
});
