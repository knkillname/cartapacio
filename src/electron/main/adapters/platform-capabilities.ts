/** Declares platform host capabilities for renderer/main feature negotiation. */

export interface PlatformCapabilities {
  platform: NodeJS.Platform;
  storageRoots: 'xdg' | 'app-data';
  xdgPreserved: boolean;
  atomicRename: boolean;
  fsync: boolean;
  preserveMode: boolean;
  symlinks: boolean;
  recursiveWatcher: boolean;
  appearance: 'nativeTheme' | 'nativeTheme+gsettings';
  linuxGsettings: boolean;
  openerAllowlist: boolean;
  assetProtocol: boolean;
  nativeDialogs: boolean;
}

/** Return platform capabilities derived from the host platform. */
export function getPlatformCapabilities(
  platform: NodeJS.Platform = process.platform
): PlatformCapabilities {
  const linux = platform === 'linux';
  return {
    platform,
    storageRoots: linux ? 'xdg' : 'app-data',
    xdgPreserved: linux,
    atomicRename: true,
    fsync: true,
    preserveMode: true,
    symlinks: true,
    recursiveWatcher: true,
    appearance: linux ? 'nativeTheme+gsettings' : 'nativeTheme',
    linuxGsettings: linux,
    openerAllowlist: true,
    assetProtocol: true,
    nativeDialogs: true
  };
}
