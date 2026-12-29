/**
 * Platform-aware app storage root resolution: Linux preserves XDG paths;
 * macOS/Windows use app userData/cache roots.
 */

import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AppRootKind } from '../../../core/ports/platform.js';
import { NodeStorageAdapter } from './node-storage.js';

/** Resolved absolute directories for each app storage root. */
export interface AppRootPaths {
  config: string;
  state: string;
  data: string;
  cache: string;
}

/** Inputs for pure root resolution. */
export interface RootResolutionInput {
  platform: NodeJS.Platform;
  env: Record<string, string | undefined>;
  home?: string;
  userData?: string;
  cacheDir?: string;
}

/** Resolve app storage root directories without touching the filesystem. */
export function resolveAppRoots(input: RootResolutionInput): AppRootPaths {
  const home = input.home ?? input.env.HOME ?? homedir();
  if (input.platform === 'linux') {
    const xdg = (key: string, fallback: string): string => {
      const value = input.env[key];
      return value && value.trim() !== '' ? value : fallback;
    };
    return {
      config: join(xdg('XDG_CONFIG_HOME', join(home, '.config')), 'cartapacio'),
      state: join(xdg('XDG_STATE_HOME', join(home, '.local', 'state')), 'cartapacio'),
      data: join(xdg('XDG_DATA_HOME', join(home, '.local', 'share')), 'cartapacio'),
      cache: join(xdg('XDG_CACHE_HOME', join(home, '.cache')), 'cartapacio')
    };
  }
  const windows = input.platform === 'win32';
  const appData = input.env.APPDATA?.trim();
  const localAppData = input.env.LOCALAPPDATA?.trim();
  const userData =
    input.userData ??
    (windows && appData ? join(appData, 'cartapacio') : join(home, '.config', 'cartapacio'));
  const cacheBase =
    input.cacheDir ??
    (windows && localAppData ? join(localAppData, 'Cartapacio', 'Cache') : join(userData, 'Cache'));
  return {
    config: join(userData, 'config'),
    state: join(userData, 'state'),
    data: join(userData, 'data'),
    cache: join(cacheBase, 'cartapacio')
  };
}

/** Resolves and lazily creates platform app storage roots as adapters. */
export class NodePlatformPaths {
  readonly paths: AppRootPaths;

  constructor(input: Partial<RootResolutionInput> = {}) {
    this.paths = resolveAppRoots({
      platform: input.platform ?? process.platform,
      env: input.env ?? process.env,
      ...(input.home !== undefined ? { home: input.home } : {}),
      ...(input.userData !== undefined ? { userData: input.userData } : {}),
      ...(input.cacheDir !== undefined ? { cacheDir: input.cacheDir } : {})
    });
  }

  /** Return (creating lazily) a storage adapter for the requested root kind. */
  root(kind: AppRootKind): NodeStorageAdapter {
    const dir = this.paths[kind];
    mkdirSync(dir, { recursive: true });
    return new NodeStorageAdapter(dir);
  }

  /** Path string for a root kind, creating the directory lazily. */
  rootPath(kind: AppRootKind): string {
    const dir = this.paths[kind];
    mkdirSync(dir, { recursive: true });
    return dir;
  }
}
