import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC_CHANNELS,
  type CartapacioBridge,
  type IpcChannel,
  type IpcEvent,
  type IpcRequest,
  type IpcResponse
} from '../../core/model/ipc.js';
import type { WorkspaceId } from '../../core/model/types.js';

const allowedChannels = new Set<string>(IPC_CHANNELS);
let counter = 0;

function nextRequestId(): string {
  counter += 1;
  return `req-${Date.now()}-${counter}`;
}

async function request<T = unknown>(
  channel: IpcChannel,
  payload?: unknown,
  workspaceId?: WorkspaceId
): Promise<T> {
  if (!allowedChannels.has(channel)) {
    throw new Error(`Unsupported IPC channel: ${channel}`);
  }
  const envelope: IpcRequest = {
    requestId: nextRequestId(),
    channel,
    payload
  };
  if (workspaceId !== undefined) envelope.workspaceId = workspaceId;
  const response = (await ipcRenderer.invoke('cartapacio:invoke', envelope)) as IpcResponse;
  if (!response.ok) {
    const error = new Error(response.error.message) as Error & {
      code?: string;
      path?: string;
      pathProblem?: unknown;
    };
    error.code = response.error.code;
    if (response.error.path !== undefined) error.path = response.error.path;
    if (response.error.pathProblem !== undefined) error.pathProblem = response.error.pathProblem;
    throw error;
  }
  return response.value as T;
}

const bridge: CartapacioBridge = {
  platform: process.platform,
  appReady: (): void => ipcRenderer.send('app:renderer-ready'),
  request,
  cancel: (requestId: string): Promise<boolean> =>
    ipcRenderer.invoke('cartapacio:cancel', requestId) as Promise<boolean>,
  onEvent: (listener: (event: IpcEvent) => void): (() => void) => {
    const handler = (_event: unknown, event: IpcEvent): void => listener(event);
    ipcRenderer.on('cartapacio:event', handler);
    return () => ipcRenderer.removeListener('cartapacio:event', handler);
  },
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
};

contextBridge.exposeInMainWorld('cartapacio', bridge);
