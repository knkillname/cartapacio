/**
 * Unified link classification and resolution shared by rendering, activation,
 * backlinks, and rewrite checks.
 */

import { inspectNoteHeader, parseNote } from '../document/note.js';
import { contentPathIsIgnored, folderPathIsIgnored } from '../config/paths.js';
import { asRelPath, pageBaseFromContent, pageContentPath, type RelPath } from '../model/paths.js';
import type { StorageAdapter } from '../ports/storage.js';

/** Presentation state shown in Read view. */
export type LinkPresentation =
  | {
      /** Documented `kind` property value. */
      kind: 'available';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'broken';
      /** Documented `reason` property value. */
      reason: BrokenLinkReason;
    };

/** Why a link is presented as broken. */
export type BrokenLinkReason =
  | 'pending-page'
  | 'missing-page'
  | 'missing-asset'
  | 'ignored'
  | 'escaping'
  | 'symlink'
  | 'unsupported';

/** Action dispatched when a link is activated. */
export type LinkAction =
  | {
      /** Documented `kind` property value. */
      kind: 'open-page';
      /** Documented `relativePath` property value. */
      relativePath: RelPath;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'open-pending-page';
      /** Documented `contentPath` property value. */
      contentPath: RelPath;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'open-missing-page';
      /** Documented `contentPath` property value. */
      contentPath: RelPath;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'open-asset';
      /** Documented `relativePath` property value. */
      relativePath: RelPath;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'open-external';
      /** Documented `url` property value. */
      url: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'show-error';
    };

/** Complete classification of one destination. */
export interface LinkResolution {
  /** Documented `presentation` property value. */
  presentation: LinkPresentation;
  /** Documented `action` property value. */
  action: LinkAction;
}

/** Concise user-facing description for a broken link reason. */
export function brokenReasonMessage(reason: BrokenLinkReason): string {
  switch (reason) {
    case 'pending-page':
    case 'missing-page':
      return 'Open draft';
    case 'missing-asset':
      return 'Link target not found';
    case 'ignored':
      return 'Link target is in an ignored folder';
    case 'escaping':
      return 'Link target escapes the notebook';
    case 'symlink':
      return 'Link target is unsafe';
    case 'unsupported':
      return 'Unsupported link';
  }
}

/** Documented `broken`. */
function broken(reason: BrokenLinkReason): LinkResolution {
  return { presentation: { kind: 'broken', reason }, action: { kind: 'show-error' } };
}

/** Extract an RFC 3986-like scheme prefix, if present. */
export function schemeOf(destination: string): string | null {
  const colon = destination.indexOf(':');
  if (colon <= 0) return null;
  const scheme = destination.slice(0, colon);
  return /^[A-Za-z][A-Za-z0-9+.-]*$/u.test(scheme) ? scheme : null;
}

/** Documented `isExternalScheme`. */
export function isExternalScheme(scheme: string): boolean {
  return ['http', 'https', 'mailto'].includes(scheme.toLowerCase());
}

/** Resolve a relative destination lexically against the current note path. */
export function resolveRelativeTarget(
  currentNoteRel: RelPath,
  destination: string
):
  | {
      /** Documented `ok` property value. */
      ok: true;
      /** Documented `path` property value. */
      path: RelPath | null;
    }
  | {
      /** Documented `ok` property value. */
      ok: false;
    } {
  if (destination === '' || destination.includes('#') || destination.includes('?')) {
    return { ok: true, path: null };
  }
  if (destination.startsWith('/') || destination.includes('\0')) return { ok: false };
  const parent = currentNoteRel.includes('/')
    ? currentNoteRel.slice(0, currentNoteRel.lastIndexOf('/'))
    : '';
  const components = parent === '' ? [] : parent.split('/');
  for (const segment of destination.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (components.length === 0) return { ok: false };
      components.pop();
    } else {
      if (segment.startsWith('.')) return { ok: true, path: null };
      components.push(segment);
    }
  }
  if (components.length === 0) return { ok: true, path: null };
  return { ok: true, path: asRelPath(components.join('/')) };
}

/** Documented `pathCrossesSymlink`. */
async function pathCrossesSymlink(storage: StorageAdapter, path: RelPath): Promise<boolean> {
  const components = path.split('/');
  let current = '';
  for (const component of components) {
    current = current === '' ? component : `${current}/${component}`;
    const stat = await storage.stat(asRelPath(current));
    if (!stat) break;
    if (stat.kind === 'symlink') return true;
  }
  return false;
}

/** Documented `hasCartapacioPage`. */
async function hasCartapacioPage(
  storage: StorageAdapter,
  directory: RelPath,
  ignoredFolders: readonly RelPath[]
): Promise<boolean> {
  let entries;
  try {
    entries = await storage.listDir(directory);
  } catch {
    return false;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.kind === 'symlink' || entry.kind === 'other') continue;
    const child = asRelPath(`${directory}/${entry.name}`);
    if (folderPathIsIgnored(child, ignoredFolders)) continue;
    if (entry.kind === 'dir') {
      if (await hasCartapacioPage(storage, child, ignoredFolders)) return true;
    } else if (entry.kind === 'file' && entry.name.endsWith('.md')) {
      try {
        const text = await storage.readText(child, { maxBytes: 64 * 1024 });
        if (inspectNoteHeader(text).kind === 'note') return true;
      } catch {
        // ignore unreadable entries
      }
    }
  }
  return false;
}

