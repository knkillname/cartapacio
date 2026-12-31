import { describe, expect, it } from 'vitest';
import { extractTasks, parseMarkdown } from '../../src/core/document/markdown.js';
import { scanTaskEntries, scanTopLevelListItems } from '../../src/core/document/lexical-list.js';

const parityCases = [
  '- [ ] First\n- [x] Done\n* [X] Star\n+ [ ] Plus\n1. [ ] Ordered\n1) [x] Paren\n',
  '- [ ] Parent\n  - [ ] Child\n    - [x] Deep\n- [x] Done\n',
  '> - [ ] Quoted\n> > - [x] Deep quote\n',
  '```\n- [ ] not\n```\n~~~\n- [x] no\n~~~\n    - [ ] indented code?\n',
  '   - [ ] three spaces\n    - [ ] four spaces\n\t- [ ] tab\n - [ ] one space\n',
  'Para [ ] text\n- [ ] real [x] extra\n- [ ]\n- [x]   spaces  \n',
  '- [ ] parent\ncontinuation\n  - [ ] nested\n',
  '- [ ] A\n  continuation\n\n  - [ ] B\n\n  paragraph\n- [x] C\n',
  '- \\[ \\] escaped\n- [ ] task \\[x\\]\n',
  '- [ ] A\r\n- [x] B\r\n',
  '> - [ ] Q1\n>   - [ ] Q2\n',
  '- [ ] [link](x)\n- [x] **bold** and `code`\n',
  '1. Parent\n   1. [ ] Nested ordered\n',
  '  ```\n  - [ ] not\n  ```\n- [ ] real\n',
  '- [ ]\tX\n',
  '- [x]X\n',
  '- [ ] A\n\n      - [x] code?\n',
  '- [ ] A\n\n    - [x] nested?\n',
  '- [ ] A\n\n    - [x] N1\n    - [x] N2\n'
];

describe('shared lexical list and task scanner', () => {
  it('matches previous AST task extraction for offsets, checked state, and text', () => {
    for (const body of parityCases) {
      const lexical = extractTasks(body);
      const ast = extractTasks(body, parseMarkdown(body));
      expect(lexical, body).toEqual(ast);
      expect(scanTaskEntries(body), body).toEqual(ast);
    }
  });

  it('excludes code fences, indented code, and checkbox-like paragraphs', () => {
    const body = [
      'A paragraph mentioning [ ] inline text.',
      '',
      '- Plain bullet item',
      '* Another bullet item',
      '1. Ordered item',
      '> - [ ] Quoted example is still a task?',
      '',
      '```md',
      '- [ ] Fenced task',
      '```',
      '',
      '    - [x] Indented code'
    ].join('\n');
    const tasks = extractTasks(body);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      checked: false,
      text: 'Quoted example is still a task?'
    });
    expect(body.slice(tasks[0]!.markerStart, tasks[0]!.markerEnd)).toBe('[ ]');
  });

  it('keeps shared top-level list blocks unchanged for productivity callers', () => {
    const body = [
      '## Inbox',
      '- First item',
      '  - Nested item',
      '  continuation',
      '',
      '```markdown',
      '- [ ] Fenced task',
      '```',
      '- [ ] real task #ctx/home',
      '  - [ ] nested task',
      ''
    ].join('\n');
    const items = scanTopLevelListItems(body);
    expect(items.map((item) => item.content)).toEqual(['First item', 'real task #ctx/home']);
    expect(items[0]?.blockText).toContain('Nested item');
    expect(items[1]?.task).toBe(true);
    expect(body.slice(items[1]!.markerStart!, items[1]!.markerEnd!)).toBe('[ ]');
  });

  it('skips multi-megabyte unrelated bodies quickly and finds escaping markers', () => {
    const huge = `${'palabra sin tareas '.repeat(250_000)}\n`;
    const started = performance.now();
    expect(extractTasks(huge)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(1000);
    const items = scanTopLevelListItems(huge);
    expect(items).toEqual([]);
  });
});
