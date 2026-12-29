/**
 * Shared helpers for tests that spawn repository TypeScript tooling scripts.
 * The `tsx` loader is resolved to an absolute file URL so temporary fixture
 * copies outside the repository can execute `.ts` scripts from any cwd.
 */

import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);

/** Absolute file URL of the pinned `tsx` loader. */
export const TSX_LOADER = pathToFileURL(require.resolve('tsx')).href;

/** Build Node arguments that execute a repository TypeScript script. */
export function nodeTsArgs(scriptPath: string, args: readonly string[] = []): string[] {
  return ['--import', TSX_LOADER, scriptPath, ...args];
}
