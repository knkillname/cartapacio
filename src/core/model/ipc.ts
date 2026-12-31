/** Shared IPC envelopes, channel names, and typed bridge contracts. */

import type { CoreError } from './types.js';
import type { WorkspaceId } from './types.js';

/** All main-process IPC invoke channels. */
export const IPC_CHANNELS = [
  'app:get-info',
  'app:get-appearance',
  'app:get-platform-capabilities',
  'app:get-locale',
  'app:get-toc-open',
  'app:set-toc-open',
  'notebook:open-dialog',
  'notebook:open-new-dialog',
  'notebook:open-path',
  'notebook:list-recent',
  'notebook:get-snapshot',
  'notebook:refresh',
  'notebook:close',
  'pages:read',
  'pages:save',
  'pages:create-untitled',
  'pages:create-named',
  'pages:rename',
  'pages:move',
  'pages:delete',
  'pages:restore-deleted',
  'pages:properties',
  'pages:save-tags',
  'links:classify',
  'search:start',
  'search:cancel',
  'tasks:collect',
  'tasks:complete',
  'config:load',
  'config:update',
  'preferences:load',
  'preferences:save',
  'journal:open',
  'journal:calendar',
  'productivity:overview',
  'productivity:capture',
  'productivity:clarify',
  'productivity:complete-action',
  'productivity:set-project-status',
  'productivity:add-action',
  'productivity:save-layout',
  'productivity:undo-capture',
  'productivity:undo-remove',
  'productivity:review-load',
  'productivity:review-save',
  'resources:list',
  'resources:add',
  'resources:rename',
  'resources:delete',
  'resources:restore-deleted',
  'trash:list',
  'trash:restore',
  'trash:delete',
  'trash:empty',
  'recovery:list',
  'recovery:capture',
  'recovery:discard',
  'opener:open-external',
  'opener:open-asset',
  'opener:open-resources-directory',
  'debug:echo'
] as const;

/** One allowed IPC invoke channel name. */
export type IpcChannel = (typeof IPC_CHANNELS)[number];

/** Allowed main-to-renderer event types. */
export const IPC_EVENTS = [
  'appearance:changed',
  'notebook:changed',
  'search:batch',
  'search:done',
  'tasks:batch',
  'lifecycle:before-close',
  'lifecycle:open-path',
  'lifecycle:open-path-error',
  'toast:error'
] as const;

/** One allowed event type. */
export type IpcEventType = (typeof IPC_EVENTS)[number];

/** Request envelope sent from renderer to main. */
export interface IpcRequest {
  /** Documented `requestId` property value. */
  requestId: string;
  /** Documented `channel` property value. */
  channel: IpcChannel;
  /** Documented `workspaceId` property value. */
  workspaceId?: WorkspaceId;
  /** Documented `payload` property value. */
  payload?: unknown;
}

/** Successful response envelope. */
export interface IpcSuccessResponse {
  /** Documented `requestId` property value. */
  requestId: string;
  /** Documented `ok` property value. */
  ok: true;
  /** Documented `value` property value. */
  value: unknown;
}

/** Failed response envelope. */
export interface IpcFailureResponse {
  /** Documented `requestId` property value. */
  requestId: string;
  /** Documented `ok` property value. */
  ok: false;
  /** Documented `error` property value. */
  error: CoreError;
}

/** Response envelope returned by the main IPC router. */
export type IpcResponse = IpcSuccessResponse | IpcFailureResponse;

/** Event envelope sent from main to renderer. */
export interface IpcEvent {
  /** Documented `type` property value. */
  type: IpcEventType;
  /** Documented `requestId` property value. */
  requestId?: string;
  /** Documented `workspaceId` property value. */
  workspaceId?: WorkspaceId;
  /** Documented `data` property value. */
  data?: unknown;
}

/** Typed bridge exposed as `window.cartapacio` in the renderer. */
export interface CartapacioBridge {
  /** Documented `platform` property value. */
  readonly platform: string;
  /** Documented `appReady` operation. */
  appReady(): void;
  /** Documented `request` operation. */
  request<T = unknown>(
    channel: IpcChannel,
    payload?: unknown,
    workspaceId?: WorkspaceId
  ): Promise<T>;
  /** Documented `cancel` operation. */
  cancel(requestId: string): Promise<boolean>;
  /** Documented `onEvent` operation. */
  onEvent(listener: (event: IpcEvent) => void): () => void;
  /** Documented `resolveClose` operation. */
  resolveClose(allowed: boolean): void;
  /** Documented `onBeforeClose` operation. */
  onBeforeClose(listener: () => void): () => void;
  /** Documented `onOpenPath` operation. */
  onOpenPath(listener: (path: string) => void): () => void;
  /** Documented `onOpenPathError` operation. */
  onOpenPathError(listener: (reason: string) => void): () => void;
}
