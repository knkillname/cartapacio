/**
 * Validated notebook-relative path helpers for the isomorphic core.
 *
 * All core paths use POSIX separators, contain no hidden/traversal segments,
 * and never include a leading slash or NUL byte. Platform adapters convert
 * these values to OS paths or storage handles at their boundary.
 */

/** Branded notebook-relative POSIX path. */
export type RelPath = string & {
  /** Documented `__brand` property value. */
  readonly __brand: 'RelPath';
};

/** Reasons a relative path failed validation. */
export type PathProblem =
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
      kind: 'backslash';
      /** Documented `path` property value. */
      path: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'nul';
      /** Documented `path` property value. */
      path: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'hidden';
      /** Documented `segment` property value. */
      segment: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'traversal';
      /** Documented `segment` property value. */
      segment: string;
    };

/** Test whether a string is a valid notebook-relative path. */
export function validateRelPath(value: string): PathProblem | null {
  if (value.length === 0) return { kind: 'empty' };
  if (value.includes('\0')) return { kind: 'nul', path: value };
  if (value.startsWith('/')) return { kind: 'absolute', path: value };
  if (value.includes('\\')) return { kind: 'backslash', path: value };
  for (const segment of value.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') {
      return { kind: 'traversal', segment };
    }
    if (segment.startsWith('.')) return { kind: 'hidden', segment };
  }
  return null;
}

/** Validate and brand a relative path; throws on invalid input. */
export function asRelPath(value: string): RelPath {
  const problem = validateRelPath(value);
  if (problem) {
    throw new Error(`Invalid relative path ${JSON.stringify(value)}: ${problem.kind}`);
  }
  return value as RelPath;
}

/** Return whether `value` is a valid relative path. */
export function isRelPath(value: string): value is RelPath {
  return validateRelPath(value) === null;
}

/** Normalize redundant trailing slashes and brand a path. */
export function normalizeRelPath(value: string): RelPath {
  return asRelPath(value.replace(/\/+$/u, ''));
}

/** Return path segments for a validated relative path. */
export function pathSegments(path: RelPath): string[] {
  return path.split('/');
}

/** Return the parent path, or an empty string at the root. */
export function parentPath(path: RelPath): RelPath | null {
  const index = path.lastIndexOf('/');
  if (index < 0) return null;
  return asRelPath(path.slice(0, index));
}

/** Return the final path segment. */
export function fileName(path: RelPath): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? path : path.slice(index + 1);
}

/** Return the final segment without its last extension. */
export function fileStem(path: RelPath): string {
  const name = fileName(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** Join two validated relative paths. */
export function joinRelPath(base: RelPath | null, child: RelPath): RelPath {
  return base ? asRelPath(`${base}/${child}`) : child;
}

/** Convert a page base path such as Projects/Plan into its content path Projects/Plan.md. */
export function pageContentPath(base: RelPath): RelPath {
  return asRelPath(`${base}.md`);
}

/** Convert a Markdown content path back to a page base path, when it ends in .md. */
export function pageBaseFromContent(path: RelPath): RelPath | null {
  if (!path.endsWith('.md') || path.length <= 3) return null;
  return asRelPath(path.slice(0, -3));
}

/** Report whether `path` equals `ancestor` or lies under it. */
export function isWithinPath(path: RelPath, ancestor: RelPath): boolean {
  return path === ancestor || path.startsWith(`${ancestor}/`);
}

/** Remap a path under an old prefix to a new prefix. */
export function remapPath(path: RelPath, oldBase: RelPath, newBase: RelPath): RelPath | null {
  if (path === oldBase) return newBase;
  if (!path.startsWith(`${oldBase}/`)) return null;
  return asRelPath(`${newBase}${path.slice(oldBase.length)}`);
}

/** Deterministically compare two relative paths by locale-neutral code units. */
export function compareRelPaths(left: RelPath, right: RelPath): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
