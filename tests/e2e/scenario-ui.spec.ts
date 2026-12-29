import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from 'playwright/test';

const ROOT = process.cwd();

interface Fixture {
  appDir: string;
  cleanup: () => void;
}

function createRichFixture(): Fixture {
  const base = mkdtempSync(join(tmpdir(), 'cartapacio-e2e-scenario-'));
  const appDir = join(base, 'app');
  mkdirSync(appDir, { recursive: true });
  const home = join(base, 'home');
  mkdirSync(join(home, '.config'), { recursive: true });
  writeFileSync(join(appDir, 'cartapacio.toml'), 'initial_page = "Welcome.md"\n');
  writeFileSync(
    join(appDir, 'Welcome.md'),
    `---
mime: application/x-cartapacio-note
title: Welcome
created: 2026-12-27T00:00:00+00:00
updated: 2026-12-27T00:00:00+00:00
tags:
  - e2e
---

# Heading One

## Heading Two

### Heading Three

#### Heading Four

##### Heading Five

###### Heading Six

A paragraph with **strong text**, *emphasized text*, \`inline code\`, [a valid link](Second.md), and [a broken link](Missing.md). A long paragraph encourages the Read view to preserve comfortable margins and relaxed line spacing while wrapping naturally without clipping at narrow widths.

- A normal list item
- [ ] Pending task
- [x] Done task

> A quoted paragraph for structural cues.

---

| Feature | State | Owner |
| :--- | ---: | :--- |
| Tables | **Ready** | Core |

\`\`\`javascript
function greet(name) {
  // comment
  return "Hello " + name;
}
\`\`\`

\`\`\`
untagged code stays plain
\`\`\`

Inline math $x^2$ sits in the paragraph and display math follows.

$$
y = x^2 + 1
$$

Malformed math $\\notacommand$ falls back safely.

\`\`\`mermaid
graph TD
  A[Start] --> B[Finish]
\`\`\`

\`\`\`mermaid
unknownDiagramType
  A --> B
\`\`\`
`
  );
  writeFileSync(
    join(appDir, 'Second.md'),
    `---
mime: application/x-cartapacio-note
title: Second
created: 2026-12-27T00:00:00+00:00
updated: 2026-12-27T00:00:00+00:00
---

# Second

Linked page.
`
  );
  return {
    appDir,
    cleanup: () => rmSync(base, { recursive: true, force: true })
  };
}

function createLongFixture(): Fixture {
  const base = mkdtempSync(join(tmpdir(), 'cartapacio-e2e-long-'));
  const appDir = join(base, 'app');
  mkdirSync(appDir, { recursive: true });
  const home = join(base, 'home');
  mkdirSync(join(home, '.config'), { recursive: true });
  writeFileSync(join(appDir, 'cartapacio.toml'), 'initial_page = "Long.md"\n');
  const sections = Array.from({ length: 45 }, (_, index) => {
    const n = index + 1;
    return `## Section ${n}\n\nParagraph ${n} with a reasonable amount of prose for the reading measure and vertical rhythm checks. `.repeat(
      4
    );
  }).join('\n\n');
  writeFileSync(
    join(appDir, 'Long.md'),
    `---\nmime: application/x-cartapacio-note\ntitle: Long\ncreated: 2026-12-27T00:00:00+00:00\nupdated: 2026-12-27T00:00:00+00:00\n---\n\n# Long\n\n${sections}\n`
  );
  return {
    appDir,
    cleanup: () => rmSync(base, { recursive: true, force: true })
  };
}

function createWideTableFixture(): Fixture {
  const base = mkdtempSync(join(tmpdir(), 'cartapacio-e2e-wide-table-'));
  const appDir = join(base, 'app');
  mkdirSync(appDir, { recursive: true });
  const home = join(base, 'home');
  mkdirSync(join(home, '.config'), { recursive: true });
  writeFileSync(
    join(appDir, 'cartapacio.toml'),
    'initial_page = "Wide.md"\n[plugins]\ntasks-explorer = true\n'
  );
  const row = (n: number) =>
    `| AlphaItem${n} | BravoValue${n} | CharlieState${n} | DeltaOwner${n} | EchoResult${n} | FoxtrotNotes${n} |`;
  writeFileSync(
    join(appDir, 'Wide.md'),
    `---\nmime: application/x-cartapacio-note\ntitle: Wide\ncreated: 2026-12-27T00:00:00+00:00\nupdated: 2026-12-27T00:00:00+00:00\n---\n\n# Wide\n\nOrdinary prose before the table.\n\n| Alpha | Bravo | Charlie | Delta | Echo | Foxtrot |\n| --- | --- | --- | --- | --- | --- |\n${row(1)}\n${row(2)}\n\nParagraph after the table.\n`
  );
  return {
    appDir,
    cleanup: () => rmSync(base, { recursive: true, force: true })
  };
}

