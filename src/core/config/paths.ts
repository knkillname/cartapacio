/** Notebook-relative configuration path normalization and ignored-folder matching. */

import { asRelPath, isWithinPath, pageBaseFromContent, type RelPath } from '../model/paths.js';

/** Path normalization failure kinds for config values. */
export type ConfigPathProblem =
  | {
      /** Documented `kind` property value. */
      kind: 'empty';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'absolute';
      /** Documented `path` property value. */
      path: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'hidden';
      /** Documented `path` property value. */
      path: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'outside-root';
      /** Documented `path` property value. */
      path: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'not-markdown';
      /** Documented `path` property value. */
      path: string;
    };

/** Normalize a relative Markdown page path, appending `.md` when omitted. */
export function normalizeMarkdownPath(raw: string):
  | {
      /** Documented `ok` property value. */
      ok: true;
      /** Documented `path` property value. */
      path: RelPath;
    }
  | {
      /** Documented `ok` property value. */
      ok: false;
      /** Documented `problem` property value. */
      problem: ConfigPathProblem;
    } {
  const value = raw.trim();
  if (value === '') return { ok: false, problem: { kind: 'empty' } };
  const normalized = value.replace(/^\.\//u, '');
  const problem = checkRelative(normalized);
  if (problem) return { ok: false, problem };
  const withExt = normalized.endsWith('.md') ? normalized : `${normalized}.md`;
  const last = withExt.split('/').pop() ?? '';
  if (!withExt.endsWith('.md') || last === '.md') {
    return { ok: false, problem: { kind: 'not-markdown', path: normalized } };
  }
  return { ok: true, path: asRelPath(withExt) };
}

/** Normalize a relative folder path inside the notebook. */
export function normalizeFolderPath(raw: string):
  | {
      /** Documented `ok` property value. */
      ok: true;
      /** Documented `path` property value. */
      path: RelPath;
    }
  | {
      /** Documented `ok` property value. */
      ok: false;
      /** Documented `problem` property value. */
      problem: ConfigPathProblem;
    } {
  const value = raw.trim().replace(/\/+$/u, '');
  if (value === '') return { ok: false, problem: { kind: 'empty' } };
  const normalized = value.replace(/^\.\//u, '');
  const problem = checkRelative(normalized);
  if (problem) return { ok: false, problem };
  return { ok: true, path: asRelPath(normalized) };
}

/** Validate relative path components and classify the first problem. */
function checkRelative(path: string): ConfigPathProblem | null {
  if (path.startsWith('/')) return { kind: 'absolute', path };
  const segments = path.split('/');
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') {
      return { kind: 'outside-root', path };
    }
    if (segment.startsWith('.')) return { kind: 'hidden', path };
  }
  return null;
}

/** Report whether a notebook content path is inside an ignored folder. */
export function contentPathIsIgnored(path: RelPath, ignoredFolders: readonly RelPath[]): boolean {
  const base = pageBaseFromContent(path);
  return (
    (base !== null && folderPathIsIgnored(base, ignoredFolders)) ||
    folderPathIsIgnored(path, ignoredFolders)
  );
}

/** Report whether a notebook folder path is inside or equal to an ignored folder. */
export function folderPathIsIgnored(path: RelPath, ignoredFolders: readonly RelPath[]): boolean {
  return ignoredFolders.some((folder) => isWithinPath(path, folder));
}
