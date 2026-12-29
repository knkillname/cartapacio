import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parse } from 'smol-toml';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const DOCS = join(ROOT, 'docs');

/** Recursively collects Markdown pages in the documentation notebook. */
function collectPages(dir: string): string[] {
  const pages: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) pages.push(...collectPages(full));
    else if (entry.name.endsWith('.md')) pages.push(full);
  }
  return pages;
}

/** Splits simple front matter from a docs page. */
function frontMatter(source: string): { meta: Record<string, string>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (!match) return { meta: {}, body: source };
  const meta: Record<string, string> = {};
  for (const line of (match[1] ?? '').split(/\r?\n/)) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (kv?.[1] && kv[2] !== undefined) meta[kv[1]] = kv[2];
  }
  return { meta, body: match[2] ?? '' };
}

/** Reads one documentation page's raw Markdown. */
function readPage(relativePath: string): string {
  return readFileSync(join(DOCS, relativePath), 'utf8');
}

describe('documentation notebook', () => {
  const pages = collectPages(DOCS);

  it('contains managed docs pages with matching H1 headings and ISO timestamps', () => {
    expect(pages.length).toBeGreaterThan(10);
    for (const page of pages) {
      const { meta, body } = frontMatter(readFileSync(page, 'utf8'));
      expect(meta.mime, relative(DOCS, page)).toBe('application/x-cartapacio-note');
      expect(meta.title, relative(DOCS, page)).toBeTruthy();
      expect(meta.created, relative(DOCS, page)).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/
      );
      expect(meta.updated, relative(DOCS, page)).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/
      );
      expect(body.trimStart().startsWith(`# ${meta.title ?? ''}\n`), relative(DOCS, page)).toBe(
        true
      );
    }
  });

  it('has valid relative internal Markdown links and local image assets', () => {
    for (const page of pages) {
      const { body: rawBody } = frontMatter(readFileSync(page, 'utf8'));
      const body = rawBody.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
      const links = [...body.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)].map((m) => m[1] ?? '');
      for (const raw of links) {
        const dest = raw.split(/\s+/)[0]?.replace(/^<|>$/g, '') ?? '';
        if (!dest || dest.endsWith('.md') === false) continue;
        if (/^[a-z]+:/i.test(dest)) continue;
        const target = join(page, '..', decodeURIComponent(dest.split('#')[0] ?? dest));
        expect(
          () => readFileSync(target, 'utf8'),
          `${relative(DOCS, page)} -> ${dest}`
        ).not.toThrow();
      }
      const images = [...body.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1] ?? '');
      for (const raw of images) {
        const dest = raw.split(/\s+/)[0]?.replace(/^<|>$/g, '') ?? '';
        if (!dest || /^[a-z]+:/i.test(dest)) continue;
        const target = resolve(page, '..', decodeURIComponent(dest.split('#')[0] ?? dest));
        expect(existsSync(target), `${relative(DOCS, page)} -> ${dest}`).toBe(true);
      }
    }
  });

  it('validates notebook configuration, required entry pages, and README links', () => {
    const config = parse(readPage('cartapacio.toml')) as {
      initial_page?: string;
      ignored_folders?: string[];
      journal?: { folder?: string };
    };
    expect(config.initial_page).toBe('home.md');
    expect(Array.isArray(config.ignored_folders)).toBe(true);
    expect(config.journal?.folder).toBe('Journal');

    const home = readPage('home.md');
    for (const required of [
      'installation.md',
      'user-guide.md',
      'note-format.md',
      'development.md',
      'collaborating.md'
    ]) {
      expect(home, required).toContain(`(${required})`);
      expect(existsSync(join(DOCS, required)), required).toBe(true);
    }
    for (const required of [
      'development/api-documentation.md',
      'development/internationalization.md',
      'development/locale-verification.md',
      'development/translation-glossary.md',
      'development/verification.md',
      'development/release-checklist.md',
      'development/adding-a-markdown-capability.md',
      'development/adding-a-shell-plugin.md',
      'development/platform-spikes.md'
    ]) {
      expect(existsSync(join(DOCS, required)), required).toBe(true);
    }

    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
    const links = [...readme.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)].map((m) => m[1] ?? '');
    for (const raw of links) {
      const dest = raw.split(/\s+/)[0]?.replace(/^<|>$/g, '') ?? '';
      if (!dest || /^(?:[a-z]+:)|^#/i.test(dest)) continue;
      const target = join(ROOT, dest);
      expect(existsSync(target), `README -> ${dest}`).toBe(true);
    }
  });

  it('keeps live feature examples in the documentation notebook', () => {
    const tables = readPage('user-guide/tables.md');
    expect(tables).toMatch(/^\| :--- \| :---: \| ---: \|$/m);
    expect(tables).toContain('[Home](../home.md)');

    const tasks = readPage('user-guide/tasks.md');
    expect(tasks).toContain('- [x] ');
    expect(tasks).toContain('- [ ] ');

    const math = readPage('user-guide/latex-math.md');
    expect(math).toContain('$E = mc^2$');
    expect(math).toMatch(/^\$\$$/m);

    const mermaid = readPage('user-guide/mermaid-diagrams.md');
    expect(mermaid).toContain('```mermaid');
    expect(mermaid).toMatch(/^\s*flowchart\s/m);

    const resources = readPage('user-guide/resources.md');
    expect(resources).toContain('![Cartapacio page bundle example diagram](resources/example.svg)');
    expect(existsSync(join(DOCS, 'user-guide/resources/example.svg'))).toBe(true);

    const reading = readPage('user-guide/reading-and-editing.md');
    expect(reading).toContain('```typescript');

    const toc = readPage('user-guide/table-of-contents.md');
    expect(toc).toContain('### Heading levels');

    const links = readPage('user-guide/links.md');
    expect(links).toContain('[Managing Pages](managing-pages.md)');

    const github = readPage('user-guide/github-markdown.md');
    expect(github).toContain('> [!NOTE]');
    expect(github).toContain('~~This text is struck through~~');
    expect(github).toContain('<details open>');
    expect(github).toContain(':sparkles:');
    expect(github).toContain('[^first]');
  });

  it('documents the Electron/Vue/TypeScript stack and current tooling without legacy guidance', () => {
    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
    const home = readPage('home.md');
    const development = readPage('development.md');
    for (const text of [readme, home, development]) {
      expect(text).toContain('Electron');
      expect(text).toContain('Vue');
      expect(text).toContain('TypeScript');
    }
    for (const platform of ['Ubuntu 26.04', 'macOS', 'Browser', 'Android', 'degraded']) {
      expect(development, platform).toContain(platform);
    }
    expect(readPage('development/api-documentation.md')).toContain('npm run docs:check');
    expect(readPage('development/api-documentation.md')).toContain('TSDoc');
    expect(readPage('development/internationalization.md')).toContain(
      'scripts/i18n/i18n.ts compile'
    );
    expect(readPage('development/locale-verification.md')).toContain('CARTAPACIO_LOCALEDIR');
    expect(readPage('development/verification.md')).toContain('scripts/verify/verify.sh');
    expect(readPage('development/release-checklist.md')).toContain(
      'scripts/release/check-release-metadata.sh'
    );
    expect(readPage('development/adding-a-markdown-capability.md')).toContain(
      'src/core/features/registry.ts'
    );
    expect(readPage('development/adding-a-shell-plugin.md')).toContain('SHELL_PLUGINS');

    const legacyGuidance =
      /\b(?:cargo (?:run|test|doc)|Cargo\.toml|rustdoc|pure-Rust|GtkSearchBar|GSK_RENDERER|GTK main loop|MathJax|mod\.rs)\b/i;
    const documents = [
      ...pages.map((page) => ({ file: relative(ROOT, page), text: readFileSync(page, 'utf8') })),
      { file: 'README.md', text: readme }
    ];
    for (const { file, text } of documents) {
      expect(legacyGuidance.test(text), file).toBe(false);
    }
  });
});