async function launchFixture(appDir: string): Promise<ElectronApplication> {
  const base = resolve(appDir, '..');
  const home = join(base, 'home');
  mkdirSync(join(home, 'AppData', 'Roaming'), { recursive: true });
  mkdirSync(join(home, 'AppData', 'Local'), { recursive: true });
  return electron.launch({
    args: [ROOT, appDir, '--no-sandbox', '--disable-gpu'],
    env: {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      APPDATA: join(home, 'AppData', 'Roaming'),
      LOCALAPPDATA: join(home, 'AppData', 'Local'),
      XDG_CONFIG_HOME: join(home, '.config'),
      XDG_STATE_HOME: join(home, '.local/state'),
      XDG_CACHE_HOME: join(home, '.cache'),
      XDG_DATA_HOME: join(home, '.local/share'),
      LANGUAGE: 'en',
      LANG: 'en_US.UTF-8',
      LC_ALL: 'en_US.UTF-8',
      CARTAPACIO_LOCALEDIR: ''
    },
    timeout: 30000
  });
}

test.describe('Cartapacio scenario visual checks', () => {
  test('renders rich Read view typography, blocks, tables, math, and Mermaid with named theme styles', async () => {
    const fixture = createRichFixture();
    const originalNote = readFileSync(join(fixture.appDir, 'Welcome.md'), 'utf8');
    const app = await launchFixture(fixture.appDir);
    try {
      const page = await app.firstWindow({ timeout: 30000 });
      await page.waitForLoadState('domcontentloaded');
      const contentDocument = page.getByRole('document', { name: 'Page content' });
      await expect(contentDocument.getByRole('heading', { name: 'Heading One' })).toBeVisible();
      await expect(contentDocument.getByRole('table')).toBeVisible();
      await expect(contentDocument.locator('.cp-math-inline').first()).toBeVisible();
      await expect(contentDocument.locator('.cp-math-display')).toBeVisible();
      await expect(contentDocument.locator('.cp-mermaid').first()).toBeVisible();
      await expect(contentDocument.locator('.cp-mermaid-fallback')).toBeVisible();
      await expect(contentDocument.locator('.cp-math-fallback')).toBeVisible();

      const styles = await page.evaluate(() => {
        const readRoot = document.querySelector('.cp-read-view') as HTMLElement;
        const style = (selector: string) => {
          const element = readRoot.querySelector(selector) as HTMLElement | null;
          return element ? getComputedStyle(element) : null;
        };
        const size = (selector: string) => {
          const computed = style(selector);
          return computed ? Number.parseFloat(computed.fontSize) : 0;
        };
        const codeSpans = readRoot.querySelectorAll('.cp-code-block .cp-syntax-keyword').length;
        const plainBlocks = Array.from(readRoot.querySelectorAll('.cp-code-block'));
        const untagged = plainBlocks[plainBlocks.length - 1] as HTMLElement;
        return {
          h1: size('h1'),
          h2: size('h2'),
          h3: size('h3'),
          h4: size('h4'),
          h5Weight: style('h5')?.fontWeight,
          h6Weight: style('h6')?.fontWeight,
          bodyLineHeight: Number.parseFloat(style('p')?.lineHeight ?? '0'),
          bodyFontSize: Number.parseFloat(style('p')?.fontSize ?? '0'),
          paragraphMargin: Number.parseFloat(style('p')?.marginBottom ?? '0'),
          emStyle: style('em')?.fontStyle,
          emWeight: style('em')?.fontWeight,
          strongWeight: style('strong')?.fontWeight,
          brokenDecoration: style('a.cp-link-broken')?.textDecorationStyle,
          linkDecoration: style('a:not(.cp-link-broken)')?.textDecorationLine,
          linkColor: style('a:not(.cp-link-broken)')?.color,
          brokenColor: style('a.cp-link-broken')?.color,
          inlineCodeFamily: style('.cp-inline-code')?.fontFamily,
          inlineCodeBackground: style('.cp-inline-code')?.backgroundColor,
          codeBlockBackground: style('.cp-code-block')?.backgroundColor,
          codeBlockRadius: style('.cp-code-block')?.borderRadius,
          quoteBorder: style('.cp-quote')?.borderLeftWidth,
          ruleBorder: style('.cp-rule')?.borderTopWidth,
          tableBorder: style('.cp-table th')?.borderTopWidth,
          tableFontWeight: style('.cp-table th')?.fontWeight,
          pendingMarker: readRoot.querySelector('.cp-task-marker--pending')?.textContent,
          doneMarker: readRoot.querySelector('.cp-task-marker--done')?.textContent,
          pendingColor: style('.cp-task-marker--pending')?.color,
          doneColor: style('.cp-task-marker--done')?.color,
          syntaxSpans: codeSpans,
          untaggedSyntaxSpans: untagged.querySelectorAll('[class*="cp-syntax-"]').length,
          inlineMathFont: style('.cp-math-inline')?.fontSize,
          displayMathFont: style('.cp-math-display')?.fontSize,
          displayMathElement: readRoot.querySelector('.cp-math-display')?.tagName,
          inlineMathElement: readRoot.querySelector('.cp-math-inline')?.tagName,
          inlineMathColor: style('.cp-math-inline')?.color,
          pageBackground: style('.cp-read-view')?.backgroundColor,
          readWidth: readRoot.getBoundingClientRect().width,
          contentWidth: (readRoot.parentElement as HTMLElement).getBoundingClientRect().width,
          mermaidWidth: (
            readRoot.querySelector('.cp-mermaid') as HTMLElement
          ).getBoundingClientRect().width,
          mermaidLabel: readRoot.querySelector('.cp-mermaid')?.getAttribute('aria-label'),
          mathKey: readRoot.querySelector('.cp-math-inline')?.getAttribute('data-math-key'),
          mermaidKey: readRoot.querySelector('.cp-mermaid')?.getAttribute('data-mermaid-key')
        };
      });

      expect(styles.h1).toBeGreaterThan(styles.h2);
      expect(styles.h2).toBeGreaterThan(styles.h3);
      expect(styles.h3).toBeGreaterThan(styles.h4);
      expect(styles.h5Weight).toBe('600');
      expect(styles.h6Weight).toBe('500');
      expect(styles.bodyLineHeight / styles.bodyFontSize).toBeGreaterThanOrEqual(1.4);
      expect(styles.paragraphMargin).toBeGreaterThan(0);
      expect(styles.emStyle).toBe('normal');
      expect(styles.emWeight).toBe('500');
      expect(styles.strongWeight).toBe('700');
      expect(styles.linkDecoration).toContain('underline');
      expect(styles.brokenDecoration).toBe('wavy');
      expect(styles.linkColor).not.toBe(styles.brokenColor);
      expect(styles.inlineCodeFamily).toContain('mono');
      expect(styles.inlineCodeBackground).not.toBe('rgba(0, 0, 0, 0)');
      expect(styles.codeBlockBackground).not.toBe('rgba(0, 0, 0, 0)');
      expect(styles.codeBlockRadius).toBe('4px');
      expect(styles.quoteBorder).toBe('4px');
      expect(styles.ruleBorder).toBe('1px');
      expect(styles.tableBorder).toBe('1px');
      expect(Number(styles.tableFontWeight)).toBeGreaterThanOrEqual(600);
      expect(styles.pendingMarker).toBe('☒');
      expect(styles.doneMarker).toBe('☑');
      expect(styles.pendingColor).not.toBe(styles.doneColor);
      expect(styles.syntaxSpans).toBeGreaterThan(0);
      expect(styles.untaggedSyntaxSpans).toBe(0);
      expect(styles.inlineMathElement).toBe('SPAN');
      expect(styles.displayMathElement).toBe('DIV');
      expect(Number.parseFloat(styles.displayMathFont ?? '0')).toBeGreaterThan(
        Number.parseFloat(styles.inlineMathFont ?? '0')
      );
      expect(styles.inlineMathColor).not.toBe('');
      expect(styles.pageBackground).not.toBe('rgba(0, 0, 0, 0)');
      expect(styles.readWidth).toBeLessThanOrEqual(styles.contentWidth);
      expect(styles.mermaidWidth).toBeLessThanOrEqual(styles.contentWidth + 1);
      expect(styles.mermaidLabel).toContain('Mermaid diagram');
      expect(styles.mathKey).toBeTruthy();
      expect(styles.mermaidKey).toBeTruthy();
      expect(readdirSync(fixture.appDir).sort()).toEqual([
        'Second.md',
        'Welcome.md',
        'cartapacio.toml'
      ]);

      await page.getByRole('button', { name: 'Main Menu' }).click({ force: true });
      await page.getByRole('menuitem', { name: 'Preferences' }).click({ force: true });
      const dialog = page.getByRole('dialog', { name: 'Preferences' });
      await expect(dialog).toBeVisible();
      await dialog.locator('#preferences-color-theme').selectOption('monokai');
      await expect
        .poll(() => page.evaluate(() => document.documentElement.dataset.theme ?? ''))
        .toBe('monokai');
      await page.keyboard.press('Escape');

      const themed = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const read = getComputedStyle(document.querySelector('.cp-read-view') as HTMLElement);
        const code = getComputedStyle(document.querySelector('.cp-code-block') as HTMLElement);
        const table = getComputedStyle(document.querySelector('.cp-table td') as HTMLElement);
        return {
          pageBg: root.getPropertyValue('--cp-page-bg').trim(),
          pageBackground: read.backgroundColor,
          codeBackground: code.backgroundColor,
          tableBorder: table.borderTopColor,
          mathKey: document.querySelector('.cp-math-inline')?.getAttribute('data-math-key'),
          mermaidKey: document.querySelector('.cp-mermaid')?.getAttribute('data-mermaid-key'),
          inlineMathColor: getComputedStyle(
            document.querySelector('.cp-math-inline') as HTMLElement
          ).color,
          brokenDecoration: getComputedStyle(
            document.querySelector('a.cp-link-broken') as HTMLElement
          ).textDecorationStyle
        };
      });

      expect(themed.pageBg).not.toBe('');
      expect(themed.pageBackground).not.toBe('rgba(0, 0, 0, 0)');
      expect(themed.pageBackground).not.toBe(themed.codeBackground);
      expect(themed.tableBorder).not.toBe('');
      expect(themed.mathKey).not.toBe(styles.mathKey);
      expect(themed.mermaidKey).not.toBe(styles.mermaidKey);
      expect(themed.inlineMathColor).not.toBe('');
      expect(themed.brokenDecoration).toBe('wavy');
      expect(readFileSync(join(fixture.appDir, 'Welcome.md'), 'utf8')).toBe(originalNote);
      expect(readdirSync(fixture.appDir).sort()).toEqual([
        'Second.md',
        'Welcome.md',
        'cartapacio.toml'
      ]);
    } finally {
      await app.close();
      fixture.cleanup();
    }
  });

  test('keeps narrow-window layout, Contents overlay, and Read width usable without clipping', async () => {
    const fixture = createRichFixture();
    const app = await launchFixture(fixture.appDir);
    try {
      const page = await app.firstWindow({ timeout: 30000 });
      await page.waitForLoadState('domcontentloaded');
      await expect(page.getByRole('document', { name: 'Page content' })).toBeVisible();
      await expect(page.locator('.cp-contents')).toBeVisible();

      const initialWidth = await page.evaluate(() => window.innerWidth);
      expect(initialWidth).toBeGreaterThanOrEqual(1024);

      await app.evaluate(({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows()[0];
        window?.setMinimumSize(400, 400);
        window?.setSize(800, 760);
      });
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(820);
      const medium = await page.evaluate(() => {
        const contents = document.querySelector('.cp-contents') as HTMLElement;
        const sidebar = document.querySelector('.cp-sidebar') as HTMLElement;
        return {
          contentsPosition: getComputedStyle(contents).position,
          sidebarPosition: getComputedStyle(sidebar).position,
          readWidth: (
            document.querySelector('.cp-read-view') as HTMLElement
          ).getBoundingClientRect().width,
          contentWidth: (
            document.querySelector('.cp-content') as HTMLElement
          ).getBoundingClientRect().width,
          horizontalOverflow: document.documentElement.scrollWidth - window.innerWidth
        };
      });
      expect(medium.contentsPosition).toBe('fixed');
      expect(medium.sidebarPosition).not.toBe('fixed');
      expect(medium.readWidth).toBeLessThanOrEqual(medium.contentWidth + 1);
      expect(medium.horizontalOverflow).toBeLessThanOrEqual(1);

      await page.setViewportSize({ width: 700, height: 760 });
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(720);
      const compact = await page.evaluate(() => {
        const contents = document.querySelector('.cp-contents') as HTMLElement;
        const sidebar = document.querySelector('.cp-sidebar') as HTMLElement;
        const workspace = getComputedStyle(document.querySelector('.cp-workspace') as HTMLElement);
        const read = document.querySelector('.cp-read-view') as HTMLElement;
        return {
          contentsPosition: getComputedStyle(contents).position,
          sidebarPosition: getComputedStyle(sidebar).position,
          columns: workspace.gridTemplateColumns,
          readRight: read.getBoundingClientRect().right,
          viewportWidth: window.innerWidth,
          horizontalOverflow: document.documentElement.scrollWidth - window.innerWidth
        };
      });
      expect(compact.contentsPosition).toBe('fixed');
      expect(compact.sidebarPosition).toBe('fixed');
      expect(compact.columns.split(' ').length).toBe(1);
      expect(compact.readRight).toBeLessThanOrEqual(compact.viewportWidth + 1);
      expect(compact.horizontalOverflow).toBeLessThanOrEqual(1);
    } finally {
      await app.close();
      fixture.cleanup();
    }
  });

  test('keeps a readable constrained measure at wide widths and scrolls Contents independently without losing scroll position on click', async () => {
    const fixture = createLongFixture();
    const app = await launchFixture(fixture.appDir);
    try {
      const page = await app.firstWindow({ timeout: 30000 });
      await page.waitForLoadState('domcontentloaded');
      await expect(page.getByRole('document', { name: 'Page content' })).toBeVisible();
      await expect(page.locator('.cp-toc-entry')).toHaveCount(46);

      await page.setViewportSize({ width: 1600, height: 900 });
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1600);
      const wide = await page.evaluate(() => {
        const read = document.querySelector('.cp-read-view') as HTMLElement;
        const readRect = read.getBoundingClientRect();
        const viewportWidth = window.innerWidth;
        return {
          width: readRect.width,
          leftMargin: readRect.left,
          rightMargin: viewportWidth - readRect.right,
          viewportWidth
        };
      });
      expect(wide.viewportWidth).toBe(1600);
      expect(wide.width).toBeLessThanOrEqual(660);
      expect(wide.leftMargin).toBeGreaterThan(200);
      expect(wide.rightMargin).toBeGreaterThan(200);

      const scrolling = await page.evaluate(() => {
        const contents = document.querySelector('.cp-contents') as HTMLElement;
        const content = document.querySelector('.cp-content') as HTMLElement;
        contents.scrollTop = 140;
        const contentsScroll = contents.scrollTop;
        content.scrollTop = 700;
        const contentScroll = content.scrollTop;
        return {
          overflowY: getComputedStyle(contents).overflowY,
          contentsScrollable: contents.scrollHeight > contents.clientHeight,
          contentScrollable: content.scrollHeight > content.clientHeight,
          contentsScroll,
          contentScroll
        };
      });
      expect(scrolling.overflowY).toBe('auto');
      expect(scrolling.contentsScrollable).toBe(true);
      expect(scrolling.contentScrollable).toBe(true);
      expect(scrolling.contentsScroll).toBeGreaterThan(0);
      expect(scrolling.contentScroll).toBeGreaterThan(0);

      const point = await page.evaluate(() => {
        const content = document.querySelector('.cp-content') as HTMLElement;
        content.scrollTop = 700;
        const read = document.querySelector('.cp-read-view') as HTMLElement;
        const rect = read.getBoundingClientRect();
        const x = Math.max(rect.left + 20, Math.min(window.innerWidth - 20, rect.left + 80));
        const y = Math.max(80, Math.min(window.innerHeight - 80, rect.top + 180));
        const target = document.elementFromPoint(x, y);
        return { x, y, target: target?.tagName ?? '', before: content.scrollTop };
      });
      expect(point.target).not.toBe('');
      expect(point.before).toBeGreaterThan(0);
      await page.mouse.click(point.x, point.y);
      const afterClick = await page.evaluate(
        () => (document.querySelector('.cp-content') as HTMLElement).scrollTop
      );
      expect(Math.abs(afterClick - point.before)).toBeLessThanOrEqual(2);
    } finally {
      await app.close();
      fixture.cleanup();
    }
  });

  test('opens the About dialog with name, version, icon, focus, and Esc close', async () => {
    const fixture = createRichFixture();
    const app = await launchFixture(fixture.appDir);
    try {
      const page = await app.firstWindow({ timeout: 30000 });
      await page.waitForLoadState('domcontentloaded');
      await page.getByRole('button', { name: 'Main Menu' }).click({ force: true });
      await page.getByRole('menuitem', { name: 'About Cartapacio' }).click({ force: true });
      const dialog = page.getByRole('dialog', { name: 'About Cartapacio' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('heading', { name: 'Cartapacio', exact: true })).toBeVisible();
      await expect(dialog.getByText('Version 1.0.0')).toBeVisible();
      await expect(dialog.locator('img.cp-about-icon')).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: 'About Cartapacio' })).toHaveCount(0);
    } finally {
      await app.close();
      fixture.cleanup();
    }
  });

  test('adapts Read view width for wide tables and resets across views', async () => {
    const fixture = createWideTableFixture();
    const app = await launchFixture(fixture.appDir);
    try {
      const page = await app.firstWindow({ timeout: 30000 });
      await page.waitForLoadState('domcontentloaded');
      await expect(page.getByRole('document', { name: 'Page content' })).toBeVisible();
      await page.setViewportSize({ width: 1600, height: 900 });
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1600);
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document
                .querySelector('.cp-read-view')
                ?.classList.contains('cp-read-view--adaptive') ?? false
          )
        )
        .toBe(true);
      const wide = await page.evaluate(() => {
        const read = document.querySelector('.cp-read-view') as HTMLElement;
        const wrap = document.querySelector('.cp-table-wrap') as HTMLElement;
        return {
          readWidth: read.getBoundingClientRect().width,
          wrapScrollWidth: wrap.scrollWidth,
          wrapClientWidth: wrap.clientWidth,
          horizontalOverflow: document.documentElement.scrollWidth - window.innerWidth
        };
      });
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (document.querySelector('.cp-read-view') as HTMLElement).getBoundingClientRect().width
          )
        )
        .toBeGreaterThan(660);
      expect(wide.readWidth).toBeGreaterThan(660);
      expect(wide.wrapScrollWidth).toBeLessThanOrEqual(wide.wrapClientWidth + 1);
      expect(wide.horizontalOverflow).toBeLessThanOrEqual(1);

      await page.setViewportSize({ width: 700, height: 820 });
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(700);
      const narrow = await page.evaluate(() => {
        const read = document.querySelector('.cp-read-view') as HTMLElement;
        const wrap = document.querySelector('.cp-table-wrap') as HTMLElement;
        return {
          readWidth: read.getBoundingClientRect().width,
          viewportWidth: window.innerWidth,
          wrapScrollWidth: wrap.scrollWidth,
          wrapClientWidth: wrap.clientWidth,
          wrapOverflowX: getComputedStyle(wrap).overflowX,
          horizontalOverflow: document.documentElement.scrollWidth - window.innerWidth
        };
      });
      expect(narrow.readWidth).toBeLessThanOrEqual(narrow.viewportWidth + 1);
      expect(narrow.wrapOverflowX).toBe('auto');
      expect(narrow.wrapScrollWidth).toBeGreaterThan(narrow.wrapClientWidth);
      expect(narrow.horizontalOverflow).toBeLessThanOrEqual(1);

      await page.setViewportSize({ width: 1600, height: 900 });
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1600);
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document
                .querySelector('.cp-read-view')
                ?.classList.contains('cp-read-view--adaptive') ?? false
          )
        )
        .toBe(true);
      await page.getByRole('button', { name: 'Edit Page' }).click({ force: true });
      await expect(page.locator('.cm-content')).toBeVisible();
      await expect(page.locator('.cp-read-view')).toHaveCount(0);
      await page.getByRole('button', { name: 'Done Editing' }).click({ force: true });
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document
                .querySelector('.cp-read-view')
                ?.classList.contains('cp-read-view--adaptive') ?? false
          )
        )
        .toBe(true);
      await page.getByRole('button', { name: 'Resources', exact: true }).click({ force: true });
      await expect(page.locator('.cp-resources-view')).toBeVisible();
      await page.getByRole('button', { name: 'Resources', exact: true }).click({ force: true });
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document
                .querySelector('.cp-read-view')
                ?.classList.contains('cp-read-view--adaptive') ?? false
          )
        )
        .toBe(true);
      await page.getByRole('button', { name: 'Tasks', exact: true }).click({ force: true });
      await expect(page.getByRole('heading', { name: 'No Pending Tasks' })).toBeVisible();
      await page.getByRole('button', { name: 'Tasks', exact: true }).click({ force: true });
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document
                .querySelector('.cp-read-view')
                ?.classList.contains('cp-read-view--adaptive') ?? false
          )
        )
        .toBe(true);
    } finally {
      await app.close();
      fixture.cleanup();
    }
  });
});
