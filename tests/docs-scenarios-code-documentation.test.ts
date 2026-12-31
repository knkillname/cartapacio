import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  NOTE_MIME,
  createNote,
  extractTasks,
  parseNote,
  serializeNote
} from '../src/core/document/index.js';
import { classifyLink } from '../src/core/links/index.js';
import { asRelPath } from '../src/core/model/index.js';
import {
  defaultAppState,
  loadAppState,
  recordRecentNotebook,
  serializeAppState,
  type AppState
} from '../src/core/storage/index.js';
import { MemoryStorageAdapter } from './helpers/memory-storage.js';

const ROOT = process.cwd();
const temps: string[] = [];
const TYPEDOC = join(ROOT, 'node_modules', 'typedoc', 'bin', 'typedoc');

function tempDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function readRepo(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

function collectTypeScript(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const relativePath = `${dir}/${entry.name}`;
    if (entry.isDirectory()) files.push(...collectTypeScript(relativePath));
    else if (entry.name.endsWith('.ts')) files.push(relativePath);
  }
  return files;
}

function precedingBlockComment(lines: string[], declarationIndex: number): string | null {
  let index = declarationIndex - 1;
  while (index >= 0 && lines[index]?.trim() === '') index -= 1;
  if (index < 0 || !lines[index]?.trim().endsWith('*/')) return null;
  const end = index;
  while (index >= 0 && !lines[index]?.trim().startsWith('/**')) index -= 1;
  if (index < 0) return null;
  return lines.slice(index, end + 1).join('\n');
}

function runTypeDoc(outDir: string): { status: number; output: string } {
  const result = spawnSync(
    process.execPath,
    [TYPEDOC, '--options', 'config/typedoc.json', '--out', outDir],
    { cwd: ROOT, encoding: 'utf8' }
  );
  return {
    status: result.status ?? 1,
    output: `${result.stdout ?? ''}\n${result.stderr ?? ''}`
  };
}

