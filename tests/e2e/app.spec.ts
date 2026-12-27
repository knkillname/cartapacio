import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from 'playwright/test';

const ROOT = process.cwd();

interface Fixture {
  appDir: string;
  cleanup: () => void;
}

function createFixture(): Fixture {
  const base = mkdtempSync(join(tmpdir(), 'cartapacio-e2e-'));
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

# Welcome

Hello from **Cartapacio** E2E.

- [ ] Sample task

| Feature | State |
| :--- | ---: |
| Tables | Ready |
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
  return electron.launch({
    args: [ROOT, appDir, '--no-sandbox', '--disable-gpu'],
    env: {
      ...process.env,
      HOME: home,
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
      await page.waitForLoadState('domcontentloaded');
      const document = page.getByRole('document', { name: 'Page content' });
      await expect(document.getByRole('heading', { name: 'Welcome' })).toBeVisible();
      await expect(document.getByText('Hello from Cartapacio E2E.')).toBeVisible();
      await expect(page.getByText('Workspace is not authorized or not open')).toHaveCount(0);
      await expect(page.getByText('Sample task')).toBeVisible();
      expect(await page.title()).toBe('Cartapacio');
      expect(await app.evaluate(({ Menu }) => Menu.getApplicationMenu())).toBeNull();
      expect(await page.getByRole('table').count()).toBe(1);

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
});
