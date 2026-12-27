import { contextBridge, ipcRenderer } from 'electron';

/** Narrow lifecycle bridge available to the sandboxed renderer. */
contextBridge.exposeInMainWorld('cartapacio', {
  platform: process.platform,
  appReady: (): void => ipcRenderer.send('app:renderer-ready'),
  resolveClose: (allowed: boolean): void => ipcRenderer.send('lifecycle:resolve-close', allowed),
  onBeforeClose: (listener: () => void): (() => void) => {
    const handler = (): void => listener();
    ipcRenderer.on('lifecycle:before-close', handler);
    return () => ipcRenderer.removeListener('lifecycle:before-close', handler);
  },
  onOpenPath: (listener: (path: string) => void): (() => void) => {
    const handler = (_event: unknown, path: string): void => listener(path);
    ipcRenderer.on('lifecycle:open-path', handler);
    return () => ipcRenderer.removeListener('lifecycle:open-path', handler);
  },
  onOpenPathError: (listener: (reason: string) => void): (() => void) => {
    const handler = (_event: unknown, reason: string): void => listener(reason);
    ipcRenderer.on('lifecycle:open-path-error', handler);
    return () => ipcRenderer.removeListener('lifecycle:open-path-error', handler);
  }
});