describe('code documentation scenarios', () => {
  it('starts core, host, and renderer modules with documentation overviews', () => {
    const directories = [
      'src/core',
      'src/electron/main',
      'src/renderer/src/stores',
      'src/renderer/src/composables',
      'src/renderer/src/read',
      'src/renderer/src/theme',
      'src/renderer/src/i18n',
      'src/renderer/src/editor'
    ];
    const files = directories.flatMap((dir) => collectTypeScript(dir));
    expect(files.length).toBeGreaterThan(100);
    for (const file of files) {
      const source = readRepo(file);
      expect(source.trimStart().startsWith('/**'), file).toBe(true);
      const overview = /^\/\*\*([\s\S]*?)\*\//u.exec(source.trimStart())?.[1] ?? '';
      expect(overview.replace(/[^A-Za-z]/gu, '').length, file).toBeGreaterThan(20);
      expect(overview, file).toMatch(/[A-Za-z]+ [A-Za-z]+/u);
      expect(overview, file).not.toMatch(/\bTODO\b/u);
    }
  });

  it('documents exported core API items with human descriptions and failure contracts', () => {
    const documentedModules = [
      'src/core/document/note.ts',
      'src/core/links/rewrite.ts',
      'src/core/model/paths.ts',
      'src/core/config/toml.ts',
      'src/core/i18n/runtime.ts',
      'src/core/search/search.ts'
    ];
    const declaration =
      /^export\s+(?:async\s+)?(?:function|const|class|interface|type|enum)\s+(\w+)/;
    for (const modulePath of documentedModules) {
      const lines = readRepo(modulePath).split('\n');
      const found: string[] = [];
      for (let index = 0; index < lines.length; index += 1) {
        const match = declaration.exec(lines[index] ?? '');
        if (!match?.[1]) continue;
        found.push(match[1]);
        const comment = precedingBlockComment(lines, index);
        expect(comment, `${modulePath}: export ${match[1]}`).not.toBeNull();
        const description = (comment ?? '')
          .replace(/\/\*\*|\*\//gu, '')
          .replace(/^\s*\*\s?/gmu, '')
          .trim();
        expect(description.length, `${modulePath}: export ${match[1]}`).toBeGreaterThan(15);
      }
      expect(found.length, modulePath).toBeGreaterThan(0);
    }

    const classify = readRepo('src/core/links/classify.ts');
    expect(classify).toContain(
      '/** Resolve a destination to a simple target or a structured link error. */'
    );
    expect(classify).toMatch(/ok: false;[\s\S]{0,240}error: 'missing' \| 'escapes'/u);
    const toml = readRepo('src/core/config/toml.ts');
    expect(toml).toContain('Malformed TOML is reported as a');
    expect(toml).toContain('fatal parse error and never modifies the file.');
    expect(readRepo('src/core/model/paths.ts')).toContain(
      'Validate and brand a relative path; throws on invalid input.'
    );
    expect(readRepo('src/core/search/index-cache.ts')).toContain(
      'missing/corrupt/unsupported data returns null'
    );
  });

  it('builds warning-free TypeDoc HTML with module links and item descriptions', () => {
    const out = join(tempDir('typedoc'), 'html');
    const result = runTypeDoc(out);
    expect(result.status, result.output).toBe(0);
    expect(existsSync(join(out, 'index.html'))).toBe(true);
    expect(existsSync(join(out, 'modules.html'))).toBe(true);
    const indexHtml = readFileSync(join(out, 'index.html'), 'utf8');
    expect(indexHtml).toContain('modules.html');
    expect(indexHtml).toContain('isomorphic');
    const modulesHtml = readFileSync(join(out, 'modules.html'), 'utf8');
    expect(modulesHtml).toContain('functions/resolveLink.html');
    expect(modulesHtml).toContain('classes/NotebookError.html');
    const constantPage = readFileSync(join(out, 'variables', 'CORE_VERSION.html'), 'utf8');
    expect(constantPage).toContain(
      'Semantic version of the core module exported for smoke tests and docs.'
    );
    const functionPage = readFileSync(join(out, 'functions', 'resolveLink.html'), 'utf8');
    expect(functionPage).toContain(
      'Resolve a destination to a simple target or a structured link error.'
    );
  });

  it('rejects a broken documentation link when TypeDoc runs with warnings as errors', () => {
    const dir = tempDir('typedoc-link');
    mkdirSync(join(dir, 'src'));
    writeFileSync(
      join(dir, 'src', 'index.ts'),
      '/** Entry module with a broken link. */\n\n/** See {@link MissingSymbol} for details. */\nexport const value = 1;\n'
    );
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          strict: true
        },
        include: ['src']
      })
    );
    writeFileSync(
      join(dir, 'typedoc.json'),
      JSON.stringify({
        name: 'documentation-link-fixture',
        entryPoints: ['src/index.ts'],
        out: 'docs',
        tsconfig: 'tsconfig.json',
        excludePrivate: true,
        excludeExternals: true,
        validation: { notExported: false, invalidLink: true },
        treatWarningsAsErrors: true,
        disableSources: true
      })
    );
    const result = spawnSync(process.execPath, [TYPEDOC, '--options', 'typedoc.json'], {
      cwd: dir,
      encoding: 'utf8'
    });
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    expect(result.status, output).not.toBe(0);
    expect(output).toContain('Failed to resolve link to "MissingSymbol"');
  });

  it('rejects undocumented public items when TypeDoc runs with warnings as errors', () => {
    const dir = tempDir('typedoc-undocumented');
    mkdirSync(join(dir, 'src'));
    writeFileSync(
      join(dir, 'src', 'index.ts'),
      '/** Entry module with an undocumented public API. */\n\n/** Documented value. */\nexport const documented = 1;\n\nexport const undocumented = 2;\n'
    );
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          strict: true
        },
        include: ['src']
      })
    );
    writeFileSync(
      join(dir, 'typedoc.json'),
      JSON.stringify({
        name: 'documentation-missing-fixture',
        entryPoints: ['src/index.ts'],
        out: 'docs',
        tsconfig: 'tsconfig.json',
        excludePrivate: true,
        excludeExternals: true,
        validation: { notExported: false, invalidLink: true, notDocumented: true },
        treatWarningsAsErrors: true,
        disableSources: true
      })
    );
    const result = spawnSync(process.execPath, [TYPEDOC, '--options', 'typedoc.json'], {
      cwd: dir,
      encoding: 'utf8'
    });
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    expect(result.status, output).not.toBe(0);
    expect(output).toContain('undocumented');
    expect(output).toContain('does not have any documentation');
  });

  it('keeps test-only support code outside the documented core entrypoint', () => {
    const typedoc = JSON.parse(readRepo('config/typedoc.json')) as {
      entryPoints: string[];
      validation: { invalidLink: boolean; notDocumented: boolean };
      treatWarningsAsErrors: boolean;
      ignoredHighlightLanguages: string[];
    };
    expect(typedoc.entryPoints).toEqual(['../src/core/index.ts']);
    expect(typedoc.validation.invalidLink).toBe(true);
    expect(typedoc.validation.notDocumented).toBe(true);
    expect(typedoc.treatWarningsAsErrors).toBe(true);
    expect(typedoc.ignoredHighlightLanguages).toContain('mermaid');
    const typedocTsconfig = JSON.parse(readRepo('config/tsconfig.typedoc.json')) as {
      include: string[];
      exclude: string[];
    };
    expect(typedocTsconfig.include).toEqual(['../src/core/**/*.ts']);
    expect(typedocTsconfig.exclude).toContain('../tests');
    const support = readRepo('tests/helpers/memory-storage.ts');
    expect(support).toContain('export class MemoryStorageAdapter');
    expect(support.trimStart().startsWith('/**')).toBe(false);
    const out = join(tempDir('typedoc-support'), 'html');
    const result = runTypeDoc(out);
    expect(result.status, result.output).toBe(0);
    expect(existsSync(join(out, 'modules.html'))).toBe(true);
  });

  it('documents non-trivial algorithms and UI helper intent near the code they explain', () => {
    const normalize = (text: string): string =>
      text.replace(/\s*\*\s*/gu, ' ').replace(/\s+/gu, ' ');
    const rewrite = normalize(readRepo('src/core/links/rewrite.ts'));
    expect(rewrite).toContain('Replacements apply from the end of each body backward');
    expect(rewrite).toContain('Apply source replacements from the end of the body backwards.');
    expect(rewrite).toContain('Locate the destination bytes inside an inline link/image');
    const scan = normalize(readRepo('src/core/notebook/scan.ts'));
    expect(scan).toContain(
      'A sibling folder with descendant pages attaches to its same-named page'
    );
    expect(scan).toContain('becomes a pending page.');
    const note = normalize(readRepo('src/core/document/note.ts'));
    expect(note).toContain('delimited by exact `---` lines');
    expect(note).toContain('Unknown metadata is preserved');
    const paths = normalize(readRepo('src/core/model/paths.ts'));
    expect(paths).toContain('contain no hidden/traversal segments');
    expect(paths).toContain('Platform adapters convert');

    const accessKeys = normalize(readRepo('src/renderer/src/composables/useAccessKeys.ts'));
    expect(accessKeys).toContain('Access-key label helper using core mnemonic allocator.');
    expect(accessKeys).toContain('Allocate unique access keys for a surface');
    const shortcuts = normalize(readRepo('src/renderer/src/composables/useShortcuts.ts'));
    expect(shortcuts).toContain('Central keyboard shortcut mapping for shell surfaces.');
    expect(shortcuts).toContain('Stable action names triggered by keyboard shortcuts.');
    expect(normalize(readRepo('src/renderer/src/components/Icon.vue'))).toContain(
      'Inline accessible-hidden SVG icon set used by shell controls.'
    );
    expect(normalize(readRepo('src/electron/main/security.ts'))).toContain(
      'Credentials in Markdown links are surprising and can hide destinations.'
    );
    expect(normalize(readRepo('src/electron/main/lifecycle.ts'))).toContain(
      'Unpackaged Electron starts as `electron <app-path> [args...]`'
    );
  });

  it('executes representative note, task, link, and state examples as automated tests', async () => {
    const now = '2026-12-27T00:00:00Z';
    const created = createNote('Welcome', '# Welcome\n\nHello world.\n', now);
    const serialized = serializeNote(created);
    expect(serialized).toContain(`mime: ${NOTE_MIME}`);
    const parsed = parseNote(serialized, '', now, now);
    expect(parsed).toMatchObject({ body: '# Welcome\n\nHello world.\n' });
    expect(parsed?.metadata.title).toBeUndefined();

    const tasks = extractTasks('- [ ] First task\n- [x] Done task\n');
    expect(tasks.map((task) => [task.text, task.checked])).toEqual([
      ['First task', false],
      ['Done task', true]
    ]);

    const storage = new MemoryStorageAdapter();
    const other = createNote('Other', '# Other\n', now);
    storage.seedFile(asRelPath('Other.md'), serializeNote(other));
    const link = await classifyLink(storage, asRelPath('Home.md'), 'Other.md');
    expect(link).toEqual({
      presentation: { kind: 'available' },
      action: { kind: 'open-page', relativePath: 'Other.md' }
    });

    const state: AppState = defaultAppState();
    recordRecentNotebook(state, '/notebooks/Work');
    const loaded = loadAppState(serializeAppState(state));
    expect(loaded.lastNotebook).toBe('/notebooks/Work');
    expect(loaded.recentNotebooks[0]?.root).toBe('/notebooks/Work');
  });

  it('fails compilation when a documentation example stops typechecking', () => {
    const dir = tempDir('doc-example');
    const tsc = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
    const valid = join(dir, 'valid.ts');
    writeFileSync(
      valid,
      "const note: { title: string; body: string } = { title: 'Doc', body: 'Body' };\nconst title: string = note.title;\nvoid title;\n"
    );
    const validCompile = spawnSync(
      process.execPath,
      [
        tsc,
        '--noEmit',
        '--strict',
        '--target',
        'ES2022',
        '--module',
        'ESNext',
        '--moduleResolution',
        'Bundler',
        '--skipLibCheck',
        valid
      ],
      { cwd: ROOT, encoding: 'utf8' }
    );
    expect(validCompile.status, validCompile.stdout + validCompile.stderr).toBe(0);

    const broken = join(dir, 'broken.ts');
    writeFileSync(
      broken,
      "const count: number = 'not a number';\nconst title: string = count;\nvoid title;\n"
    );
    const brokenCompile = spawnSync(
      process.execPath,
      [
        tsc,
        '--noEmit',
        '--strict',
        '--target',
        'ES2022',
        '--module',
        'ESNext',
        '--moduleResolution',
        'Bundler',
        '--skipLibCheck',
        broken
      ],
      { cwd: ROOT, encoding: 'utf8' }
    );
    const brokenOutput = `${brokenCompile.stdout}\n${brokenCompile.stderr}`;
    expect(brokenCompile.status, brokenOutput).not.toBe(0);
    expect(brokenOutput).toContain('not assignable to type');
  });
});
