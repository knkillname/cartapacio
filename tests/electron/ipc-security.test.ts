import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { IpcEventType, IpcRequest } from '../../src/core/model/ipc.js';
import type { WorkspaceId } from '../../src/core/model/types.js';
import {
  IpcRouter,
  RouterError,
  WorkspaceRegistry,
  requireObject,
  requireStringField
} from '../../src/electron/main/ipc/router.js';
import {
  isAllowedNavigation,
  lockdownWindow,
  validateExternalUrl
} from '../../src/electron/main/security.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

function request(overrides: Partial<IpcRequest> = {}): IpcRequest {
  return {
    requestId: 'req-1',
    channel: 'debug:echo',
    payload: { value: 1 },
    ...overrides
  } as IpcRequest;
}

describe('IPC router and workspace authorization', () => {
  it('issues opaque workspace ids and resolves/removes them', () => {
    const registry = new WorkspaceRegistry();
    const record = registry.issue('/notebook', new MemoryStorageAdapter());
    expect(record.id).toBeTruthy();
    expect(registry.get(record.id)).toBe(record);
    expect(registry.get('missing')).toBeNull();
    expect(registry.ids()).toEqual([record.id]);
    expect(registry.remove(record.id)).toBe(true);
    expect(registry.get(record.id)).toBeNull();
  });

  it('validates payloads, authorizes workspaces, emits events, and returns correlated responses', async () => {
    const events: {
      type: IpcEventType;
      data?: unknown;
      requestId?: string;
      workspaceId?: WorkspaceId;
    }[] = [];
    const router = new IpcRouter({
      emit: (type, data, requestId, workspaceId) => {
        const event: {
          type: IpcEventType;
          data?: unknown;
          requestId?: string;
          workspaceId?: WorkspaceId;
        } = { type };
        if (data !== undefined) event.data = data;
        if (requestId !== undefined) event.requestId = requestId;
        if (workspaceId !== undefined) event.workspaceId = workspaceId;
        events.push(event);
      }
    });
    router.register('debug:echo', {
      validate: (payload) => requireStringField(payload, 'value'),
      handler: (payload) => payload
    });
    router.register('notebook:get-snapshot', {
      authorizeWorkspace: true,
      validate: requireObject,
      handler: (payload, context) => {
        context.emit('notebook:changed', { ok: true }, context.requestId);
        return { workspaceId: context.workspaceId, payload };
      }
    });
    router.register('pages:read', {
      authorizeWorkspace: true,
      handler: () => {
        throw new RouterError('not-found', 'Page not found', 'x.md');
      }
    });

    const invalid = await router.handle(request({ payload: { value: 2 } }));
    expect(invalid).toMatchObject({
      requestId: 'req-1',
      ok: false,
      error: { code: 'invalid-path' }
    });
    const unknown = await router.handle(request({ channel: 'nope' as never }));
    expect(unknown).toMatchObject({ ok: false, error: { code: 'unsupported' } });
    const unauthorized = await router.handle(
      request({ channel: 'notebook:get-snapshot', payload: {} })
    );
    expect(unauthorized).toMatchObject({ ok: false, error: { code: 'unauthorized' } });

    const record = router.registry.issue('/notebook', new MemoryStorageAdapter());
    const workspaceId: WorkspaceId = record.id;
    const success = await router.handle(
      request({ channel: 'notebook:get-snapshot', workspaceId, payload: {} })
    );
    expect(success).toMatchObject({
      requestId: 'req-1',
      ok: true,
      value: { workspaceId, payload: {} }
    });
    expect(events).toContainEqual({
      type: 'notebook:changed',
      data: { ok: true },
      requestId: 'req-1',
      workspaceId
    });
    const structured = await router.handle(request({ channel: 'pages:read', workspaceId }));
    expect(structured).toMatchObject({
      ok: false,
      error: { code: 'not-found', message: 'Page not found', path: 'x.md' }
    });
    expect(requireObject(null)).not.toBeNull();
    expect(requireObject({})).toBeNull();
  });

  it('tracks cancellation hooks and treats unknown/duplicate cancels safely', async () => {
    const router = new IpcRouter();
    let cancelled = false;
    router.register('search:cancel', {
      handler: (_payload, context) => {
        context.registerCancel(context.requestId, () => {
          cancelled = true;
        });
        return { started: context.requestId };
      }
    });
    const started = await router.handle(request({ channel: 'search:cancel', payload: {} }));
    expect(started.ok).toBe(true);
    expect(await router.cancel('req-1')).toBe(true);
    expect(cancelled).toBe(true);
    expect(await router.cancel('req-1')).toBe(false);
    expect(await router.cancel('unknown')).toBe(false);
  });
});

