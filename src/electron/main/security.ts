/** Electron security policy helpers for renderer windows and sessions. */

import type { BrowserWindow, Session } from 'electron';

/** Result of validating an external URL for the OS opener. */
export type ExternalUrlResult =
  { ok: true; url: string; scheme: 'http' | 'https' | 'mailto' } | { ok: false; reason: string };

/** Validate an external URL against the `{http, https, mailto}` allowlist. */
export function validateExternalUrl(raw: string): ExternalUrlResult {
  if (typeof raw !== 'string' || raw === '') return { ok: false, reason: 'empty url' };
  if (
    [...raw].some((char) => {
      const code = char.charCodeAt(0);
      return code <= 0x1f || code === 0x7f;
    })
  ) {
    return { ok: false, reason: 'control characters' };
  }
  if (/\s/u.test(raw)) return { ok: false, reason: 'whitespace in url' };
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, reason: 'invalid url' };
  }
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'http:' && protocol !== 'https:' && protocol !== 'mailto:') {
    return { ok: false, reason: 'unsupported scheme' };
  }
  if (protocol === 'mailto:') {
    if (parsed.pathname === '') return { ok: false, reason: 'empty mail address' };
    return { ok: true, url: raw, scheme: 'mailto' };
  }
  if (parsed.username !== '' || parsed.password !== '') {
    // Credentials in Markdown links are surprising and can hide destinations.
    return { ok: false, reason: 'embedded credentials' };
  }
  return { ok: true, url: raw, scheme: protocol === 'https:' ? 'https' : 'http' };
}

/** Decide whether top-level navigation should be allowed (initial app URL only). */
export function isAllowedNavigation(target: string, allowedAppUrl: string): boolean {
  try {
    const targetUrl = new URL(target);
    const appUrl = new URL(allowedAppUrl);
    if (appUrl.protocol === 'file:') {
      return targetUrl.protocol === 'file:' && targetUrl.pathname === appUrl.pathname;
    }
    return targetUrl.origin === appUrl.origin;
  } catch {
    return false;
  }
}

/** Minimal window shape used by lockdown for testability. */
export interface LockdownWindowLike {
  webContents: {
    on?: (event: string, listener: (...args: unknown[]) => void) => unknown;
    setWindowOpenHandler?: (handler: (details: { url: string }) => { action: 'deny' }) => void;
    session?: Session;
  };
}

/** Apply navigation/window-open/webview/permission denial to a window. */
export function lockdownWindow(
  window: LockdownWindowLike,
  allowedAppUrl: string,
  session?: Session
): void {
  const contents = window.webContents;
  contents.on?.('will-navigate', (event: unknown, url: unknown) => {
    const targetUrl = typeof url === 'string' ? url : '';
    if (!isAllowedNavigation(targetUrl, allowedAppUrl)) {
      const prevent = (event as { preventDefault?: () => void }).preventDefault;
      prevent?.call(event);
    }
  });
  contents.setWindowOpenHandler?.(() => ({ action: 'deny' }));
  contents.on?.('will-attach-webview', (event: unknown) => {
    const prevent = (event as { preventDefault?: () => void }).preventDefault;
    prevent?.call(event);
  });
  const targetSession = session ?? contents.session;
  targetSession?.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  targetSession?.setPermissionCheckHandler(() => false);
}

/** Apply session-wide permission denial for any remaining web contents. */
export function lockdownSession(session: Session): void {
  session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  session.setPermissionCheckHandler(() => false);
}

/** Convenience cast for applying lockdown to a BrowserWindow. */
export function lockdownBrowserWindow(window: BrowserWindow, allowedAppUrl: string): void {
  lockdownWindow(
    window as unknown as LockdownWindowLike,
    allowedAppUrl,
    window.webContents.session
  );
}
