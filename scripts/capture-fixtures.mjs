#!/usr/bin/env node
/**
 * Captures committed golden fixtures from the Rust reference tree.
 * The generated files are committed so CI does not require ../cartapacio.bak.
 */
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  copyFileSync,
  existsSync
} from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BACKUP = join(ROOT, '..', 'cartapacio.bak');
const FIXTURES = join(ROOT, 'tests', 'fixtures');
if (!existsSync(join(BACKUP, 'Cargo.toml'))) {
  console.error('Reference backup not found at ../cartapacio.bak');
  process.exit(1);
}
for (const dir of ['notes', 'config', 'storage'])
  mkdirSync(join(FIXTURES, dir), { recursive: true });

// Notes: copy representative docs pages plus a synthetic rich YAML fixture.
copyFileSync(join(BACKUP, 'docs', 'home.md'), join(FIXTURES, 'notes', 'home.md'));
copyFileSync(join(BACKUP, 'docs', 'note-format.md'), join(FIXTURES, 'notes', 'note-format.md'));
writeFileSync(
  join(FIXTURES, 'notes', 'rich-yaml.md'),
  [
    '---',
    'mime: application/x-cartapacio-note',
    'title: Rich Metadata',
    'created: 2026-12-14T10:00:00+00:00',
    'updated: 2026-12-16T05:13:09+00:00',
    'tags:',
    '  - ideas',
    '  - work',
    'author:',
    '  name: Ada',
    'custom-list: [1, 2, 3]',
    '---',
    '',
    '# Rich Metadata',
    '',
    'Body with [[not a wikilink]] and SomePageName and $x^2$.',
    ''
  ].join('\n')
);
writeFileSync(
  join(FIXTURES, 'notes', 'malformed.md'),
  ['---', 'mime: application/x-cartapacio-note', 'title: [unterminated', '---', 'body'].join('\n')
);
writeFileSync(join(FIXTURES, 'notes', 'plain.md'), '# Plain Markdown\n\nNo Cartapacio marker.\n');

// Config fixture: sample with comments and unknown key for format-preserving tests.
writeFileSync(
  join(FIXTURES, 'config', 'commented.toml'),
  [
    '# keep this comment',
    'initial_page = "home.md"   # trailing comment',
    '',
    'ignored_folders = ["Archive"]',
    '',
    '[journal]',
    'folder = "Journal"',
    '',
    '[capabilities]',
    'mermaid = false',
    '',
    '[unknown]',
    'future = true',
    ''
  ].join('\n')
);
copyFileSync(join(BACKUP, 'docs', 'cartapacio.toml'), join(FIXTURES, 'config', 'docs.toml'));

// Storage fixtures.
writeFileSync(
  join(FIXTURES, 'storage', 'preferences-v2.conf'),
  [
    'version=2',
    'color-theme=dracula',
    'breadcrumbs=true',
    'journal=true',
    'math=true',
    'mermaid=false',
    'page-information=true',
    'tables=true',
    'tasks-explorer=false',
    'toc=false',
    ''
  ].join('\n')
);
writeFileSync(
  join(FIXTURES, 'storage', 'preferences-v1.conf'),
  [
    'version=1',
    'appearance=dark',
    'reading-theme=idle-classic',
    'toc=false',
    'tasks-explorer=false',
    ''
  ].join('\n')
);
writeFileSync(
  join(FIXTURES, 'storage', 'state-v2.conf'),
  [
    'version=2',
    'last_notebook=/home/user/My%20Notebooks/ideas%20%26%20notes',
    'width=1280',
    'height=800',
    'maximized=true',
    'toc_open=false',
    'recent=/home/user/My%20Notebooks/ideas%20%26%20notes|Projects/Plan.md',
    ''
  ].join('\n')
);
writeFileSync(
  join(FIXTURES, 'storage', 'state-v1.conf'),
  [
    'version=1',
    'last_notebook=/home/user/Notebook',
    'width=1200',
    'height=760',
    'maximized=true',
    'toc_open=false',
    ''
  ].join('\n')
);

/** Percent-encodes raw path bytes matching src/storage/codec.rs. */
function encodePath(value) {
  const bytes = Buffer.from(value, 'utf8');
  let out = '';
  for (const byte of bytes) {
    const safe =
      (byte >= 0x30 && byte <= 0x39) ||
      (byte >= 0x41 && byte <= 0x5a) ||
      (byte >= 0x61 && byte <= 0x7a) ||
      [0x2f, 0x2d, 0x2e, 0x5f, 0x7e].includes(byte);
    out += safe
      ? String.fromCharCode(byte)
      : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}

// Recovery snapshot v1 format: textual header, blank line, title bytes + body bytes.
const title = 'Recovered Title';
const body = 'Body with Unicode ñ 中\n---\nmime: x\nEnd';
writeFileSync(
  join(FIXTURES, 'storage', 'recovery-v1.snapshot'),
  Buffer.concat([
    Buffer.from(
      [
        'version=1',
        `notebook_root=${encodePath('/home/user/My Notebook')}`,
        `relative_path=${encodePath('Projects/Plan.md')}`,
        'draft=false',
        'captured_at=2026-12-19T10:00:00+00:00',
        `title_len=${Buffer.byteLength(title)}`,
        `body_len=${Buffer.byteLength(body)}`,
        '',
        ''
      ].join('\n'),
      'utf8'
    ),
    Buffer.from(title, 'utf8'),
    Buffer.from(body, 'utf8')
  ])
);

// Trash metadata v1 sample. Payload bytes live beside it for round-trip tests.
mkdirSync(join(FIXTURES, 'storage', 'trash-entry', 'payload', 'Projects', 'Plan'), {
  recursive: true
});
writeFileSync(
  join(FIXTURES, 'storage', 'trash-entry', 'meta.conf'),
  [
    'version=1',
    'kind=page',
    `notebook_root=${encodePath('/home/user/Notebook')}`,
    `page_base=${encodePath('Projects/Plan')}`,
    'resource_path=',
    'label=Plan',
    'deleted_at=2026-12-19T10:00:00+00:00',
    'dir=Projects/Plan',
    'file=Projects/Plan.md',
    'file=Projects/Plan/asset.txt',
    ''
  ].join('\n')
);
writeFileSync(
  join(FIXTURES, 'storage', 'trash-entry', 'payload', 'Projects', 'Plan.md'),
  '---\nmime: application/x-cartapacio-note\ntitle: Plan\n---\n# Plan\n'
);
writeFileSync(
  join(FIXTURES, 'storage', 'trash-entry', 'payload', 'Projects', 'Plan', 'asset.txt'),
  'asset bytes\n'
);

// Rust test inventory: names and file counts only (no source copied).
const inventory = [];
/** Recursively finds Rust test functions. */
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.rs')) {
      const text = readFileSync(full, 'utf8');
      for (const match of text.matchAll(
        /#\[test\]\s*(?:pub\s+)?(?:async\s+)?fn\s+([a-zA-Z0-9_]+)/g
      )) {
        inventory.push({ file: relative(BACKUP, full), name: match[1] });
      }
    }
  }
}
walk(join(BACKUP, 'src'));
walk(join(BACKUP, 'tests'));
writeFileSync(
  join(FIXTURES, 'rust-test-inventory.json'),
  JSON.stringify({ count: inventory.length, tests: inventory }, null, 2) + '\n'
);
console.log(`Captured fixtures with ${inventory.length} Rust test inventory entries`);
