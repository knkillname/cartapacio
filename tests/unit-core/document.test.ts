import { describe, expect, it } from 'vitest';
import {
  collectHeadings,
  extractLinks,
  extractTasks,
  parseMarkdown
} from '../../src/core/document/markdown.js';
import { buildSourceDocument, nonOverlappingRanges } from '../../src/core/document/source.js';
import {
  applySyntaxTokens,
  highlightCode,
  isSupportedLanguage
} from '../../src/core/document/syntax.js';

describe('strict markdown model', () => {
  it('parses standard CommonMark and keeps CamelCase/bare URLs plain', () => {
    const body = '# Title\n\nSomePageName and https://example.com\n\n- item\n\n> quote\n';
    const root = parseMarkdown(body);
    expect(root.children[0]?.type).toBe('heading');
    const json = JSON.stringify(root);
    expect(json).not.toContain('linkify');
    expect(extractLinks(root)).toHaveLength(0);
    expect(collectHeadings(root)[0]).toMatchObject({ level: 1, text: 'Title', ordinal: 0 });
  });

  it('gates tables and math behind active features', () => {
    const body = '| A | B |\n| --- | ---: |\n| 1 | 2 |\n\nInline $x^2$ and\n\n$$\na+b\n$$\n';
    const off = JSON.stringify(parseMarkdown(body));
    expect(off).not.toContain('"type":"table"');
    expect(off).not.toContain('"type":"math"');
    const on = parseMarkdown(body, { tables: true, math: true });
    const onJson = JSON.stringify(on);
    expect(onJson).toContain('"type":"table"');
    expect(onJson).toContain('"type":"math"');
    const sameLine = parseMarkdown('$$\\int_0^1 x^2 dx$$', { math: true });
    expect(sameLine.children[0]).toMatchObject({
      type: 'math',
      value: '\\int_0^1 x^2 dx'
    });
    const inlineDisplay = parseMarkdown('Before $x$ and $$y$$ after', { math: true });
    const inlineJson = JSON.stringify(inlineDisplay);
    expect(inlineJson).toContain('"mathDisplay":true');
    expect(parseMarkdown('Before $$y$$ after')).not.toEqual(inlineDisplay);
  });

  it('does not parse math or tasks inside code and handles escaped dollars', () => {
    const body =
      '`$not math$`\n\n```md\n- [ ] not a task\n$x$\n```\n\nEscaped \\$5 and $y$.\n\n- [ ] Real task\n- [x] Done task\n';
    const root = parseMarkdown(body, { math: true });
    const codeBlocks = root.children.filter((node) => node.type === 'code');
    expect(codeBlocks).toHaveLength(1);
    expect(codeBlocks[0]).toMatchObject({ value: '- [ ] not a task\n$x$' });
    expect(JSON.stringify(root)).toContain('"inlineMath"');
    expect(JSON.stringify(root)).not.toContain('"value":"not math"');
    const tasks = extractTasks(body, root);
    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toMatchObject({ checked: false, text: 'Real task' });
    expect(body.slice(tasks[0]!.markerStart, tasks[0]!.markerEnd)).toBe('[ ]');
    expect(tasks[1]).toMatchObject({ checked: true, text: 'Done task' });
    expect(extractLinks(parseMarkdown('[B](b.md "Title") [[plain]]'))).toMatchObject([
      { kind: 'link', destination: 'b.md', title: 'Title' }
    ]);
  });

  it('collects duplicate headings with distinct ordinals and offsets', () => {
    const headings = collectHeadings(parseMarkdown('# Same\n\n## Same\n'));
    expect(headings).toHaveLength(2);
    expect(headings[1]).toMatchObject({ level: 2, text: 'Same', ordinal: 1 });
  });
});

describe('source decoration and syntax models', () => {
  it('produces source ranges without modifying text', () => {
    const body = '# Title\n\n**bold** and *em* and `code` and [B](b.md)\n\n- [ ] task\n';
    const doc = buildSourceDocument(body);
    expect(doc.links).toEqual([
      { destination: 'b.md', from: expect.any(Number), to: expect.any(Number) }
    ]);
    expect(doc.ranges.some((r) => r.tag === 'heading-1')).toBe(true);
    expect(doc.ranges.some((r) => r.tag === 'strong')).toBe(true);
    expect(doc.ranges.some((r) => r.tag === 'emphasis')).toBe(true);
    expect(doc.ranges.some((r) => r.tag === 'code-span')).toBe(true);
    expect(doc.ranges.some((r) => r.tag === 'task-marker')).toBe(true);
    expect(nonOverlappingRanges(doc.ranges).length).toBeGreaterThan(0);

    const rich = buildSourceDocument(
      '# Head\n\n> quote\n\n- [ ] task\n\n```ts\nconst answer = 42; // note\n```\n'
    );
    expect(rich.ranges.map((range) => range.tag)).toEqual(
      expect.arrayContaining([
        'heading-1',
        'markup',
        'quote',
        'list-marker',
        'task-marker',
        'code-block',
        'syntax-keyword',
        'syntax-number',
        'syntax-comment'
      ])
    );
    const unclosed = buildSourceDocument('```ts\nconst x = 1;\n');
    expect(unclosed.ranges.some((range) => range.tag === 'code-block')).toBe(false);
    expect(unclosed.ranges.some((range) => range.tag.startsWith('syntax-'))).toBe(false);
    const incomplete = buildSourceDocument('An *open emphasis and `open code');
    expect(incomplete.ranges.some((range) => range.tag === 'emphasis')).toBe(false);
    expect(incomplete.ranges.some((range) => range.tag === 'code-span')).toBe(false);
  });

  it('tokenizes supported languages and preserves exact source text', () => {
    const code = 'const count = 42; // comment\nfunction greet(name: string) { return "hi"; }';
    expect(isSupportedLanguage('typescript')).toBe(true);
    expect(isSupportedLanguage('unknown')).toBe(false);
    expect(highlightCode(code, 'unknown')).toEqual([]);
    const tokens = highlightCode(code, 'typescript');
    expect(tokens.map((t) => t.role)).toEqual(
      expect.arrayContaining(['keyword', 'number', 'comment', 'function', 'string'])
    );
    expect(
      applySyntaxTokens(code, tokens)
        .map((s) => s.text)
        .join('')
    ).toBe(code);
  });
});
