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
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { NOTE_MIME, extractLinks, parseMarkdown, parseNote } from '../src/core/document/index.js';
import { classifyLink } from '../src/core/links/index.js';
import { asRelPath, pageContentPath } from '../src/core/model/index.js';
import { scanNotebook } from '../src/core/notebook/index.js';
import { NodeStorageAdapter } from '../src/electron/main/adapters/node-storage.js';

const ROOT = process.cwd();
const DOCS = join(ROOT, 'docs');
const NOW = '2026-12-27T00:00:00+00:00';
const temps: string[] = [];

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

function markdownFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...markdownFiles(full));
    else if (entry.name.endsWith('.md')) files.push(full);
  }
  return files;
}

interface DocumentationProblem {
  page: string;
  message: string;
}

async function validateDocumentation(root: string): Promise<DocumentationProblem[]> {
  const problems: DocumentationProblem[] = [];
  const storage = new NodeStorageAdapter(root);
  const pages = await scanNotebook(storage, []);
  const pageBases = new Set<string>();
  const collectBases = (nodes: typeof pages): void => {
    for (const node of nodes) {
      pageBases.add(String(node.basePath));
      collectBases(node.subpages);
    }
  };
  collectBases(pages);
  if (!pageBases.has('home')) {
    problems.push({ page: 'home.md', message: 'documentation landing page is missing' });
  }
  for (const file of markdownFiles(root)) {
    const page = relative(root, file).split('\\').join('/');
    const source = readFileSync(file, 'utf8');
    const note = parseNote(source, '', NOW, NOW);
    if (!note || note.metadata.mime !== NOTE_MIME) {
      problems.push({ page, message: 'malformed front matter' });
      continue;
    }
    const legacyTitle = typeof note.metadata.title === 'string' ? note.metadata.title : '';
    if (legacyTitle.trim() === '') {
      problems.push({ page, message: 'missing title' });
    }
    if (!note.created || !note.updated) {
      problems.push({ page, message: 'missing managed timestamps' });
    }
    if (!note.body.trimStart().startsWith(`# ${legacyTitle}\n`)) {
      problems.push({ page, message: 'level-one heading does not match title' });
    }
    const contentPath = asRelPath(page);
    for (const link of extractLinks(parseMarkdown(note.body, { tables: true, math: true }))) {
      if (link.kind !== 'link') continue;
      const destination = link.destination.trim();
      if (!destination.endsWith('.md') || /^[a-z]+:/iu.test(destination)) continue;
      const resolution = await classifyLink(storage, contentPath, destination, []);
      if (resolution.action.kind !== 'open-page') {
        problems.push({ page, message: `broken internal link -> ${destination}` });
      }
    }
  }
  return problems;
}

