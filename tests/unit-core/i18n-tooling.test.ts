import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { nodeTsArgs } from '../helpers/tsx.js';

const ROOT = process.cwd();
const tempDirs: string[] = [];

function tempDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('i18n tooling', () => {
  it('checks shipped catalogs and compiles MO plus JSON into an ignored output directory', () => {
    execFileSync(process.execPath, nodeTsArgs('scripts/i18n/i18n.ts', ['check']), { cwd: ROOT });
    const potfiles = readFileSync(join(ROOT, 'po/POTFILES'), 'utf8');
    expect(potfiles).toContain('src/renderer/src/App.vue');
    expect(potfiles).toContain('src/electron/main/index.ts');
    expect(potfiles).toContain('src/renderer/src/components/ResourcesView.vue');
    const out = tempDir('locale');
    execFileSync(process.execPath, nodeTsArgs('scripts/i18n/i18n.ts', ['compile', out]), {
      cwd: ROOT
    });
    for (const locale of ['es', 'fr', 'de', 'pt_BR', 'it']) {
      expect(existsSync(join(out, locale, 'LC_MESSAGES', 'cartapacio.mo'))).toBe(true);
      const json = JSON.parse(readFileSync(join(out, `cartapacio.${locale}.json`), 'utf8'));
      expect(json.locale).toBe(locale);
      expect(json.entries.length).toBeGreaterThan(100);
      expect(json.headers['Plural-Forms']).toContain('nplurals=');
    }
  });

  it('generates a localized desktop entry while preserving the Exec placeholder', () => {
    const out = join(tempDir('desktop'), 'io.github.cartapacio.Cartapacio.desktop');
    execFileSync(process.execPath, nodeTsArgs('scripts/i18n/i18n.ts', ['desktop', out]), {
      cwd: ROOT
    });
    const text = readFileSync(out, 'utf8');
    expect(text).toContain('Exec=cartapacio %f');
    expect(text).toContain('Name=Cartapacio');
    expect(text).toContain('Comment[');
  });

  it('extracts without modifying the template when no new strings exist', () => {
    const before = readFileSync(join(ROOT, 'po/cartapacio.pot'), 'utf8');
    execFileSync(process.execPath, nodeTsArgs('scripts/i18n/i18n.ts', ['extract']), { cwd: ROOT });
    expect(readFileSync(join(ROOT, 'po/cartapacio.pot'), 'utf8')).toBe(before);
  });
});
