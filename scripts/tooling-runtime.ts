/**
 * Runtime helpers shared by TypeScript tooling scripts that spawn other
 * repository scripts under Node. Resolves the pinned `tsx` loader once so
 * child processes can execute `.ts` modules without relying on native Node
 * type stripping or the caller's working directory.
 */

import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

/** Resolve an explicit loader override or the repository's pinned `tsx` loader URL. */
function resolveTsxImport(): string {
  const override = process.env.CARTAPACIO_TSX_LOADER?.trim();
  if (override) return override;
  const require = createRequire(import.meta.url);
  return pathToFileURL(require.resolve('tsx')).href;
}

/** Absolute file URL (or explicit override) of the pinned `tsx` ESM loader. */
export const TSX_IMPORT = resolveTsxImport();

/** Build `process.execPath` arguments for a repository TypeScript script. */
export function nodeTsArgs(scriptPath: string, args: readonly string[] = []): string[] {
  return ['--import', TSX_IMPORT, scriptPath, ...args];
}
