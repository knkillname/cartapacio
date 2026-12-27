import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const CORE = join(ROOT, 'src', 'core');

/** Recursively collects TypeScript files under a directory. */
function collectTs(dir: string): string[] {
  const files: string[] = [];
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectTs(full));
    else if (entry.name.endsWith('.ts')) files.push(full);
  }
  return files;
}

describe('platform spike decisions', () => {
  it('documents every required platform spike area', () => {
    const page = readFileSync(join(ROOT, 'docs/development/platform-spikes.md'), 'utf8');
    for (const topic of [
      'Storage, atomic writes, and containment',
      'Watcher, reconcile, and persistent index',
      'Job isolation, cancellation, and serialization',
      'Electron lifecycle, security, protocol, and sandbox',
      'Markdown, editor, TOML, YAML, and rendering performance',
      'Browser and Android capability limits'
    ]) {
      expect(page).toContain(topic);
    }
  });

  it('keeps the isomorphic core free of Node, Electron, Vue, and DOM imports', () => {
    const forbidden =
      /from\s+['"](?:node:|electron|vue|pinia|@vue\/)|require\s*\(|\b(?:window|document|process|Buffer)\./;
    for (const file of collectTs(CORE)) {
      const text = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      expect(forbidden.test(text), file).toBe(false);
    }
  });
});
