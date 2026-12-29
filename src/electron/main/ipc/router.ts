/**
 * Main-process IPC router with payload validation, workspace authorization,
 * requestId correlation, cancellation, and structured error responses.
 */

import { randomUUID } from 'node:crypto';
import type { IpcChannel, IpcEventType, IpcRequest, IpcResponse } from '../../../core/model/ipc.js';
import type { CoreError, CoreErrorCode, WorkspaceId } from '../../../core/model/types.js';
import type { PathProblem } from '../../../core/model/paths.js';
import { NotebookError } from '../../../core/notebook/types.js';
import type { StorageAdapter } from '../../../core/ports/storage.js';

/** Registered workspace root and storage handle. */
export interface WorkspaceRecord {
  id: WorkspaceId;
  root: string;
  storage: StorageAdapter;
  kind?: 'folder' | 'archive';
}

/** Registry issuing opaque workspace ids after trusted folder selection. */
export class WorkspaceRegistry {
  private readonly workspaces = new Map<string, WorkspaceRecord>();

  /** Register a workspace root/storage and return its opaque id. */
  issue(
    root: string,
    storage: StorageAdapter,
    kind: 'folder' | 'archive' = 'folder'
  ): WorkspaceRecord {
    const id = randomUUID() as WorkspaceId;
    const record = { id, root, storage, kind };
    this.workspaces.set(id, record);
    return record;
  }

  /** Look up an authorized workspace by id. */
  get(id: string | undefined): WorkspaceRecord | null {
    if (!id) return null;
    return this.workspaces.get(id) ?? null;
  }

  /** Remove a workspace when closing a notebook. */
  remove(id: string): boolean {
    return this.workspaces.delete(id);
  }

  /** List active workspace ids. */
  ids(): WorkspaceId[] {
    return [...this.workspaces.values()].map((record) => record.id);
  }
}

/** Validation result for a payload guard. */
export type ValidationResult = string | null;

/** Handler specification for one IPC channel. */
export interface IpcHandlerSpec<Input = unknown, Output = unknown> {
  validate?: (payload: unknown) => ValidationResult;
  authorizeWorkspace?: boolean;
  handler: (payload: Input, context: IpcContext) => Promise<Output> | Output;
  cancel?: (requestId: string) => void | Promise<void>;
}

/** Context passed to an authorized IPC handler. */
export interface IpcContext {
  requestId: string;
  channel: IpcChannel;
  workspace: WorkspaceRecord | null;
  workspaceId: WorkspaceId | null;
  emit: (type: IpcEventType, data?: unknown, requestId?: string) => void;
  registerCancel: (requestId: string, cancel: () => void | Promise<void>) => void;
}

/** Optional environment supplied to the router for tests/Electron wiring. */
export interface RouterOptions {
  registry?: WorkspaceRegistry;
  emit?: (
    type: IpcEventType,
    data?: unknown,
    requestId?: string,
    workspaceId?: WorkspaceId
  ) => void;
}

/** Main IPC router storing per-channel handlers. */
export class IpcRouter {
  private readonly specs = new Map<string, IpcHandlerSpec>();
  private readonly cancelHooks = new Map<string, () => void | Promise<void>>();
  readonly registry: WorkspaceRegistry;
  private readonly emitCallback: RouterOptions['emit'];

  constructor(options: RouterOptions = {}) {
    this.registry = options.registry ?? new WorkspaceRegistry();
    this.emitCallback = options.emit;
  }

  /** Register one channel handler; duplicate registrations replace intentionally. */
  register<Input, Output>(channel: IpcChannel, spec: IpcHandlerSpec<Input, Output>): void {
    this.specs.set(channel, spec as IpcHandlerSpec);
  }

