/** Run the Don Quijote benchmark against a git baseline ref and the working tree. */

import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const baselineRef = process.argv[2] ?? 'HEAD';
const fixture = join(ROOT, 'tmp', 'benchmarks', 'Don_Quijote');
const generator = join(ROOT, 'scripts', 'bench', 'generate-don-quijote.mjs');
const benchmark = join(ROOT, 'scripts', 'bench', 'bench-don-quijote.ts');

if (!existsSync(join(fixture, 'Don_Quijote.md'))) {
  execFileSync(process.execPath, [generator, fixture], { cwd: ROOT, stdio: 'inherit' });
}

function runBenchmark(cwd: string): Record<string, number | string | null> {
  const output = execFileSync(
    process.execPath,
    ['--import', 'tsx', join(cwd, 'scripts', 'bench', 'bench-don-quijote.ts'), fixture],
    { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
  );
  return JSON.parse(output.trim()) as Record<string, number | string | null>;
}

const baselineDir = mkdtempSync(join(tmpdir(), 'cartapacio-bench-baseline-'));
try {
  const archive = execFileSync('git', ['archive', baselineRef], {
    cwd: ROOT,
    maxBuffer: 256 * 1024 * 1024
  });
  const extracted = spawnSync('tar', ['-x', '-C', baselineDir], { input: archive });
  if (extracted.status !== 0) {
    throw new Error(extracted.stderr.toString('utf8') || 'Failed to extract baseline archive');
  }
  symlinkSync(join(ROOT, 'node_modules'), join(baselineDir, 'node_modules'));
  mkdirSync(join(baselineDir, 'scripts', 'bench'), { recursive: true });
  cpSync(benchmark, join(baselineDir, 'scripts', 'bench', 'bench-don-quijote.ts'));
  const baseline = runBenchmark(baselineDir);
  const candidate = runBenchmark(ROOT);
  const deltas: Record<string, { baseline: number; candidate: number; speedup: number }> = {};
  for (const [key, baseValue] of Object.entries(baseline)) {
    if (!key.endsWith('Ms') || typeof baseValue !== 'number') continue;
    const next = candidate[key];
    if (typeof next !== 'number' || next <= 0) continue;
    deltas[key.replace(/Ms$/u, '')] = {
      baseline: baseValue,
      candidate: next,
      speedup: Number((baseValue / next).toFixed(2))
    };
  }
  console.log(JSON.stringify({ baselineRef, fixture, baseline, candidate, deltas }, null, 2));
} finally {
  rmSync(baselineDir, { recursive: true, force: true });
}
