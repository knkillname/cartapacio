#!/usr/bin/env node
/** Fails when any source file exceeds the 1,000-line repository limit. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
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
const EXTENSIONS = new Set(['.ts', '.vue', '.mjs', '.js', '.css']);
const LIMIT = 1000;
const violations = [];

/** Recursively walks source files. */
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full);
    else if ([...EXTENSIONS].some((ext) => entry.endsWith(ext))) {
      const lines = readFileSync(full, 'utf8').split('\n').length;
      if (lines > LIMIT) violations.push({ file: relative(ROOT, full), lines });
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