  /** Handle one invoke request and always return a correlated response envelope. */
  async handle(request: IpcRequest, _senderId?: number): Promise<IpcResponse> {
    const requestId = request.requestId;
    if (!requestId) {
      return {
        requestId: '',
        ok: false,
        error: { code: 'unauthorized', message: 'Missing requestId' }
      };
    }
    const spec = this.specs.get(request.channel);
    if (!spec) {
      return fail(requestId, 'unsupported', `Unknown IPC channel: ${request.channel}`);
    }
    const payload = request.payload;
    if (spec.validate) {
      let validation: ValidationResult;
      try {
        validation = spec.validate(payload);
      } catch {
        validation = 'invalid payload';
      }
      if (validation !== null) {
        return fail(
          requestId,
          'invalid-path',
          `Invalid payload for ${request.channel}: ${validation}`
        );
      }
    }
    let workspace: WorkspaceRecord | null = null;
    if (spec.authorizeWorkspace) {
      workspace = this.registry.get(request.workspaceId);
      if (!workspace) {
        return fail(requestId, 'unauthorized', 'Workspace is not authorized or not open');
      }
    }
    let registeredCancel = false;
    const context: IpcContext = {
      requestId,
      channel: request.channel,
      workspace,
      workspaceId: workspace?.id ?? null,
      emit: (type, data, eventRequestId) => {
        this.emitCallback?.(type, data, eventRequestId, workspace?.id);
      },
      registerCancel: (id, cancel) => {
        registeredCancel = true;
        this.registerCancel(id, cancel);
      }
    };
    try {
      const value = await spec.handler(payload, context);
      if (!registeredCancel) this.cancelHooks.delete(requestId);
      return { requestId, ok: true, value };
    } catch (error) {
      this.cancelHooks.delete(requestId);
      if (error instanceof RouterError) {
        return fail(
          requestId,
          error.code,
          error.message,
          error.path,
          error.detail,
          error.pathProblem
        );
      }
      if (error instanceof NotebookError) {
        return fail(requestId, error.code, error.message, error.path, undefined, error.pathProblem);
      }
      return fail(
        requestId,
        'io',
        error instanceof Error ? error.message : 'Unexpected host error'
      );
    }
  }

  /** Register a cancellation callback associated with requestId. */
  registerCancel(requestId: string, cancel: () => void | Promise<void>): void {
    this.cancelHooks.set(requestId, cancel);
  }

  /** Cancel one active request; unknown ids return false. */
  async cancel(requestId: string): Promise<boolean> {
    const hook = this.cancelHooks.get(requestId);
    if (!hook) return false;
    this.cancelHooks.delete(requestId);
    try {
      await hook();
    } catch {
      // cancellation is best-effort; request remains cancellable state-wise
    }
    return true;
  }

  /** Emit an event through the configured host emitter. */
  emit(type: IpcEventType, data?: unknown, requestId?: string, workspaceId?: WorkspaceId): void {
    this.emitCallback?.(type, data, requestId, workspaceId);
  }
}

/** Structured error throwable from IPC handlers to control response code. */
export class RouterError extends Error {
  constructor(
    readonly code: CoreErrorCode,
    message: string,
    readonly path?: string,
    readonly detail?: string,
    readonly pathProblem?: PathProblem
  ) {
    super(message);
    this.name = 'RouterError';
  }
}

function fail(
  requestId: string,
  code: CoreErrorCode,
  message: string,
  path?: string,
  detail?: string,
  pathProblem?: PathProblem
): IpcResponse {
  const error: CoreError = { code, message };
  if (path !== undefined) error.path = path;
  if (detail !== undefined) error.detail = detail;
  if (pathProblem !== undefined) error.pathProblem = pathProblem;
  return { requestId, ok: false, error };
}

/** Validate that a payload is a non-null object. */
export function requireObject(payload: unknown): string | null {
  return payload !== null && typeof payload === 'object' && !Array.isArray(payload)
    ? null
    : 'payload must be an object';
}

/** Validate a required string property on a payload object. */
export function requireStringField(
  payload: unknown,
  field: string,
  allowEmpty = false
): string | null {
  const objectError = requireObject(payload);
  if (objectError) return objectError;
  const value = (payload as Record<string, unknown>)[field];
  if (typeof value !== 'string') return `${field} must be a string`;
  if (!allowEmpty && value === '') return `${field} must not be empty`;
  return null;
}
