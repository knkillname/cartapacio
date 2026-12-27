/**
 * Cartapacio Electron main entrypoint: single-instance lifecycle, window
 * creation/state, and close/flush handshake. Host adapters and full IPC routes
 * are wired by subsequent changes.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';
import type { IpcRequest } from '../../core/model/ipc.js';
import { IpcRouter, requireObject } from './ipc/router.js';
import { lockdownBrowserWindow } from './security.js';
import {
  loadAppState,
  serializeAppState,
  defaultAppState,
  type AppState
} from '../../core/storage/index.js';
import {
  CloseCoordinator,
  OpenPathQueue,
  WindowStateTracker,
  parseOpenPathArg
} from './lifecycle.js';

const APP_ID = 'io.github.cartapacio.Cartapacio';
const stateFile = (): string => {
  if (process.platform === 'linux') {
    const base = process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state');
    return join(base, 'cartapacio', 'state.conf');
  }
  return join(app.getPath('userData'), 'cartapacio-state', 'state.conf');
};

function loadState(): AppState {
  try {
    const path = stateFile();
    const contents = existsSync(path) ? readFileSync(path, 'utf8') : null;
    return loadAppState(contents, (root) => existsSync(root));
  } catch {
    return defaultAppState();
  }
}

function saveState(state: AppState): void {
  try {
    const path = stateFile();
    mkdirSync(dirname(path), { recursive: true });
    const temporary = `${path}.tmp`;
    writeFileSync(temporary, serializeAppState(state));
    renameSync(temporary, path);
  } catch {
    // State persistence is best-effort; a failed save must not crash the app.
  }
}

let mainWindow: BrowserWindow | null = null;
let rendererReady = false;
let allowClose = false;
let quitting = false;
let currentState = loadState();
const openQueue = new OpenPathQueue();
const closeCoordinator = new CloseCoordinator();
let stateTracker: WindowStateTracker;
const ipcRouter = new IpcRouter({
  emit: (type, data, requestId, workspaceId) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const event: { type: string; data?: unknown; requestId?: string; workspaceId?: string } = {
        type
      };
      if (data !== undefined) event.data = data;
      if (requestId !== undefined) event.requestId = requestId;
      if (workspaceId !== undefined) event.workspaceId = workspaceId;
      mainWindow.webContents.send('cartapacio:event', event);
    }
  }
});

ipcRouter.register('app:get-info', {
  handler: () => ({
    name: 'Cartapacio',
    version: app.getVersion(),
    platform: process.platform,
    appId: APP_ID
  })
});
ipcRouter.register('debug:echo', {
  validate: requireObject,
  handler: (payload) => payload
});

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: currentState.windowWidth,
    height: currentState.windowHeight,
    minWidth: 1024,
    minHeight: 600,
    show: false,
    title: 'Cartapacio',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true
    }
  });
  if (currentState.maximized) window.maximize();
  window.once('ready-to-show', () => window.show());
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  const appUrl = devUrl ?? `file://${join(__dirname, '../renderer/index.html')}`;
  lockdownBrowserWindow(window, appUrl);
  window.webContents.on('did-fail-load', () => undefined);

  const onBounds = (): void => {
    if (!window.isDestroyed() && !window.isMaximized()) {
      const [width, height] = window.getSize();
      stateTracker.update({ width: width ?? 1024, height: height ?? 680 }, false);
    }
  };
  window.on('resize', onBounds);
  window.on('maximize', () => stateTracker.update(window.getBounds(), true));
  window.on('unmaximize', onBounds);

  window.on('close', (event) => {
    if (allowClose) return;
    event.preventDefault();
    if (quitting && !rendererReady) {
      allowClose = true;
      window.destroy();
      return;
    }
    if (closeCoordinator.isWaiting()) return;
    const request = closeCoordinator.requestClose(quitting, () => {
      if (!rendererReady || window.isDestroyed()) {
        closeCoordinator.resolveClose(true);
        return;
      }
      window.webContents.send('lifecycle:before-close');
    });
    void request.then((allowed) => {
      if (!allowed) {
        quitting = false;
        return;
      }
      allowClose = true;
      stateTracker.flush();
      currentState = { ...currentState, ...stateTracker.get() };
      saveState(currentState);
      if (!window.isDestroyed()) window.destroy();
      if (quitting) app.quit();
    });
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'));
  }
  return window;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setName('cartapacio');
  app.setAppUserModelId(APP_ID);
  stateTracker = new WindowStateTracker(
    {
      width: currentState.windowWidth,
      height: currentState.windowHeight,
      maximized: currentState.maximized
    },
    (windowState) => {
      currentState = {
        ...currentState,
        windowWidth: windowState.width,
        windowHeight: windowState.height,
        maximized: windowState.maximized
      };
      saveState(currentState);
    }
  );

  app.on('second-instance', (_event, argv) => {
    mainWindow?.show();
    mainWindow?.focus();
    const parsed = parseOpenPathArg(argv);
    if (parsed.kind === 'ok') openQueue.submit(parsed.path);
    else if (parsed.kind === 'invalid') {
      mainWindow?.webContents.send('lifecycle:open-path-error', parsed.reason);
    }
  });

  ipcMain.on('app:renderer-ready', (event) => {
    rendererReady = true;
    openQueue.setReady(true);
    const parsed = parseOpenPathArg(process.argv);
    if (parsed.kind === 'ok') openQueue.submit(parsed.path);
    else if (parsed.kind === 'invalid') {
      event.sender.send('lifecycle:open-path-error', parsed.reason);
    }
  });

  ipcMain.on('lifecycle:resolve-close', (_event, allowed: boolean) => {
    closeCoordinator.resolveClose(allowed === true);
  });

  ipcMain.handle('cartapacio:invoke', (event, request: IpcRequest) =>
    ipcRouter.handle(request, event.sender.id)
  );
  ipcMain.handle('cartapacio:cancel', (_event, requestId: string) => ipcRouter.cancel(requestId));

  openQueue.setListener((path) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('lifecycle:open-path', path);
    }
  });

  app.whenReady().then(() => {
    mainWindow = createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
    });
  });

  app.on('before-quit', () => {
    quitting = true;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
