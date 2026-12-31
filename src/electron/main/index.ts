/**
 * Cartapacio Electron main entrypoint: single-instance lifecycle, window
 * creation/state, and close/flush handshake. Host adapters and full IPC routes
 * are wired by subsequent changes.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  protocol,
  shell,
  utilityProcess
} from 'electron';
import type { IpcRequest } from '../../core/model/ipc.js';
import { asRelPath } from '../../core/model/paths.js';
import type { WorkspaceId } from '../../core/model/types.js';
import { IpcRouter, requireObject, requireStringField } from './ipc/router.js';
import { lockdownBrowserWindow } from './security.js';
import { ElectronThemeProvider } from './adapters/appearance.js';
import { loadHostLocale } from './adapters/locale.js';
import { ElectronOpener } from './adapters/opener.js';
import {
  assetProtocolResponse,
  resolveAssetProtocolRequestAsync
} from './adapters/asset-protocol.js';
import { getPlatformCapabilities } from './adapters/platform-capabilities.js';
import { ElectronJobRunner } from './jobs/worker-runner.js';
import { NodePlatformPaths } from './adapters/platform-paths.js';
import { NodeFileWatcher } from './adapters/node-watcher.js';
import { NotebookService } from './notebook/service.js';
import { registerNotebookHandlers } from './notebook/handlers.js';
import { ProductivityService } from './productivity/service.js';
import { registerProductivityHandlers } from './productivity/handlers.js';
import { resolveColorTheme } from '../../core/storage/preferences.js';
import type { ColorThemeId } from '../../core/theme/themes.js';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'cartapacio-asset',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
  }
]);
import {
  loadAppState,
  serializeAppState,
  defaultAppState,
  type AppState
} from '../../core/storage/index.js';
import {
  CloseCoordinator,
  MacOpenFileQueue,
  OpenPathQueue,
  WindowStateTracker,
  parseOpenPathArg,
  resolveRendererUrl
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

function saveWindowState(windowState: { width: number; height: number; maximized: boolean }): void {
  try {
    const path = stateFile();
    const fresh = existsSync(path)
      ? loadAppState(readFileSync(path, 'utf8'), (root) => existsSync(root))
      : defaultAppState();
    const merged: AppState = {
      ...fresh,
      windowWidth: windowState.width,
      windowHeight: windowState.height,
      maximized: windowState.maximized
    };
    saveState(merged);
    currentState = merged;
  } catch {
    // ignore
  }
}

let mainWindow: BrowserWindow | null = null;
let rendererReady = false;
let allowClose = false;
let quitting = false;
let currentState = loadState();
const openQueue = new OpenPathQueue();
const macOpenFileQueue = new MacOpenFileQueue();
const closeCoordinator = new CloseCoordinator();
let stateTracker: WindowStateTracker;
const platformPaths = new NodePlatformPaths(
  process.platform === 'linux' ? {} : { userData: app.getPath('userData') }
);
let hostLocale = loadHostLocale({ env: process.env, cwd: process.cwd() });
const jobRunner = new ElectronJobRunner({
  workerScript: join(__dirname, 'worker.js'),
  mode: 'auto',
  forkUtility: (script) => utilityProcess.fork(script) as never
});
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
ipcRouter.register('app:get-platform-capabilities', {
  handler: () => ({ ...getPlatformCapabilities(), paths: platformPaths.paths })
});
ipcRouter.register('app:get-locale', {
  handler: () => ({
    locale: hostLocale.locale,
    catalog: hostLocale.catalog,
    directory: hostLocale.directory,
    preferred: hostLocale.preferred
  })
});
let openerSweepTimer: ReturnType<typeof setInterval> | null = null;
const opener = new ElectronOpener({
  workspaceFor: (workspace) => {
    const record = ipcRouter.registry.get(workspace);
    if (!record) return null;
    return {
      kind: record.kind ?? (record.root.toLowerCase().endsWith('.zip') ? 'archive' : 'folder'),
      root: record.root,
      storage: record.storage
    };
  },
  openExternal: async (url) => {
    await shell.openExternal(url);
  },
  openPath: async (absolute) => shell.openPath(absolute)
});
ipcRouter.register('opener:open-external', {
  validate: (payload) => requireStringField(payload, 'url'),
  handler: async (payload) => {
    await opener.openExternal((payload as { url: string }).url);
    return { opened: true };
  }
});
ipcRouter.register('opener:open-asset', {
  authorizeWorkspace: true,
  validate: (payload) => requireStringField(payload, 'path'),
  handler: async (payload, context) => {
    const workspaceId = context.workspaceId as WorkspaceId;
    await opener.openNotebookAsset(workspaceId, asRelPath((payload as { path: string }).path));
    return { opened: true };
  }
});
ipcRouter.register('opener:open-resources-directory', {
  authorizeWorkspace: true,
  validate: (payload) => requireStringField(payload, 'basePath'),
  handler: async (payload, context) => {
    const workspaceId = context.workspaceId as WorkspaceId;
    await opener.openNotebookResourcesDirectory(
      workspaceId,
      asRelPath((payload as { basePath: string }).basePath)
    );
    return { opened: true };
  }
});

const watcher = new NodeFileWatcher();
const notebookService = new NotebookService({
  registry: ipcRouter.registry,
  paths: platformPaths,
  jobRunner,
  watcher,
  onWorkspaceDisposed: (workspaceId) => opener.cleanupWorkspace(workspaceId),
  emit: (type, data, requestId, workspaceId) => {
    const event: { type: string; data?: unknown; requestId?: string; workspaceId?: string } = {
      type
    };
    if (data !== undefined) event.data = data;
    if (requestId !== undefined) event.requestId = requestId;
    if (workspaceId !== undefined) event.workspaceId = workspaceId;
    if (mainWindow && !mainWindow.isDestroyed())
      mainWindow.webContents.send('cartapacio:event', event);
  }
});
const productivityService = new ProductivityService(platformPaths, notebookService);
registerProductivityHandlers(ipcRouter, notebookService, productivityService);
registerNotebookHandlers(ipcRouter, notebookService, {
  chooseResourceFiles: async () => {
    const options = {
      title: hostLocale.i18n.t('Add Resources'),
      properties: ['openFile', 'multiSelections'] as ('openFile' | 'multiSelections')[]
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled) return [];
    return result.filePaths.map((path) => ({
      name: basename(path),
      bytes: new Uint8Array(readFileSync(path))
    }));
  }
});
ipcRouter.register('notebook:open-dialog', {
  handler: async (payload) => {
    const kind = (payload as { kind?: string } | undefined)?.kind === 'zip' ? 'zip' : 'folder';
    if (kind === 'zip') {
      const options = {
        title: hostLocale.i18n.t('Open Notebook'),
        buttonLabel: hostLocale.i18n.t('Open'),
        properties: ['openFile'] as 'openFile'[],
        filters: [{ name: hostLocale.i18n.t('ZIP Notebooks'), extensions: ['zip'] }]
      };
      const result = mainWindow
        ? await dialog.showOpenDialog(mainWindow, options)
        : await dialog.showOpenDialog(options);
      const selected = result.filePaths[0];
      if (result.canceled || !selected) return null;
      return notebookService.openNotebookPath(selected, 'open');
    }
    const options = {
      title: hostLocale.i18n.t('Open Notebook'),
      buttonLabel: hostLocale.i18n.t('Open'),
      properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[]
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    const selected = result.filePaths[0];
    if (result.canceled || !selected) return null;
    return notebookService.openNotebookPath(selected, 'open');
  }
});
ipcRouter.register('notebook:open-new-dialog', {
  handler: async (payload) => {
    const kind = (payload as { kind?: string } | undefined)?.kind === 'zip' ? 'zip' : 'folder';
    if (kind === 'zip') {
      const options = {
        title: hostLocale.i18n.t('New Notebook'),
        buttonLabel: hostLocale.i18n.t('Save'),
        defaultPath: 'Notebook.zip',
        filters: [{ name: hostLocale.i18n.t('ZIP Notebooks'), extensions: ['zip'] }]
      };
      const result = mainWindow
        ? await dialog.showSaveDialog(mainWindow, options)
        : await dialog.showSaveDialog(options);
      let selected = result.filePath;
      if (result.canceled || !selected) return null;
      if (!selected.toLowerCase().endsWith('.zip')) selected = `${selected}.zip`;
      return notebookService.openNotebookPath(selected, 'new');
    }
    const options = {
      title: hostLocale.i18n.t('New Notebook'),
      buttonLabel: hostLocale.i18n.t('Select'),
      properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[]
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    const selected = result.filePaths[0];
    if (result.canceled || !selected) return null;
    return notebookService.openNotebookPath(selected, 'new');
  }
});

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: currentState.windowWidth,
    height: currentState.windowHeight,
    minWidth: 1024,
    minHeight: 600,
    useContentSize: true,
    show: false,
    title: 'Cartapacio',
    autoHideMenuBar: process.platform !== 'darwin',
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
  const appUrl = resolveRendererUrl({
    devUrl: process.env.ELECTRON_RENDERER_URL,
    rendererHtmlPath: join(__dirname, '../renderer/index.html')
  });
  lockdownBrowserWindow(window, appUrl);
  window.webContents.on('did-fail-load', () => undefined);

  const onBounds = (): void => {
    if (!window.isDestroyed() && !window.isMaximized()) {
      const [width, height] = window.getContentSize();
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
      if (!window.isDestroyed()) window.destroy();
      if (quitting) app.quit();
    });
  });

  void window.loadURL(appUrl);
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
      saveWindowState(windowState);
    }
  );

  app.on('second-instance', (_event, argv) => {
    mainWindow?.show();
    mainWindow?.focus();
    const parsed = parseOpenPathArg(argv, process.cwd(), process.defaultApp === true);
    if (parsed.kind === 'ok') openQueue.submit(parsed.path);
    else if (parsed.kind === 'invalid') {
      mainWindow?.webContents.send('lifecycle:open-path-error', parsed.reason);
    }
  });

  ipcMain.on('app:renderer-ready', (event) => {
    rendererReady = true;
    openQueue.setReady(true);
    macOpenFileQueue.setReady(true);
    const parsed = parseOpenPathArg(process.argv, process.cwd(), process.defaultApp === true);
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

  macOpenFileQueue.setPathListener((path) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('lifecycle:open-path', path);
    }
  });
  macOpenFileQueue.setErrorListener((reason) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('lifecycle:open-path-error', reason);
    }
  });
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    macOpenFileQueue.handle(filePath);
  });

  app.whenReady().then(async () => {
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
    hostLocale = loadHostLocale({
      env: process.env,
      cwd: process.cwd(),
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      execPath: process.execPath,
      appLocale: app.getLocale(),
      preferredLanguages: app.getPreferredSystemLanguages()
    });
    jobRunner.setUtilityAvailable(true);
    const appearance = new ElectronThemeProvider({
      nativeTheme: nativeTheme as never,
      readTextScale: () => {
        try {
          const output = execFileSync(
            'gsettings',
            ['get', 'org.gnome.desktop.interface', 'text-scaling-factor'],
            { encoding: 'utf8', timeout: 1000 }
          );
          const value = Number.parseFloat(output.trim().replace(/^['"]|['"]$/gu, ''));
          return Number.isFinite(value) && value > 0.25 && value < 4 ? value : 1;
        } catch {
          return 1;
        }
      }
    });
    ipcRouter.register('app:get-appearance', { handler: () => appearance.get() });
    appearance.subscribe((value) => ipcRouter.emit('appearance:changed', value));
    await notebookService.init();
    opener.sweepStale();
    openerSweepTimer = setInterval(() => opener.sweepStale(), 60 * 60 * 1000);
    openerSweepTimer.unref?.();
    notebookService.setPreferencesListener((preferences) => {
      const theme = (resolveColorTheme(preferences.colorTheme) ?? 'automatic') as ColorThemeId;
      appearance.applyColorTheme(theme);
    });
    const storedPreferences = await notebookService.loadPreferences();
    appearance.applyColorTheme(
      (resolveColorTheme(storedPreferences.colorTheme) ?? 'automatic') as ColorThemeId
    );
    protocol.handle('cartapacio-asset', async (request) =>
      assetProtocolResponse(
        await resolveAssetProtocolRequestAsync(request.url, (workspaceId, rel) =>
          notebookService.readWorkspaceAsset(workspaceId, rel)
        )
      )
    );
    mainWindow = createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
    });
  });

  app.on('before-quit', () => {
    quitting = true;
    if (openerSweepTimer) {
      clearInterval(openerSweepTimer);
      openerSweepTimer = null;
    }
    opener.cleanupAll();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
