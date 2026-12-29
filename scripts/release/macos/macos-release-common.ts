/**
 * Shared constants and small parsers reused by the cross-platform macOS
 * staging and native finalization scripts.
 */

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Supported macOS release architecture identifiers. */
export type MacArchitecture = 'arm64' | 'x64';

/** Repository root resolved from this script module. */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** Valid macOS release architecture identifiers. */
const MAC_ARCHITECTURES = new Set<string>(['arm64', 'x64']);

/** Default macOS architecture for the current process. */
export function defaultMacArchitecture(): MacArchitecture {
  return process.arch === 'arm64' ? 'arm64' : 'x64';
}

/** Return whether a value names a supported macOS release architecture. */
export function isMacArchitecture(value: string): value is MacArchitecture {
  return MAC_ARCHITECTURES.has(value);
}

/** Read package.json version for default output naming. */
export function readPackageVersion(): string {
  const pkg: unknown = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
  if (pkg && typeof pkg === 'object' && 'version' in pkg) {
    const version = pkg.version;
    if (typeof version === 'string') return version;
  }
  throw new Error('package.json version is missing');
}
