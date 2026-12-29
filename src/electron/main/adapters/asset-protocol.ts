/**
 * Hardened custom protocol resolver for notebook image assets.
 * URL shape: `cartapacio-asset://<workspaceId>/<relative/path>`.
 * Never a loopback server; validates canonical containment, symlinks, and
 * image-only MIME types, and returns safe Response headers.
 */

import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import type { WorkspaceId } from '../../../core/model/types.js';
import { asRelPath, validateRelPath, type RelPath } from '../../../core/model/paths.js';
import { resolveValidatedAsset } from './opener.js';

const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp'
};

/** Response returned by the pure asset protocol resolver. */
export interface AssetProtocolResponse {
  status: number;
  headers: Record<string, string>;
  body?: Uint8Array;
}

function errorResponse(status: number): AssetProtocolResponse {
  return {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store'
    }
  };
}

/** Resolve one `cartapacio-asset://` request to bytes/headers without Electron APIs. */
export function resolveAssetProtocolRequest(
  requestUrl: string,
  rootForWorkspace: (workspaceId: WorkspaceId) => string | null
): AssetProtocolResponse {
  // Reject raw traversal and encoded path separators/dots before URL parsing
  // normalizes away dot segments.
  const schemeEnd = requestUrl.indexOf('://');
  const rawRequestPath = schemeEnd >= 0 ? requestUrl.slice(schemeEnd + 3) : requestUrl;
  if (
    /(?:^|\/)\.\.(?:\/|$)/u.test(rawRequestPath) ||
    /%(?:2e|2f|5c|252e|252f|255c)/iu.test(rawRequestPath)
  ) {
    return errorResponse(400);
  }
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return errorResponse(400);
  }
  if (url.protocol !== 'cartapacio-asset:') return errorResponse(400);
  const workspaceId = url.hostname;
  if (!workspaceId) return errorResponse(400);
  const root = rootForWorkspace(workspaceId as WorkspaceId);
  if (!root) return errorResponse(403);
  const rawPath = url.pathname.replace(/^\/+/u, '');
  if (rawPath === '') return errorResponse(404);
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return errorResponse(400);
  }
  // Reject double-encoded sequences, traversal, hidden paths, NULs, and backslashes.
  if (/%[0-9a-fA-F]{2}/u.test(decoded) || decoded.includes('\\') || decoded.includes('\0')) {
    return errorResponse(400);
  }
  const problem = validateRelPath(decoded);
  if (problem) return errorResponse(400);
  let rel;
  try {
    rel = asRelPath(decoded);
  } catch {
    return errorResponse(400);
  }
  const extension = extname(rel).toLowerCase();
  const contentType = IMAGE_MIME[extension];
  if (!contentType) return errorResponse(403);
  try {
    const { absolute } = resolveValidatedAsset(root, rel);
    const body = new Uint8Array(readFileSync(absolute));
    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=60',
      'Content-Length': String(body.length)
    };
    if (extension === '.svg') headers['Content-Security-Policy'] = "default-src 'none'; sandbox";
    return { status: 200, headers, body };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('not found') || message.includes('ENOENT')) return errorResponse(404);
    if (
      message.includes('symlink') ||
      message.includes('escapes') ||
      message.includes('not allowed')
    ) {
      return errorResponse(403);
    }
    return errorResponse(404);
  }
}

/** Async resolver used for workspace adapters (folder or archive) that read bytes on demand. */
export async function resolveAssetProtocolRequestAsync(
  requestUrl: string,
  loadAsset: (workspaceId: WorkspaceId, rel: RelPath) => Promise<Uint8Array | null>
): Promise<AssetProtocolResponse> {
  const schemeEnd = requestUrl.indexOf('://');
  const rawRequestPath = schemeEnd >= 0 ? requestUrl.slice(schemeEnd + 3) : requestUrl;
  if (
    /(?:^|\/)\.\.(?:\/|$)/u.test(rawRequestPath) ||
    /%(?:2e|2f|5c|252e|252f|255c)/iu.test(rawRequestPath)
  ) {
    return errorResponse(400);
  }
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return errorResponse(400);
  }
  if (url.protocol !== 'cartapacio-asset:') return errorResponse(400);
  const workspaceId = url.hostname;
  if (!workspaceId) return errorResponse(400);
  const rawPath = url.pathname.replace(/^\/+/u, '');
  if (rawPath === '') return errorResponse(404);
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return errorResponse(400);
  }
  if (/%[0-9a-fA-F]{2}/u.test(decoded) || decoded.includes('\\') || decoded.includes('\0')) {
    return errorResponse(400);
  }
  if (validateRelPath(decoded)) return errorResponse(400);
  const rel = asRelPath(decoded);
  const extension = extname(rel).toLowerCase();
  const contentType = IMAGE_MIME[extension];
  if (!contentType) return errorResponse(403);
  try {
    const loaded = await loadAsset(workspaceId as WorkspaceId, rel);
    if (!loaded) return errorResponse(404);
    const body = new Uint8Array(loaded);
    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=60',
      'Content-Length': String(body.length)
    };
    if (extension === '.svg') headers['Content-Security-Policy'] = "default-src 'none'; sandbox";
    return { status: 200, headers, body };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('not found') || message.includes('ENOENT')) return errorResponse(404);
    if (
      message.includes('symlink') ||
      message.includes('escapes') ||
      message.includes('not allowed') ||
      message.includes('Hidden') ||
      message.includes('hidden')
    ) {
      return errorResponse(403);
    }
    return errorResponse(404);
  }
}

/** Convert a pure resolver result into a Web Response for Electron protocol.handle. */
export function assetProtocolResponse(response: AssetProtocolResponse): Response {
  const headers = new Headers(response.headers);
  const body = response.body ? Buffer.from(response.body) : undefined;
  return new Response(body, { status: response.status, headers });
}
