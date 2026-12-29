#!/usr/bin/env node
/**
 * Dependency-free black-box smoke for a packaged Cartapacio Electron binary.
 * Starts the executable with remote debugging enabled, attaches over the Chrome
 * DevTools Protocol using Node's built-in WebSocket client, verifies the fixture
 * Read view heading, and shuts the app down cleanly on Linux or macOS.
 */

import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Minimal CDP response shape consumed by the smoke test. */
interface CdpResponse {
  id?: unknown;
  error?: { message?: unknown };
  result?: Record<string, unknown>;
}

/** Typed Chrome DevTools Protocol client used by the smoke test. */
interface CdpClient {
  send(
    method: string,
    params?: Record<string, unknown>,
    sessionId?: string
  ): Promise<Record<string, unknown>>;
  close(): void;
}

const [executable, notebookDir] = process.argv.slice(2);
if (!executable || !notebookDir) {
  console.error('Usage: packaged-app-smoke.ts <executable> <notebook-directory>');
  process.exit(2);
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

const debugPort = await freePort();
const profileDir = mkdtempSync(join(tmpdir(), 'cartapacio-smoke-profile-'));
const child = spawn(
  executable,
  [
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${debugPort}`,
    '--enable-logging=stderr',
    '--disable-gpu',
    '--no-sandbox',
    notebookDir
  ],
  {
    env: { ...process.env, ELECTRON_ENABLE_LOGGING: '1' },
    stdio: ['ignore', 'pipe', 'pipe']
  }
);

let logs = '';
child.stdout?.on('data', (chunk: Buffer | string) => {
  logs += chunk.toString();
});
child.stderr?.on('data', (chunk: Buffer | string) => {
  logs += chunk.toString();
});

const debuggerUrl = await new Promise<string>((resolve, reject) => {
  let settled = false;
  const finish = (action: () => void): void => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    action();
  };
  const timer = setTimeout(() => {
    finish(() => reject(new Error(`Packaged app did not expose a DevTools endpoint:\n${logs}`)));
  }, 30000);
  child.once('exit', (code, signal) => {
    finish(() =>
      reject(new Error(`Packaged app exited before DevTools (${code ?? signal}):\n${logs}`))
    );
  });
  child.once('error', (error) => finish(() => reject(error)));
  const poll = async (): Promise<void> => {
    if (settled) return;
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
      if (response.ok) {
        const info = (await response.json()) as { webSocketDebuggerUrl?: unknown };
        if (typeof info.webSocketDebuggerUrl === 'string') {
          finish(() => resolve(info.webSocketDebuggerUrl as string));
          return;
        }
      }
    } catch {
      // The DevTools endpoint is not ready yet; keep polling until the deadline.
    }
    if (!settled) setTimeout(() => void poll(), 200);
  };
  void poll();
});

function connectCdp(url: string): Promise<CdpClient> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const pending = new Map<
      number,
      {
        resolve: (value: Record<string, unknown>) => void;
        reject: (error: Error) => void;
        method: string;
      }
    >();
    let nextId = 1;
    socket.addEventListener('open', () => {
      resolve({
        send(method, params = {}, sessionId) {
          const id = nextId;
          nextId += 1;
          return new Promise((resolveCall, rejectCall) => {
            pending.set(id, { resolve: resolveCall, reject: rejectCall, method });
            const message: Record<string, unknown> = { id, method, params };
            if (sessionId) message.sessionId = sessionId;
            socket.send(JSON.stringify(message));
          });
        },
        close() {
          socket.close();
        }
      });
    });
    socket.addEventListener('message', (event) => {
      let message: CdpResponse;
      try {
        message = JSON.parse(String(event.data)) as CdpResponse;
      } catch {
        return;
      }
      if (typeof message.id !== 'number') return;
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      if (message.error) {
        const detail = message.error.message;
        entry.reject(new Error(`${entry.method}: ${String(detail ?? '')}`));
      } else entry.resolve(message.result ?? {});
    });
    socket.addEventListener('error', () => {
      for (const entry of pending.values()) entry.reject(new Error('DevTools socket error'));
      pending.clear();
      reject(new Error(`Could not connect to DevTools at ${url}`));
    });
  });
}

interface TargetInfo {
  type?: unknown;
  targetId?: unknown;
}

let cdp: CdpClient | undefined;
try {
  cdp = await connectCdp(debuggerUrl);
  let target: TargetInfo | undefined;
  const targetDeadline = Date.now() + 15000;
  while (!target && Date.now() < targetDeadline) {
    const response = await cdp.send('Target.getTargets');
    const targetInfos = Array.isArray(response.targetInfos) ? response.targetInfos : [];
    target = targetInfos.find(
      (info): info is TargetInfo =>
        typeof info === 'object' &&
        info !== null &&
        'type' in info &&
        (info as TargetInfo).type === 'page'
    );
    if (!target) await new Promise((resolve) => setTimeout(resolve, 150));
  }
  if (!target || typeof target.targetId !== 'string') {
    throw new Error(`No renderer page target was exposed:\n${logs}`);
  }
  const attached = await cdp.send('Target.attachToTarget', {
    targetId: target.targetId,
    flatten: true
  });
  const sessionId = typeof attached.sessionId === 'string' ? attached.sessionId : undefined;
  let heading = '';
  let details = '';
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const result = await cdp.send(
        'Runtime.evaluate',
        {
          expression:
            "(() => { const h = document.querySelector('article[aria-label=\"Page content\"] h1'); return { heading: h ? h.textContent.trim() : '', body: document.body ? document.body.innerText.slice(0, 300) : '' }; })()",
          returnByValue: true
        },
        sessionId
      );
      const remote = result.result;
      const value =
        typeof remote === 'object' && remote !== null && 'value' in remote
          ? (remote as { value?: unknown }).value
          : undefined;
      if (value && typeof value === 'object') {
        const record = value as Record<string, unknown>;
        heading = typeof record.heading === 'string' ? record.heading : '';
        details = typeof record.body === 'string' ? record.body : '';
        if (heading !== '') break;
      }
    } catch (error) {
      details = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (heading !== 'Welcome') {
    throw new Error(
      `Packaged app did not render the fixture Welcome heading (got ${JSON.stringify(heading)}; page text ${JSON.stringify(details)}):\n${logs}`
    );
  }
  console.log(`Rendered fixture heading: ${heading}`);
} finally {
  cdp?.close();
  if (child.exitCode === null && child.signalCode === null) {
    if (process.platform === 'win32' && child.pid) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
      await Promise.race([
        once(child, 'exit'),
        new Promise((resolve) => setTimeout(resolve, 5000))
      ]);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }
  }
  child.stdout?.destroy();
  child.stderr?.destroy();
  try {
    rmSync(profileDir, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup; Windows may briefly hold profile files after termination.
  }
}

process.exit(0);