describe('project documentation scenarios', () => {
  it('points interactive capability documentation at live behavior in the documentation notebook', () => {
    const toc = readRepo('docs/user-guide/table-of-contents.md');
    expect(toc).toContain('The headings on this page');
    expect(toc).toContain('populate the right-hand Contents panel');
    expect(toc).toContain('Open this page in Read view');
    expect(toc).toContain('toggle **Table of Contents** in the header bar or press `F9`');
    expect(toc).toContain('The indentation of an entry reflects its heading level');

    const pageInfo = readRepo('docs/user-guide/page-information.md');
    expect(pageInfo).toContain('This page is part of the documentation notebook');
    expect(pageInfo).toContain('open **Properties** from the Page Menu or its sidebar row');
    expect(pageInfo).toContain('the page has tags, timestamps, outgoing documentation links');
    expect(pageInfo).toContain('**What Links Here**');
    expect(pageInfo).toContain('**Related Pages**');
  });

  it('keeps README as a concise visual entry point to docs, quick install, release history, and license', () => {
    const readme = readRepo('README.md');
    expect(readme).toContain('## ✨ Why Cartapacio?');
    expect(readme.toLowerCase()).toContain('personal desktop wiki');
    expect(readme).toContain('## 🗂️ A personal wiki is just a folder');
    expect(readme).toContain('> [!TIP]');
    expect(readme).toContain('## 🧩 How it works');
    expect(readme).toContain('```mermaid\nflowchart LR');
    expect(readme).toMatch(
      /\| 🚀 Install or upgrade Cartapacio\s+\| \[Installation\]\(docs\/installation\.md\)\s+\|/u
    );
    expect(readme).toContain('![Cartapacio personal desktop wiki showing a rendered Markdown page');
    expect(readme).toContain('docs/assets/readme-screenshot.png');
    const screenshotPath = join(ROOT, 'docs', 'assets', 'readme-screenshot.png');
    expect(existsSync(screenshotPath)).toBe(true);
    const screenshot = readFileSync(screenshotPath);
    expect(screenshot.length).toBeGreaterThan(10_000);
    expect([...screenshot.subarray(0, 8)]).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a
    ]);
    const packageJson = JSON.parse(readRepo('package.json')) as { description: string };
    expect(packageJson.description.toLowerCase()).toContain('personal desktop wiki');
    expect(readme).toContain('[Cartapacio Documentation notebook](docs/home.md)');
    expect(readme).toContain('[Installation](docs/installation.md)');
    expect(readme).toContain('[development guide](docs/development.md)');
    expect(readme).toContain('[MCP Server and OpenMCP guide](docs/development/mcp-server.md)');
    for (const target of [
      'docs/home.md',
      'docs/installation.md',
      'docs/development.md',
      'docs/development/mcp-server.md'
    ]) {
      expect(readFileSync(join(ROOT, target), 'utf8').length).toBeGreaterThan(0);
    }

    const quickStartMatch = /## Quick start\r?\n([\s\S]*?)(?=\r?\n## )/u.exec(readme);
    expect(quickStartMatch).not.toBeNull();
    const quickStart = quickStartMatch?.[1] ?? '';
    expect(quickStart).toContain(
      'https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh'
    );
    expect(quickStart).toMatch(/wget -qO-|curl -fsSL/u);
    expect(quickStart).toContain('[Installation](docs/installation.md)');
    expect(quickStart).toContain('cartapacio_<version>_amd64.deb');

    expect(readme).toContain('[changelog](CHANGELOG.md)');
    expect(readme).toContain('[MIT License](LICENSE)');
    expect(readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8').length).toBeGreaterThan(0);
    expect(readFileSync(join(ROOT, 'LICENSE'), 'utf8')).toContain('MIT License');
  });

  it('requires a final documentation update task before refactoring in every OpenSpec change', () => {
    const config = parseYaml(readRepo('openspec/config.yaml')) as {
      rules: { tasks: string[] };
    };
    const taskRules = config.rules.tasks.join('\n');
    expect(taskRules).toContain('End every task list with a refactoring task');
    expect(taskRules).toContain('final documentation update task before the refactoring task');
    expect(taskRules).toContain('updates the relevant pages under `docs/`');
    expect(taskRules).toContain('refreshing `updated`');
    expect(taskRules).toContain('explicitly records that no');
    expect(readRepo('AGENTS.md')).toContain(
      'Every `tasks.md` ends with a documentation update task followed by a refactor task.'
    );
    const workflow = readRepo('docs/development/openspec-workflow.md');
    expect(workflow).toContain(
      'Every change task list MUST include a final documentation update task before the refactoring task.'
    );
    expect(workflow).toContain(
      'update the relevant pages under `docs/`, refresh their `updated` timestamps'
    );
    expect(workflow).toContain('explicitly record that no documentation update is needed');
  });

  it('records documentation updates for changes with impact and allows explicit no-impact tasks', () => {
    const tasks = readRepo('openspec/changes/archive/2026-12-28-add-scenario-coverage/tasks.md');
    const docTask = tasks
      .split('\n')
      .find((line) => line.includes('5.1') && line.includes('documentation notebook'));
    const refactorTask = tasks
      .split('\n')
      .find((line) => line.includes('5.2') && line.includes('Refactor'));
    expect(docTask).toBeTruthy();
    expect(refactorTask).toBeTruthy();
    expect(tasks.indexOf(docTask!)).toBeLessThan(tasks.indexOf(refactorTask!));
    expect(docTask).toContain('updated');
    expect(docTask).toContain('relative links');
    expect(docTask).toContain('tests/docs.test.ts');
    for (const page of [
      'docs/development/verification.md',
      'docs/development/release-checklist.md',
      'docs/development/spec-parity.md',
      'docs/development/scenario-coverage.md',
      'docs/development/openspec-workflow.md'
    ]) {
      const source = readRepo(page);
      const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/u.exec(source)?.[1] ?? '';
      expect(frontMatter, page).toMatch(/^updated: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/mu);
      expect(source, page).toMatch(/\]\((?:\.\.\/|[a-z0-9-]+\/)?[^)]+\.md\)/u);
    }
    expect(readRepo('openspec/config.yaml').replace(/\s+/gu, ' ')).toContain(
      'explicitly records that no documentation page update is required'
    );
  });

  it('validates the docs notebook through scanner, note loader, parser, and link resolver', async () => {
    expect(await validateDocumentation(DOCS)).toEqual([]);
    const storage = new NodeStorageAdapter(DOCS);
    const pages = await scanNotebook(storage, []);
    expect(pages.some((page) => page.basePath === 'home')).toBe(true);
    expect(pageContentPath(asRelPath('home'))).toBe('home.md');

    const broken = tempDir('broken-docs');
    mkdirSync(broken, { recursive: true });
    writeFileSync(
      join(broken, 'home.md'),
      `---\nmime: ${NOTE_MIME}\ntitle: Home\ncreated: ${NOW}\nupdated: ${NOW}\n---\n# Home\n\n[Missing](missing.md)\n[Wrong](mismatch.md)\n`
    );
    writeFileSync(
      join(broken, 'mismatch.md'),
      `---\nmime: ${NOTE_MIME}\ntitle: Expected\ncreated: ${NOW}\nupdated: ${NOW}\n---\n# Different\n`
    );
    writeFileSync(join(broken, 'malformed.md'), '# No front matter\n');
    const problems = await validateDocumentation(broken);
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          page: 'home.md',
          message: expect.stringContaining('missing.md')
        }),
        expect.objectContaining({
          page: 'mismatch.md',
          message: 'level-one heading does not match title'
        }),
        expect.objectContaining({
          page: 'malformed.md',
          message: 'malformed front matter'
        })
      ])
    );
  });

  it('requires resolving OpenSpec verification findings before archiving changes', () => {
    const agents = readRepo('AGENTS.md');
    expect(agents).toContain('Before archiving a change, run the OpenSpec verification workflow');
    expect(agents).toContain('resolve every CRITICAL, WARNING, and SUGGESTION finding');
    const workflow = readRepo('docs/development/openspec-workflow.md');
    expect(workflow).toContain('run the `openspec-verify-change` verification workflow');
    expect(workflow).toContain('resolve every CRITICAL, WARNING, and SUGGESTION finding');
    expect(workflow).toContain(
      'changes with unresolved verification findings MUST NOT be archived'
    );
    const config = readRepo('openspec/config.yaml').replace(/\s+/gu, ' ');
    expect(config).toContain('run the OpenSpec verify-change workflow');
    expect(config).toContain('resolve every CRITICAL, WARNING, and SUGGESTION finding');
    expect(config).toContain('never archive with unresolved recommendations');
  });
});
