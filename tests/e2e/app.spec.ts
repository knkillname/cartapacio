import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from 'playwright/test';

const ROOT = process.cwd();

interface Fixture {
  appDir: string;
  cleanup: () => void;
}

function createFixture(githubMarkdown = true): Fixture {
  const base = mkdtempSync(join(tmpdir(), 'cartapacio-e2e-'));
  const appDir = join(base, 'app');
  mkdirSync(appDir, { recursive: true });
  const home = join(base, 'home');
  mkdirSync(join(home, '.config'), { recursive: true });
  writeFileSync(
    join(appDir, 'cartapacio.toml'),
    githubMarkdown
      ? 'initial_page = "Welcome.md"\n'
      : 'initial_page = "Welcome.md"\n[plugins]\ngithub-markdown = false\n'
  );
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

# Welcome

Hello from **Cartapacio** E2E.

- [ ] Sample task

| Feature | State |
| :--- | ---: |
| Tables | Ready |

~~Crossed out~~ and https://example.com and :smile:.

> [!TIP]
> **Alert body**

See note[^1].

[^1]: Footnote body.

<details open><summary>More</summary>Hidden content</details>

<mark onclick="window.__xss = 1">Marked</mark>
<script>window.__xss = 1</script>
`
  );
  return {
    appDir,
    cleanup: () => rmSync(base, { recursive: true, force: true })
  };
}

function createProductivityFixture(): Fixture {
  const base = mkdtempSync(join(tmpdir(), 'cartapacio-e2e-productivity-'));
  const appDir = join(base, 'app');
  mkdirSync(appDir, { recursive: true });
  const home = join(base, 'home');
  mkdirSync(join(home, '.config'), { recursive: true });
  writeFileSync(
    join(appDir, 'cartapacio.toml'),
    `initial_page = "Welcome.md"
[plugins]
productivity = true
[productivity]
inbox = "Productivity/Inbox.md"
actions = "Productivity/Actions.md"
waiting = "Productivity/Waiting.md"
someday = "Productivity/Someday.md"
projects_folder = "Projects"
`
  );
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

# Welcome

Productivity keyboard fixture.
`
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

test.describe('Cartapacio Electron shell', () => {
  test('launches sandboxed, renders a notebook page, toggles Read/Edit, and opens Preferences', async () => {
    const fixture = createFixture();
    const app = await launchFixture(fixture.appDir);
    try {
      const page = await app.firstWindow({ timeout: 30000 });
      const remoteRequests: string[] = [];
      page.on('request', (request) => {
        if (/^https?:/u.test(request.url())) remoteRequests.push(request.url());
      });
      await page.waitForLoadState('domcontentloaded');
      const document = page.getByRole('document', { name: 'Page content' });
      await expect(document.getByRole('heading', { name: 'Welcome' })).toBeVisible();
      await expect(document.getByText('Hello from Cartapacio E2E.')).toBeVisible();
      await expect(page.getByText('Workspace is not authorized or not open')).toHaveCount(0);
      await expect(page.getByText('Sample task')).toBeVisible();
      expect(await page.title()).toBe('Cartapacio');
      const applicationMenu = await app.evaluate(({ Menu }) => Menu.getApplicationMenu());
      if (process.platform === 'darwin') expect(applicationMenu).not.toBeNull();
      else expect(applicationMenu).toBeNull();
      expect(await page.getByRole('table').count()).toBe(1);

      await expect(document.locator('del.cp-strikethrough')).toHaveText('Crossed out');
      await expect(document.locator('a[href="https://example.com"]')).toBeVisible();
      await expect(document.locator('.cp-emoji[aria-label=":smile:"]')).toHaveText('😄');
      const alert = page.getByRole('note', { name: 'Tip' });
      await expect(alert).toBeVisible();
      await expect(alert).toContainText('Alert body');
      await expect(page.locator('section.cp-footnotes[aria-label="Footnotes"]')).toBeVisible();
      const footnote = page.getByRole('button', { name: 'Footnote 1', exact: true });
      await footnote.focus();
      await page.keyboard.press('Enter');
      await expect(document.locator('#footnote-1')).toBeFocused();
      const backref = page.getByRole('button', { name: 'Back to footnote 1', exact: true });
      await backref.focus();
      await page.keyboard.press('Enter');
      await expect(footnote).toBeFocused();
      const details = document.locator('details.cp-safe-html--details');
      await expect(details).toHaveAttribute('open', '');
      await expect(details.locator('summary')).toHaveText('More');
      await expect(details).toContainText('Hidden content');
      await expect(document.locator('mark')).toHaveText('Marked');
      expect(await document.locator('mark').getAttribute('onclick')).toBeNull();
      expect(await document.locator('script').count()).toBe(0);
      expect(
        await page.evaluate(() => (window as unknown as { __xss?: unknown }).__xss)
      ).toBeUndefined();
      expect(remoteRequests).toEqual([]);

      const security = await page.evaluate(() => ({
        bridge: typeof (window as unknown as { cartapacio?: { request?: unknown } }).cartapacio
          ?.request,
        requireType: typeof (window as unknown as { require?: unknown }).require,
        processType: typeof (window as unknown as { process?: unknown }).process
      }));
      expect(security).toEqual({
        bridge: 'function',
        requireType: 'undefined',
        processType: 'undefined'
      });

      const width = await page.evaluate(() => window.innerWidth);
      expect(width).toBeGreaterThanOrEqual(1024);

      const content = page.locator('main[role="main"]');
      const collapsedSidebarWidth = (await content.boundingBox())?.width ?? 0;
      await page.getByRole('button', { name: 'Sidebar' }).click({ force: true });
      await expect(page.getByRole('navigation', { name: 'Notebook' })).toBeHidden();
      const expandedContent = await content.boundingBox();
      expect(expandedContent?.x ?? width).toBeLessThanOrEqual(1);
      expect(expandedContent?.width ?? 0).toBeGreaterThan(collapsedSidebarWidth + 200);
      await page.getByRole('button', { name: 'Sidebar' }).click({ force: true });
      await expect(page.getByRole('navigation', { name: 'Notebook' })).toBeVisible();

      await page.getByRole('button', { name: 'Edit Page' }).click({ force: true });
      await expect(page.locator('.cm-content')).toBeVisible();
      await expect(page.locator('.cm-content')).toContainText('Hello from **Cartapacio** E2E.');
      await page.getByRole('button', { name: 'Done Editing' }).click({ force: true });
      await expect(document.getByRole('heading', { name: 'Welcome' })).toBeVisible();

      await page.getByRole('button', { name: 'Page Menu' }).click({ force: true });
      const menu = page.getByRole('menu', { name: 'Page Menu' });
      await expect(menu).toBeVisible();
      const menuBox = await menu.boundingBox();
      const viewport = page.viewportSize() ?? { width, height: 680 };
      expect(menuBox).not.toBeNull();
      expect((menuBox?.x ?? 0) + (menuBox?.width ?? 0)).toBeLessThanOrEqual(viewport.width + 1);
      expect(menuBox?.x ?? 0).toBeGreaterThanOrEqual(0);
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: 'Main Menu' }).click({ force: true });
      await page.getByRole('menuitem', { name: 'Preferences' }).click({ force: true });
      await expect(page.getByRole('dialog', { name: 'Preferences' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: 'Preferences' })).toHaveCount(0);
    } finally {
      await app.close();
      fixture.cleanup();
    }
  });

  test('captures, clarifies, navigates, and opens settings with the keyboard only', async () => {
    const fixture = createProductivityFixture();
    const app = await launchFixture(fixture.appDir);
    try {
      const page = await app.firstWindow({ timeout: 30000 });
      await page.waitForLoadState('domcontentloaded');
      const productivityButton = page
        .getByRole('button', { name: 'Productivity', exact: true })
        .first();
      await productivityButton.focus();
      await page.keyboard.press('Enter');
      const capture = page.getByRole('textbox', { name: 'Quick Capture' });
      await expect(capture).toBeFocused();
      await page.keyboard.type('Keyboard idea');
      await page.keyboard.press('Enter');
      await expect(page.getByText('Idea captured')).toBeVisible();
      await expect(capture).toBeFocused();
      expect(readFileSync(join(fixture.appDir, 'Productivity/Inbox.md'), 'utf8')).toContain(
        '- Keyboard idea'
      );

      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Capture', exact: true })).toBeFocused();
      await page.keyboard.press('Tab');
      const layoutSettings = page.getByRole('button', { name: 'Layout Settings' });
      await expect(layoutSettings).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog', { name: 'Productivity Layout' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: 'Productivity Layout' })).toHaveCount(0);
      await expect(layoutSettings).toBeFocused();

      const inbox = page.getByRole('button', { name: 'Inbox', exact: true });
      await inbox.focus();
      await page.keyboard.press('Space');
      await expect(page.getByLabel('Item')).toHaveValue('Keyboard idea');
      const nextAction = page.getByRole('button', { name: 'Next Action', exact: true });
      await nextAction.focus();
      await page.keyboard.press('Space');
      const saveNext = page.getByRole('button', { name: 'Save Next Action' });
      await saveNext.focus();
      await page.keyboard.press('Space');
      await expect(page.getByText('Inbox Is Empty')).toBeVisible();
      expect(readFileSync(join(fixture.appDir, 'Productivity/Actions.md'), 'utf8')).toContain(
        '- [ ] Keyboard idea'
      );

      const review = page.getByRole('button', { name: 'Review', exact: true });
      await review.focus();
      await page.keyboard.press('Space');
      const startReview = page.getByRole('button', { name: 'Start Review' });
      await startReview.focus();
      await page.keyboard.press('Space');
      await expect(page.getByText('0 of 6 sections reviewed')).toBeVisible();
    } finally {
      await app.close();
      fixture.cleanup();
    }
  });

  test('keeps GitHub Markdown syntax as literal fallback when the plugin is disabled for the notebook', async () => {
    const fixture = createFixture(false);
    const app = await launchFixture(fixture.appDir);
    try {
      const page = await app.firstWindow({ timeout: 30000 });
      await page.waitForLoadState('domcontentloaded');
      const document = page.getByRole('document', { name: 'Page content' });
      await expect(document.getByRole('heading', { name: 'Welcome' })).toBeVisible();
      expect(await document.locator('del').count()).toBe(0);
      expect(await document.locator('aside.cp-alert').count()).toBe(0);
      expect(await document.locator('section.cp-footnotes').count()).toBe(0);
      expect(await document.locator('details').count()).toBe(0);
      expect(await document.locator('.cp-emoji').count()).toBe(0);
      await expect(document.locator('blockquote.cp-quote')).toContainText('[!TIP]');
      await expect(document.locator('blockquote.cp-quote')).toContainText('Alert body');
      const text = await document.textContent();
      expect(text).toContain('~~Crossed out~~');
      expect(text).toContain('https://example.com');
      expect(text).toContain(':smile:');
      expect(text).toContain('[^1]');
      expect(text).toContain('[^1]: Footnote body.');
      expect(text).toContain('<details open>');
      expect(await document.locator('script').count()).toBe(0);
      expect(
        await page.evaluate(() => (window as unknown as { __xss?: unknown }).__xss)
      ).toBeUndefined();
    } finally {
      await app.close();
      fixture.cleanup();
    }
  });
});
