#!/usr/bin/env node
/**
 * Dependency-free black-box smoke for a packaged Cartapacio Electron binary.
 * Starts the executable with remote debugging enabled, attaches over the Chrome
 * DevTools Protocol using Node's built-in WebSocket client, verifies the fixture
 * Read view heading, and shuts the app down cleanly on Linux or macOS.
 */

import { spawn } from 'node:child_process';
import { once } from 'node:events';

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

const child = spawn(
  executable,
  ['--remote-debugging-port=0', '--disable-gpu', '--no-sandbox', notebookDir],
  {
    env: { ...process.env },
    stdio: ['ignore', 'pipe', 'pipe']
  }
);

let logs = '';
const debuggerUrl = await new Promise<string>((resolve, reject) => {
  const timer = setTimeout(() => {
    reject(new Error(`Packaged app did not expose a DevTools endpoint:\n${logs}`));
  }, 30000);
  const onData = (chunk: Buffer | string): void => {
    logs += chunk.toString();
    const match = /DevTools listening on (ws:\/\/\S+)/u.exec(logs);
    if (match?.[1]) {
      clearTimeout(timer);
      resolve(match[1]);
    }
  };
  child.stdout?.on('data', onData);
  child.stderr?.on('data', onData);
  child.once('exit', (code, signal) => {
    clearTimeout(timer);
    reject(new Error(`Packaged app exited before DevTools (${code ?? signal}):\n${logs}`));
  });
  child.once('error', (error) => {
    clearTimeout(timer);
    reject(error);
  });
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
    child.kill('SIGTERM');
    await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 5000))]);
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  }
}
