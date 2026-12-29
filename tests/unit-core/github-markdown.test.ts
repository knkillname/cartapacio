import { describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import { NOTE_MIME, extractLinks, parseMarkdown } from '../../src/core/document/index.js';
import { destinationRewrites, rewriteLinks } from '../../src/core/links/index.js';
import {
  SHELL_PLUGINS,
  defaultRequestedPreferences,
  pluginActive,
  resolvePlugins
} from '../../src/core/features/index.js';
import { resolveEmojiShortcode } from '../../src/core/document/emoji-shortcodes.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

function findNode(node: unknown, type: string): Record<string, unknown> | null {
  if (!node || typeof node !== 'object') return null;
  const candidate = node as Record<string, unknown>;
  if (candidate.type === type) return candidate;
  for (const child of (candidate.children as unknown[] | undefined) ?? []) {
    const found = findNode(child, type);
    if (found) return found;
  }
  return null;
}

function allNodes(node: unknown, type: string, output: Record<string, unknown>[] = []) {
  if (!node || typeof node !== 'object') return output;
  const candidate = node as Record<string, unknown>;
  if (candidate.type === type) output.push(candidate);
  for (const child of (candidate.children as unknown[] | undefined) ?? []) {
    allNodes(child, type, output);
  }
  return output;
}

describe('GitHub Markdown plugin registration', () => {
  it('registers and resolves the default-enabled notebook GitHub Markdown plugin', () => {
    const descriptor = SHELL_PLUGINS.find((plugin) => plugin.id === 'github-markdown');
    expect(descriptor).toMatchObject({
      id: 'github-markdown',
      label: 'GitHub Markdown',
      defaultEnabled: true,
      scope: 'notebook',
      availability: { kind: 'available' }
    });
    expect(descriptor?.description).not.toMatch(/\.$/u);
    expect(pluginActive(resolvePlugins(defaultRequestedPreferences()), 'github-markdown')).toBe(
      true
    );
  });
});

describe('GitHub Markdown core profile', () => {
  const mixed = `# Title

~~old~~ and https://example.com. and www.example.com, and a@b.com.

> [!TIP]
> Alert **body**

Here[^b] and [^a] and again[^b].

[^a]: First
[^b]: Second

<details open><summary>More</summary>Hidden <strong>bold</strong></details>

Emoji :smile: and unknown :not_an_emoji: and \`:tada:\`.

| A | B |
| --- | --- |
| 1 | 2 |

Inline $x$ and

$$y$$
`;

  it('renders GitHub extensions while active and leaves existing capabilities composed', () => {
    const root = parseMarkdown(mixed, {
      tables: true,
      math: true,
      githubMarkdown: true
    });
    expect(allNodes(root, 'delete')).toHaveLength(1);
    expect(allNodes(root, 'githubAlert')[0]).toMatchObject({ alertKind: 'TIP' });
    expect(allNodes(root, 'footnoteReference')).toHaveLength(3);
    expect(allNodes(root, 'githubFootnotes')).toHaveLength(1);
    expect(allNodes(root, 'safeHtml')[0]).toMatchObject({ tag: 'details', attrs: { open: true } });
    expect(allNodes(root, 'emoji')[0]).toMatchObject({ value: '😄', shortcode: 'smile' });
    expect(allNodes(root, 'table')).toHaveLength(1);
    expect(allNodes(root, 'inlineMath')).toHaveLength(1);
    expect(allNodes(root, 'math')).toHaveLength(1);
    expect(extractLinks(root).map((link) => link.destination)).toContain('https://example.com');
  });

  it('leaves GitHub-only syntax literal when the plugin is disabled', () => {
    const body =
      '~~old~~ and https://example.com and :smile:\n\n> [!NOTE]\n> body\n\n<strong>raw</strong>\n\nHere[^a].\n\n[^a]: Note\n';
    const root = parseMarkdown(body);
    expect(allNodes(root, 'delete')).toHaveLength(0);
    expect(allNodes(root, 'githubAlert')).toHaveLength(0);
    expect(allNodes(root, 'footnoteReference')).toHaveLength(0);
    expect(allNodes(root, 'safeHtml')).toHaveLength(0);
    expect(allNodes(root, 'emoji')).toHaveLength(0);
    expect(extractLinks(root)).toEqual([]);
    expect(findNode(root, 'blockquote')).toBeTruthy();
    expect(JSON.stringify(root)).toContain('~~old~~');
    expect(JSON.stringify(root)).toContain('[!NOTE]');
    expect(JSON.stringify(root)).toContain('[^a]');
    expect(JSON.stringify(root)).toContain('[^a]: Note');
    expect(JSON.stringify(root)).toContain(':smile:');
  });

  it('marks GFM autolink literals while respecting code, punctuation, and explicit links', () => {
    const body =
      'Visit https://example.com/path. Also www.example.com, or mail a@b.com! Inside `https://code.example` and [https://label.example](https://dest.example).\n\n```\nhttps://fence.example\n```\n';
    const root = parseMarkdown(body, { githubMarkdown: true });
    const links = allNodes(root, 'link');
    expect(links.map((link) => [link.url, link.autolink])).toEqual([
      ['https://example.com/path', true],
      ['http://www.example.com', true],
      ['mailto:a@b.com', true],
      ['https://dest.example', undefined]
    ]);
    expect(allNodes(root, 'inlineCode')[0]?.value).toBe('https://code.example');
    expect(allNodes(root, 'code')[0]?.value).toBe('https://fence.example');
  });

  it('normalizes supported GitHub alerts and preserves unknown or inline markers as blockquotes', () => {
    const body =
      '> [!NOTE]\n> **Note body**\n\n> [!TIP]\n> Tip body\n\n> [!IMPORTANT]\n> Important body\n\n> [!WARNING]\n> Warning body\n\n> [!CAUTION]\n> Caution body\n\n> [!UNKNOWN]\n> Unknown body\n\n> [!NOTE] Inline body\n';
    const root = parseMarkdown(body, { githubMarkdown: true });
    const alerts = allNodes(root, 'githubAlert');
    expect(alerts.map((alert) => alert.alertKind)).toEqual([
      'NOTE',
      'TIP',
      'IMPORTANT',
      'WARNING',
      'CAUTION'
    ]);
    expect(alerts[0]?.children).toBeTruthy();
    expect(allNodes(root, 'blockquote')).toHaveLength(2);
    const text = JSON.stringify(root);
    expect(text).toContain('[!UNKNOWN]');
    expect(text).toContain('[!NOTE] Inline body');
  });

  it('orders footnotes by first reference and fails safely for missing or unused definitions', () => {
    const body =
      'First[^b] then[^a] and [^missing].\n\n[^a]: A **note**\n\n[^b]: B note\n\n[^unused]: unused source\n';
    const root = parseMarkdown(body, { githubMarkdown: true });
    const refs = allNodes(root, 'footnoteReference');
    expect(refs.map((ref) => ref.footnoteNumber)).toEqual([1, 2]);
    expect(refs.map((ref) => ref.footnoteRefId)).toEqual(['footnote-ref-1-1', 'footnote-ref-2-1']);
    const endnotes = allNodes(root, 'githubFootnotes')[0]!;
    const definitions = endnotes.children as Record<string, unknown>[];
    expect(
      definitions.map((definition) => [definition.identifier, definition.footnoteNumber])
    ).toEqual([
      ['b', 1],
      ['a', 2]
    ]);
    expect(allNodes(definitions[1], 'strong')[0]?.children).toBeTruthy();
    expect(JSON.stringify(root)).toContain('[^missing]');
    expect(JSON.stringify(root)).toContain('[^unused]: unused source');
  });

  it('keeps missing, malformed, and code-context footnotes literal without throwing', () => {
    const body =
      'Reference[^missing] and malformed[^bad].\n\n```\n[^code]: inside code\n[^missing]: code context\n```\n\n[^bad]:\n';
    const root = parseMarkdown(body, { githubMarkdown: true });
    const serialized = JSON.stringify(root);
    expect(serialized).toContain('[^missing]');
    expect(allNodes(root, 'code')[0]?.value).toContain('[^missing]: code context');
    expect(serialized).toContain('[^bad]:');
    expect(allNodes(root, 'githubFootnotes')).toHaveLength(0);
  });

  it('sanitizes safe HTML into allowlisted nodes and escapes unsafe markup', () => {
    const body =
      '<details open><summary>More</summary>Hidden <strong>bold</strong></details>\n\n<details>\n<summary>Block</summary>\n\nBody **md**\n\n</details>\n\n<mark data-emoji=":smile:" onclick="alert(1)">:tada:</mark>\n\n<script>alert(1)</script>\n\n<img src="x" onerror="alert(1)">\n\n<form action="https://evil.example"><input></form>\n\n<iframe src="https://evil.example"></iframe>\n\n<a href="javascript:alert(1)">bad</a>\n';
    const root = parseMarkdown(body, { githubMarkdown: true });
    const details = allNodes(root, 'safeHtml').filter((node) => node.tag === 'details');
    expect(details).toHaveLength(2);
    expect(details[0]?.attrs).toEqual({ open: true });
    expect(allNodes(details[1], 'paragraph')[0]).toBeTruthy();
    const mark = allNodes(root, 'safeHtml').find((node) => node.tag === 'mark')!;
    expect(mark.attrs).toEqual({});
    expect(allNodes(mark, 'emoji')[0]).toMatchObject({ value: '🎉' });
    const serialized = JSON.stringify(root);
    for (const heading of ['script', 'img', 'form', 'iframe', 'onclick', 'onerror']) {
      expect(serialized.toLowerCase()).not.toContain(`"tag":"${heading}"`);
    }
    const raw = allNodes(root, 'rawHtml')
      .map((node) => String(node.value))
      .join('');
    expect(raw).toContain('<script>');
    expect(raw).toContain('javascript:');
    expect(allNodes(root, 'safeHtml').some((node) => node.tag === 'a')).toBe(false);
  });

  it('resolves bundled emoji outside code and URLs and keeps unknown shortcodes literal', () => {
    const body =
      ':smile: and :tada: and :unknown: and https://example.com/:smile: and ftp://example.test/:tada: and `:smile:`\n\n```\n:tada:\n```\n';
    const root = parseMarkdown(body, { githubMarkdown: true });
    const emojis = allNodes(root, 'emoji');
    expect(emojis.map((node) => node.value)).toEqual(['😄', '🎉']);
    const serialized = JSON.stringify(root);
    expect(serialized).toContain(':unknown:');
    expect(serialized).toContain('ftp://example.test/:tada:');
    expect(serialized).toContain(':tada:');
    const autolink = findNode(root, 'link')!;
    expect(JSON.stringify(autolink.children)).toContain('https://example.com/:smile');
    expect(JSON.stringify(allNodes(root, 'inlineCode'))).toContain(':smile:');
    expect(JSON.stringify(allNodes(root, 'code'))).toContain(':tada:');
    expect(resolveEmojiShortcode('smile')).toBe('😄');
    expect(resolveEmojiShortcode('not_an_emoji')).toBeNull();
  });

  it('preserves source positions and skips autolinks and footnote anchors during link rewrites', () => {
    const body =
      'Bare https://example.com and [Target](Target.md) and note[^1].\n\n[^1]: See [Other](Other.md).\n';
    const target = asRelPath('Target.md');
    const rewrites = destinationRewrites(body, asRelPath('Current.md'), (_note, destination) =>
      destination.endsWith('.md') ? `moved/${destination}` : null
    );
    expect(rewrites).toHaveLength(2);
    expect(rewrites.map((rewrite) => body.slice(rewrite.from, rewrite.to))).toEqual([
      'Target.md',
      'Other.md'
    ]);
    expect(target).toBe('Target.md');
    const root = parseMarkdown(body, { githubMarkdown: true });
    const links = extractLinks(root);
    const bare = links.find((link) => link.destination === 'https://example.com')!;
    expect(body.slice(bare.start, bare.end)).toBe('https://example.com');
  });

  it('rewrites explicit links while keeping bare URLs and footnote source bytes intact', async () => {
    const storage = new MemoryStorageAdapter();
    const now = '2026-12-26T00:00:00+00:00';
    const source = `---\nmime: ${NOTE_MIME}\ntitle: Current\ncreated: ${now}\nupdated: ${now}\n---\nBare https://example.com and [Target](Target.md) and note[^1].\n\n[^1]: See [Other](Other.md).\n`;
    storage.seedFile(asRelPath('Current.md'), source);
    storage.seedFile(
      asRelPath('Target.md'),
      `---\nmime: ${NOTE_MIME}\ntitle: Target\ncreated: ${now}\nupdated: ${now}\n---\n# Target\n`
    );
    const errors = await rewriteLinks(
      storage,
      asRelPath('Target'),
      asRelPath('Archive/Target'),
      now
    );
    expect(errors).toEqual([]);
    const updated = await storage.readText(asRelPath('Current.md'));
    expect(updated).toContain('Bare https://example.com and [Target](Archive/Target.md)');
    expect(updated).toContain('[^1]: See [Other](Other.md).');
  });
});
