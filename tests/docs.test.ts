import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const DOCS = join(process.cwd(), 'docs');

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

describe('documentation notebook', () => {
  const pages = collectPages(DOCS);

  it('contains managed docs pages with matching H1 headings', () => {
    expect(pages.length).toBeGreaterThan(10);
    for (const page of pages) {
      const { meta, body } = frontMatter(readFileSync(page, 'utf8'));
      expect(meta.mime, relative(DOCS, page)).toBe('application/x-cartapacio-note');
      expect(meta.title, relative(DOCS, page)).toBeTruthy();
      expect(meta.created, relative(DOCS, page)).toBeTruthy();
      expect(meta.updated, relative(DOCS, page)).toBeTruthy();
      expect(body.trimStart().startsWith(`# ${meta.title ?? ''}\n`), relative(DOCS, page)).toBe(
        true
      );
    }
  });

  it('has valid relative internal Markdown links', () => {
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
    }
  });
});
