import { describe, expect, it } from 'vitest';
import {
  asRelPath,
  fileStem,
  isWithinPath,
  pageBaseFromContent,
  pageContentPath,
  parentPath,
  remapPath,
  validateRelPath
} from '../../src/core/model/paths.js';
import { CORE_VERSION } from '../../src/core/index.js';

describe('core path model', () => {
  it('accepts valid notebook-relative paths', () => {
    expect(validateRelPath('Projects/Plan.md')).toBeNull();
    expect(validateRelPath('Projects/Plan')).toBeNull();
  });

  it('rejects empty, absolute, traversal, hidden, NUL, and backslash paths', () => {
    for (const bad of [
      '',
      '/etc/passwd',
      '../x',
      'a/../b',
      'a/./b',
      '.hidden',
      'a/.git/x',
      'a\\b',
      'a\0b'
    ]) {
      expect(validateRelPath(bad), JSON.stringify(bad)).not.toBeNull();
    }
  });

  it('transforms page content and base paths', () => {
    const base = asRelPath('Projects/Plan');
    expect(pageContentPath(base)).toBe('Projects/Plan.md');
    expect(pageBaseFromContent(pageContentPath(base))).toBe('Projects/Plan');
    expect(pageBaseFromContent(asRelPath('nope.txt'))).toBeNull();
  });

  it('handles parent, stem, containment, and remap helpers', () => {
    const path = asRelPath('Projects/Plan.md');
    expect(parentPath(path)).toBe('Projects');
    expect(parentPath(asRelPath('Plan.md'))).toBeNull();
    expect(fileStem(path)).toBe('Plan');
    expect(isWithinPath(asRelPath('Projects/Plan.md'), asRelPath('Projects'))).toBe(true);
    expect(isWithinPath(asRelPath('ProjectsX/Plan.md'), asRelPath('Projects'))).toBe(false);
    expect(remapPath(asRelPath('Projects/Plan.md'), asRelPath('Projects'), asRelPath('Work'))).toBe(
      'Work/Plan.md'
    );
    expect(
      remapPath(asRelPath('Other/Plan.md'), asRelPath('Projects'), asRelPath('Work'))
    ).toBeNull();
    expect(CORE_VERSION).toBe('1.0.0');
  });
});
