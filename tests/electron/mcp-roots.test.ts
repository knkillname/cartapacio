import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthorizedRoots } from '../../src/mcp/roots.js';

const temps: string[] = [];
function tempDir(label = 'roots'): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `cartapacio-${label}-`)));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('MCP authorized roots', () => {
  it('registers multiple canonical roots with opaque ids and resolves relative paths', () => {
    const base = tempDir();
    const first = join(base, 'One');
    const second = join(base, 'Two');
    mkdirSync(first);
    mkdirSync(second);
    writeFileSync(join(first, 'Page.md'), '# Page\n');
    const roots = new AuthorizedRoots(base);
    const one = roots.add('One');
    const two = roots.add(second);
    expect(one.root).toBe(first);
    expect(one.name).toBe('One');
    expect(two.root).toBe(second);
    expect(one.workspaceId).not.toBe(two.workspaceId);
    expect(roots.all().map((root) => root.root)).toEqual([first, second]);
    const resolved = roots.resolveRelative(one.workspaceId, 'Page.md');
    expect(resolved.relativePath).toBe('Page.md');
    expect(resolved.absolute).toBe(join(first, 'Page.md'));
    expect(roots.resolveInWorkspace(one.workspaceId, '').relativePath).toBeNull();
  });

  it('rejects missing, hidden, symlinked, duplicate, and invalid roots', () => {
    const base = tempDir();
    const root = join(base, 'Root');
    const other = join(base, 'Other');
    const hidden = join(base, '.hidden');
    mkdirSync(root);
    mkdirSync(other);
    mkdirSync(hidden);
    writeFileSync(join(base, 'file.txt'), 'x');
    const link = join(base, 'link');
    symlinkSync(root, link, process.platform === 'win32' ? 'junction' : 'dir');
    const roots = new AuthorizedRoots(base);
    expect(() => roots.add('')).toThrow();
    expect(() => roots.add(join(base, 'missing'))).toThrow();
    expect(() => roots.add(hidden)).toThrow();
    expect(() => roots.add(link)).toThrow();
    expect(() => roots.add(join(base, 'file.txt'))).toThrow();
    roots.add(root);
    expect(() => roots.add(root)).toThrow();
    expect(() => roots.require('unknown')).toThrow();
  });

  it('rejects path escape, hidden segments, and symlink components', () => {
    const base = tempDir();
    const root = join(base, 'Root');
    const outside = join(base, 'Outside');
    mkdirSync(join(root, 'Sub'), { recursive: true });
    mkdirSync(outside);
    writeFileSync(join(outside, 'Secret.md'), 'secret');
    symlinkSync(outside, join(root, 'Link'), process.platform === 'win32' ? 'junction' : 'dir');
    writeFileSync(join(root, 'Page.md'), 'page');
    const roots = new AuthorizedRoots(base);
    const entry = roots.add(root);
    expect(() => roots.resolveRelative(entry.workspaceId, '../Outside/Secret.md')).toThrow();
    expect(() => roots.resolveRelative(entry.workspaceId, '/etc/passwd')).toThrow();
    expect(() => roots.resolveRelative(entry.workspaceId, '.hidden')).toThrow();
    expect(() => roots.resolveRelative(entry.workspaceId, 'Link/Secret.md')).toThrow();
    expect(roots.resolveRelative(entry.workspaceId, 'Sub/New.md').relativePath).toBe('Sub/New.md');
  });
});