describe('Electron security policy helpers', () => {
  it('allows only http, https, and mailto external URLs', () => {
    expect(validateExternalUrl('https://example.com/a')).toMatchObject({
      ok: true,
      scheme: 'https'
    });
    expect(validateExternalUrl('http://example.com')).toMatchObject({ ok: true, scheme: 'http' });
    expect(validateExternalUrl('mailto:user@example.com')).toMatchObject({
      ok: true,
      scheme: 'mailto'
    });
    for (const bad of [
      '',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'data:text/html,x',
      'custom://x',
      'https://example.com/\nnext',
      'https://example.com/a b',
      'https://user:pass@example.com',
      'mailto:'
    ]) {
      expect(validateExternalUrl(bad).ok, bad).toBe(false);
    }
  });

  it('allows only same-origin or same-file navigation', () => {
    expect(isAllowedNavigation('file:///app/index.html', 'file:///app/index.html')).toBe(true);
    expect(isAllowedNavigation('file:///etc/passwd', 'file:///app/index.html')).toBe(false);
    expect(isAllowedNavigation('http://localhost:5173/x', 'http://localhost:5173/')).toBe(true);
    expect(isAllowedNavigation('https://evil.example/', 'http://localhost:5173/')).toBe(false);
    expect(isAllowedNavigation('not a url', 'http://localhost:5173/')).toBe(false);
  });

  it('denies navigation, window-open, webview attach, and permissions', () => {
    const listeners = new Map<string, (...args: unknown[]) => void>();
    let windowOpenHandler: ((details: { url: string }) => { action: 'deny' }) | undefined;
    let permissionHandler: ((...args: unknown[]) => void) | undefined;
    let checkHandler: (() => boolean) | undefined;
    const fakeSession = {
      setPermissionRequestHandler: (handler: (...args: unknown[]) => void) => {
        permissionHandler = handler;
      },
      setPermissionCheckHandler: (handler: () => boolean) => {
        checkHandler = handler;
      }
    };
    const fakeWindow = {
      webContents: {
        on: (event: string, listener: (...args: unknown[]) => void) =>
          listeners.set(event, listener),
        setWindowOpenHandler: (handler: (details: { url: string }) => { action: 'deny' }) => {
          windowOpenHandler = handler;
        },
        session: fakeSession
      }
    };
    lockdownWindow(fakeWindow as never, 'http://localhost:5173/', fakeSession as never);
    let prevented = false;
    listeners.get('will-navigate')?.(
      {
        preventDefault: () => {
          prevented = true;
        }
      },
      'https://evil.example'
    );
    expect(prevented).toBe(true);
    prevented = false;
    listeners.get('will-navigate')?.(
      {
        preventDefault: () => {
          prevented = true;
        }
      },
      'http://localhost:5173/page'
    );
    expect(prevented).toBe(false);
    expect(windowOpenHandler?.({ url: 'https://example.com' })).toEqual({ action: 'deny' });
    let attached = false;
    listeners.get('will-attach-webview')?.({
      preventDefault: () => {
        attached = true;
      }
    });
    expect(attached).toBe(true);
    let granted = true;
    permissionHandler?.({}, 'media', (value: boolean) => {
      granted = value;
    });
    expect(granted).toBe(false);
    expect(checkHandler?.()).toBe(false);
  });

  it('enforces network denial except trusted dev origin and CSP lockdown directives', () => {
    const html = readFileSync(join(process.cwd(), 'src/renderer/index.html'), 'utf8');
    expect(html).toContain("default-src 'self'");
    expect(html).toContain("script-src 'self'");
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain('img-src');
    expect(html).toContain('cartapacio-asset:');
    expect(html).toContain("object-src 'none'");
    expect(html).toContain("base-uri 'none'");
    expect(html).toContain("form-action 'none'");

    const install = (allowedUrl: string) => {
      type RequestListener = (
        details: { url: string },
        callback: (response: { cancel: boolean }) => void
      ) => void;
      let listener: RequestListener | undefined;
      let filterUrls: string[] = [];
      const session = {
        webRequest: {
          onBeforeRequest: (filter: { urls: string[] }, callback: RequestListener) => {
            filterUrls = filter.urls;
            listener = callback;
          }
        },
        setPermissionRequestHandler: () => undefined,
        setPermissionCheckHandler: () => undefined
      };
      lockdownWindow(
        { webContents: { on: () => undefined, session } } as never,
        allowedUrl,
        session as never
      );
      const allowed = (url: string): boolean => {
        let cancelled = true;
        listener?.({ url }, (value) => {
          cancelled = value.cancel;
        });
        return !cancelled;
      };
      return { filterUrls, allowed };
    };

    const production = install('file:///app/index.html');
    expect(production.filterUrls).toEqual(
      expect.arrayContaining(['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'])
    );
    expect(production.allowed('https://example.com/x')).toBe(false);
    expect(production.allowed('http://localhost:5173/')).toBe(false);
    expect(production.allowed('wss://example.com/socket')).toBe(false);

    const development = install('http://localhost:5173/');
    expect(development.allowed('http://localhost:5173/src/main.ts')).toBe(true);
    expect(development.allowed('https://example.com/x')).toBe(false);
    expect(development.allowed('ws://localhost:5173/ws')).toBe(false);
  });
});
