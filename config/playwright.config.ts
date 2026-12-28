/** Playwright Electron E2E configuration. */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'playwright/test';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export default defineConfig({
  testDir: resolve(projectRoot, 'tests/e2e'),
  outputDir: resolve(projectRoot, 'test-results'),
  timeout: 60000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 1,
  reporter: [
    ['list'],
    ['json', { outputFile: resolve(projectRoot, 'out/test-results/playwright.json') }]
  ],
  use: {
    trace: 'retain-on-failure'
  }
});
