#!/usr/bin/env node
/**
 * Repository source line-limit gate. Fails when any TypeScript, Vue, or CSS
 * source file exceeds the 1,000-line limit outside generated, documentation,
 * dependency, and local scratch directories.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

interface LineLimitViolation {
  file: string;
  lines: number;
}

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SKIP = new Set([
  'node_modules',
  'out',
  'dist',
  'tmp',
  '.git',
  'docs',
  'po',
  'openspec',
  'target',
  'assets',
  'packaging'
]);
const EXTENSIONS = new Set(['.ts', '.vue', '.css']);
const LIMIT = 1000;
const violations: LineLimitViolation[] = [];

/** Recursively walks source files and records anything over the line limit. */
function walk(dir: string): void {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walk(full);
    } else if ([...EXTENSIONS].some((ext) => entry.endsWith(ext))) {
      const lines = readFileSync(full, 'utf8').split('\n').length;
      if (lines > LIMIT) {
        violations.push({ file: relative(ROOT, full).split(sep).join('/'), lines });
      }
    }
  }
}

walk(ROOT);
if (violations.length > 0) {
  for (const { file, lines } of violations)
    console.error(`${file}: ${lines} lines (limit ${LIMIT})`);
  process.exit(1);
}
console.log('Source file line limit OK');