/** Classify one resolved notebook-relative target path. */
async function classifyTarget(
  storage: StorageAdapter,
  target: RelPath,
  ignoredFolders: readonly RelPath[]
): Promise<LinkResolution> {
  if (folderPathIsIgnored(target, ignoredFolders) || contentPathIsIgnored(target, ignoredFolders)) {
    return broken('ignored');
  }
  if (await pathCrossesSymlink(storage, target)) return broken('symlink');
  const isMarkdown = target.endsWith('.md');
  const stat = await storage.stat(target);
  if (stat?.kind === 'file') {
    if (isMarkdown) {
      try {
        const text = await storage.readText(target, { maxBytes: 64 * 1024 });
        if (inspectNoteHeader(text).kind === 'note') {
          return {
            presentation: { kind: 'available' },
            action: { kind: 'open-page', relativePath: target }
          };
        }
      } catch {
        // treated as asset
      }
    }
    return {
      presentation: { kind: 'available' },
      action: { kind: 'open-asset', relativePath: target }
    };
  }
  if (stat?.kind === 'dir') return broken('missing-asset');
  if (isMarkdown) {
    const base = pageBaseFromContent(target);
    const pending =
      base !== null &&
      (await storage.stat(base))?.kind === 'dir' &&
      (await hasCartapacioPage(storage, base, ignoredFolders));
    return pending
      ? {
          presentation: { kind: 'broken', reason: 'pending-page' },
          action: { kind: 'open-pending-page', contentPath: target }
        }
      : {
          presentation: { kind: 'broken', reason: 'missing-page' },
          action: { kind: 'open-missing-page', contentPath: target }
        };
  }
  return broken('missing-asset');
}

/** Classify a destination once for rendering and activation. */
export async function classifyLink(
  storage: StorageAdapter,
  currentNoteRel: RelPath,
  destination: string,
  ignoredFolders: readonly RelPath[] = []
): Promise<LinkResolution> {
  const scheme = schemeOf(destination);
  if (scheme !== null) {
    if (
      isExternalScheme(scheme) &&
      ![...destination].some((char) => char.charCodeAt(0) <= 0x1f || /\s/u.test(char))
    ) {
      return {
        presentation: { kind: 'available' },
        action: { kind: 'open-external', url: destination }
      };
    }
    return broken('unsupported');
  }
  const relative = resolveRelativeTarget(currentNoteRel, destination);
  if (!relative.ok) return broken('escaping');
  if (relative.path === null) return broken('unsupported');
  return classifyTarget(storage, relative.path, ignoredFolders);
}

/**
 * Per-generation classification memo keyed by resolved target path so shared
 * targets, symlink checks, and pending-directory probes are computed once.
 */
export class LinkClassificationCache {
  private readonly resolved = new Map<string, Promise<LinkResolution>>();

  constructor(
    private readonly storage: StorageAdapter,
    private readonly ignoredFolders: readonly RelPath[] = []
  ) {}

  /** Classify a destination using the same rules as `classifyLink`. */
  classify(currentNoteRel: RelPath, destination: string): Promise<LinkResolution> {
    const scheme = schemeOf(destination);
    if (scheme !== null)
      return classifyLink(this.storage, currentNoteRel, destination, this.ignoredFolders);
    const relative = resolveRelativeTarget(currentNoteRel, destination);
    if (!relative.ok) return Promise.resolve(broken('escaping'));
    if (relative.path === null) return Promise.resolve(broken('unsupported'));
    const key = String(relative.path);
    let pending = this.resolved.get(key);
    if (!pending) {
      pending = classifyTarget(this.storage, relative.path, this.ignoredFolders);
      this.resolved.set(key, pending);
    }
    return pending;
  }

  /** Drop memoized target results for a new refresh generation. */
  clear(): void {
    this.resolved.clear();
  }
}

/** Compatibility resolution target used by domain callers. */
export type LinkTarget =
  | {
      /** Documented `kind` property value. */
      kind: 'internal';
      /** Documented `relativePath` property value. */
      relativePath: RelPath;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'external';
      /** Documented `url` property value. */
      url: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'unsupported';
    };

/** Resolve a destination to a simple target or a structured link error. */
export async function resolveLink(
  storage: StorageAdapter,
  currentNoteRel: RelPath,
  destination: string,
  ignoredFolders: readonly RelPath[] = []
): Promise<
  | {
      /** Documented `ok` property value. */
      ok: true;
      /** Documented `target` property value. */
      target: LinkTarget;
    }
  | {
      /** Documented `ok` property value. */
      ok: false;
      /** Documented `error` property value. */
      error: 'missing' | 'escapes';
    }
> {
  const resolution = await classifyLink(storage, currentNoteRel, destination, ignoredFolders);
  switch (resolution.action.kind) {
    case 'open-external':
      return { ok: true, target: { kind: 'external', url: resolution.action.url } };
    case 'open-page':
    case 'open-asset':
      return {
        ok: true,
        target: { kind: 'internal', relativePath: resolution.action.relativePath }
      };
    case 'open-pending-page':
    case 'open-missing-page':
      return {
        ok: true,
        target: { kind: 'internal', relativePath: resolution.action.contentPath }
      };
    case 'show-error': {
      const reason =
        resolution.presentation.kind === 'broken' ? resolution.presentation.reason : 'unsupported';
      if (reason === 'escaping') return { ok: false, error: 'escapes' };
      if (reason === 'unsupported') return { ok: true, target: { kind: 'unsupported' } };
      return { ok: false, error: 'missing' };
    }
  }
}

/** Build the `.md` content path for a pending page base. */
export function pendingContentPath(basePath: RelPath): RelPath {
  return pageContentPath(basePath);
}

/** Parse a note body and return whether it is marker-valid (used by rewrite scans). */
export function isNoteText(text: string): boolean {
  return parseNote(text, '', '1970-01-01T00:00:00Z', '1970-01-01T00:00:00Z') !== null;
}
