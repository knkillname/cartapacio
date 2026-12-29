#!/usr/bin/env node
/**
 * Black-box smoke for an installed Cartapacio Electron binary on Linux.
 * Starts the packaged executable with remote debugging enabled, attaches over
 * CDP to the renderer page, verifies the fixture Read view heading, and
 * shuts the app down cleanly.
 */

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright';

const [executable, notebookDir] = process.argv.slice(2);
if (!executable || !notebookDir) {
  console.error('Usage: rpm-smoke.mjs <executable> <notebook-directory>');
  process.exit(2);
}

const child = spawn(
  executable,
  ['--remote-debugging-port=0', '--disable-gpu', '--no-sandbox', notebookDir],
  {
    env: { ...process.env },
    stdio: ['ignore', 'pipe', 'pipe']
  }
);

let logs = '';
const debuggerUrl = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => {
    reject(new Error(`Packaged app did not expose a DevTools endpoint:\n${logs}`));
  }, 30000);
  const onData = (chunk) => {
    logs += chunk.toString();
    const match = /DevTools listening on (ws:\/\/\S+)/u.exec(logs);
    if (match?.[1]) {
      clearTimeout(timer);
      resolve(match[1]);
    }
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.once('exit', (code, signal) => {
    clearTimeout(timer);
    reject(new Error(`Packaged app exited before DevTools (${code ?? signal}):\n${logs}`));
  });
  child.once('error', (error) => {
    clearTimeout(timer);
    reject(error);
  });
});

let browser;
try {
  browser = await chromium.connectOverCDP(debuggerUrl);
  let pages = browser.contexts().flatMap((context) => context.pages());
  if (pages.length === 0) {
    const context = browser.contexts()[0];
    if (!context) throw new Error('No Electron browser context was exposed');
    pages = [await context.waitForEvent('page', { timeout: 15000 })];
  }
  let heading = '';
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    for (const page of pages) {
      const locator = page.locator('article[aria-label="Page content"] h1');
      if ((await locator.count()) > 0) {
        heading = ((await locator.first().textContent()) ?? '').trim();
        break;
      }
    }
    if (heading !== '') break;
    await new Promise((resolve) => setTimeout(resolve, 200));
    pages = browser.contexts().flatMap((context) => context.pages());
  }
  if (heading !== 'Welcome') {
    throw new Error(
      `Packaged app did not render the fixture Welcome heading (got ${JSON.stringify(heading)}):\n${logs}`
    );
  }
  console.log(`Rendered fixture heading: ${heading}`);
} finally {
  if (browser) await browser.close().catch(() => undefined);
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM');
    await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 5000))]);
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  }
}
