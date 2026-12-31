import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { asRelPath, asWorkspaceId } from '../../src/core/model/index.js';
import {
  ElectronThemeProvider,
  themeSourceForColorTheme,
  type NativeThemeLike
} from '../../src/electron/main/adapters/appearance.js';
import { ElectronDialogProvider } from '../../src/electron/main/adapters/dialogs.js';
import { ElectronOpener, resolveValidatedAsset } from '../../src/electron/main/adapters/opener.js';
import {
  assetProtocolResponse,
  resolveAssetProtocolRequest
} from '../../src/electron/main/adapters/asset-protocol.js';
import { getPlatformCapabilities } from '../../src/electron/main/adapters/platform-capabilities.js';

const temps: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cartapacio-adapters-')));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fakeNativeTheme(): NativeThemeLike & { trigger: () => void; listeners: (() => void)[] } {
  const listeners: (() => void)[] = [];
  return {
    shouldUseDarkColors: true,
    shouldUseHighContrastColors: false,
    themeSource: 'system',
    on: (_event, listener) => {
      listeners.push(listener);
      return undefined;
    },
    removeListener: (_event, listener) => {
      const index = listeners.indexOf(listener);
      if (index >= 0) listeners.splice(index, 1);
      return undefined;
    },
    trigger: () => listeners.forEach((listener) => listener()),
    listeners
  };
}

describe('appearance adapter', () => {
  it('maps theme polarity, reads nativeTheme, subscribes, and avoids gsettings off Linux', async () => {
    expect(themeSourceForColorTheme('automatic')).toBe('system');
    expect(themeSourceForColorTheme('monokai')).toBe('dark');
    expect(themeSourceForColorTheme('github-light')).toBe('light');
    const native = fakeNativeTheme();
    const macReader = vi.fn(() => 2);
    const mac = new ElectronThemeProvider({
      platform: 'darwin',
      nativeTheme: native,
      readTextScale: macReader
    });
    expect(await mac.get()).toEqual({ dark: true, highContrast: false, textScale: 1 });
    const accented = new ElectronThemeProvider({
      platform: 'darwin',
      nativeTheme: native,
      accent: '#ff6600',
      foreground: '#eeeeee',
      background: '#101010'
    });
    expect(await accented.get()).toEqual({
      dark: true,
      highContrast: false,
      textScale: 1,
      accent: '#ff6600',
      foreground: '#eeeeee',
      background: '#101010'
    });
    expect(macReader).not.toHaveBeenCalled();
    mac.subscribe(() => undefined)();
    expect(native.listeners).toEqual([]);
    const windowsReader = vi.fn(() => 2);
    const windows = new ElectronThemeProvider({
      platform: 'win32',
      nativeTheme: native,
      readTextScale: windowsReader
    });
    expect(await windows.get()).toEqual({ dark: true, highContrast: false, textScale: 1 });
    expect(windowsReader).not.toHaveBeenCalled();

    const linuxReader = vi.fn(() => 1.5);
    const monitorListeners: ((chunk: string) => void)[] = [];
    const monitorKill = vi.fn();
    const monitorSpawn = vi.fn(() => ({
      on: (_event: string, listener: (chunk: Buffer | string) => void) => {
        monitorListeners.push(listener);
        return undefined;
      },
      kill: monitorKill
    }));
    const linux = new ElectronThemeProvider({
      platform: 'linux',
      nativeTheme: native,
      readTextScale: linuxReader,
      monitorSpawn
    });
    expect(await linux.get()).toEqual({ dark: true, highContrast: false, textScale: 1.5 });
    const seen: unknown[] = [];
    const unsubscribe = linux.subscribe((appearance) => seen.push(appearance));
    expect(monitorSpawn).toHaveBeenCalledWith(
      'gsettings',
      ['monitor', 'org.gnome.desktop.interface'],
      { stdio: ['ignore', 'pipe', 'ignore'] }
    );
    native.shouldUseDarkColors = false;
    native.trigger();
    monitorListeners[0]?.('text-scaling-factor');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen.at(-1)).toMatchObject({ dark: false, textScale: 1.5 });
    linux.applyColorTheme('monokai');
    expect(native.themeSource).toBe('dark');
    unsubscribe();
    expect(monitorKill).toHaveBeenCalled();
    expect(native.listeners).toEqual([]);
  });
});

describe('dialog provider', () => {
  it('returns workspace ids from folder picker and names from resource picker', async () => {
    const provider = new ElectronDialogProvider({
      chooseFolder: async (mode) =>
        mode === 'new'
          ? { canceled: true, filePaths: ['/ignored'] }
          : { canceled: false, filePaths: ['/notebook'] },
      registerFolder: async (root) => asWorkspaceId(`ws:${root}`),
      chooseFiles: async () => ({ canceled: false, filePaths: ['/a/photo.jpg', '/b/report.pdf'] })
    });
    expect(await provider.pickNotebookFolder('open')).toBe('ws:/notebook');
    expect(await provider.pickNotebookFolder('new')).toBeNull();
    expect(await provider.pickResourceFiles()).toEqual([
      { name: 'photo.jpg' },
      { name: 'report.pdf' }
    ]);
    const empty = new ElectronDialogProvider({
      chooseFolder: async () => ({ canceled: true, filePaths: [] }),
      registerFolder: async () => asWorkspaceId('x')
    });
    expect(await empty.pickResourceFiles()).toEqual([]);
  });
});

describe('opener and asset protocol', () => {
  it('validates external URLs and notebook assets safely', async () => {
    const root = tempDir();
    mkdirSync(join(root, 'assets'));
    writeFileSync(join(root, 'assets', 'report.pdf'), 'pdf');
    writeFileSync(join(root, 'assets', 'page.md'), '# page');
    writeFileSync(join(root, 'assets', 'tool.desktop'), 'desktop');
    writeFileSync(join(root, 'assets', 'script.sh'), '#!/bin/sh');
    const outsideDir = join(root, 'outside-dir');
    mkdirSync(outsideDir);
    writeFileSync(join(outsideDir, 'outside.pdf'), 'outside');
    symlinkSync(
      outsideDir,
      join(root, 'assets', 'linked-dir'),
      process.platform === 'win32' ? 'junction' : 'dir'
    );

    const externalCalls: string[] = [];
    const pathCalls: string[] = [];
    const workspace = asWorkspaceId('ws');
    const opener = new ElectronOpener({
      rootFor: (id) => (id === workspace ? root : null),
      openExternal: async (url) => {
        externalCalls.push(url);
      },
      openPath: async (path) => {
        pathCalls.push(path);
        return '';
      }
    });
    await opener.openExternal('https://example.com');
    await opener.openExternal('mailto:a@b.c');
    await expect(opener.openExternal('file:///etc/passwd')).rejects.toThrow();
    await expect(opener.openExternal('javascript:alert(1)')).rejects.toThrow();
    expect(externalCalls).toEqual(['https://example.com', 'mailto:a@b.c']);
    await opener.openNotebookAsset(workspace, asRelPath('assets/report.pdf'));
    await opener.openNotebookAsset(workspace, asRelPath('assets/page.md'));
    await opener.openNotebookAsset(workspace, asRelPath('assets/tool.desktop'));
    await opener.openNotebookAsset(workspace, asRelPath('assets/script.sh'));
    expect(pathCalls[0]).toBe(join(root, 'assets', 'report.pdf'));
    expect(pathCalls).toEqual([
      join(root, 'assets', 'report.pdf'),
      join(root, 'assets', 'page.md'),
      join(root, 'assets', 'tool.desktop'),
      join(root, 'assets', 'script.sh')
    ]);
    await expect(
      opener.openNotebookAsset(workspace, asRelPath('assets/linked-dir/outside.pdf'))
    ).rejects.toThrow();
    await expect(
      opener.openNotebookAsset(workspace, '../outside-dir/outside.pdf' as never)
    ).rejects.toThrow();
    await expect(
      opener.openNotebookAsset(asWorkspaceId('other'), asRelPath('assets/report.pdf'))
    ).rejects.toThrow();
    expect(() => resolveValidatedAsset(root, asRelPath('assets/tool.desktop'))).not.toThrow();
    expect(() => resolveValidatedAsset(root, asRelPath('assets/report.pdf'))).not.toThrow();

    const bundle = join(root, 'Page');
    mkdirSync(join(bundle, 'nested'), { recursive: true });
    writeFileSync(join(bundle, 'nested', 'file.bin'), 'bin');
    await opener.openNotebookResourcesDirectory(workspace, asRelPath('Page'));
    expect(pathCalls.at(-1)).toBe(bundle);
    await expect(
      opener.openNotebookResourcesDirectory(workspace, asRelPath('Missing'))
    ).rejects.toThrow(/not found/iu);
    await expect(
      opener.openNotebookResourcesDirectory(workspace, asRelPath('assets/report.pdf'))
    ).rejects.toThrow(/not a directory/iu);
    await expect(
      opener.openNotebookResourcesDirectory(workspace, asRelPath('assets/linked-dir'))
    ).rejects.toThrow(/symlink/iu);
    await expect(
      opener.openNotebookResourcesDirectory(asWorkspaceId('other'), asRelPath('Page'))
    ).rejects.toThrow(/not open/iu);
  });

  it('serves only canonical declared images and rejects traversal/symlinks/non-images', () => {
    const root = tempDir();
    mkdirSync(join(root, 'assets'));
    writeFileSync(join(root, 'assets', 'diagram.png'), Uint8Array.from([0x89, 0x50, 0x4e, 0x47]));
    writeFileSync(join(root, 'assets', 'diagram.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    writeFileSync(join(root, 'assets', 'secret.txt'), 'secret');
    const outsideDir = join(root, 'outside-dir');
    mkdirSync(outsideDir);
    writeFileSync(join(outsideDir, 'outside.png'), 'outside');
    symlinkSync(
      outsideDir,
      join(root, 'assets', 'linked-dir'),
      process.platform === 'win32' ? 'junction' : 'dir'
    );
    const rootFor = (id: string) => (id === 'ws' ? root : null);

    const png = resolveAssetProtocolRequest(
      'cartapacio-asset://ws/assets/diagram.png',
      rootFor as never
    );
    expect(png.status).toBe(200);
    expect(png.headers['Content-Type']).toBe('image/png');
    expect(png.headers['X-Content-Type-Options']).toBe('nosniff');
    expect(png.body?.length).toBe(4);
    const response = assetProtocolResponse(png);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    const svg = resolveAssetProtocolRequest(
      'cartapacio-asset://ws/assets/diagram.svg',
      rootFor as never
    );
    expect(svg.status).toBe(200);
    expect(svg.headers['Content-Security-Policy']).toContain("default-src 'none'");
    for (const [url, status] of [
      ['cartapacio-asset://ws/assets/secret.txt', 403],
      ['cartapacio-asset://ws/assets/linked-dir/outside.png', 403],
      ['cartapacio-asset://ws/assets/missing.png', 404],
      ['cartapacio-asset://ws/assets/%2e%2e/outside.png', 400],
      ['cartapacio-asset://ws/assets/%252e%252e/outside.png', 400],
      ['cartapacio-asset://ws/assets/..%2foutside.png', 400],
      ['cartapacio-asset://ws/.hidden/x.png', 400],
      ['cartapacio-asset://unknown/assets/diagram.png', 403],
      ['cartapacio-asset://ws/', 404],
      ['https://example.com/x.png', 400],
      ['cartapacio-asset://ws/assets/%ZZ.png', 400]
    ] as const) {
      expect(resolveAssetProtocolRequest(url, rootFor as never).status, url).toBe(status);
    }
  });

  it('declares Linux and macOS platform capabilities', () => {
    expect(getPlatformCapabilities('linux')).toMatchObject({
      storageRoots: 'xdg',
      xdgPreserved: true,
      linuxGsettings: true,
      appearance: 'nativeTheme+gsettings',
      assetProtocol: true
    });
    expect(getPlatformCapabilities('darwin')).toMatchObject({
      storageRoots: 'app-data',
      xdgPreserved: false,
      linuxGsettings: false,
      appearance: 'nativeTheme'
    });
    expect(getPlatformCapabilities('win32')).toMatchObject({
      platform: 'win32',
      storageRoots: 'app-data',
      xdgPreserved: false,
      linuxGsettings: false,
      appearance: 'nativeTheme',
      fsync: false,
      preserveMode: false,
      openerAllowlist: true,
      assetProtocol: true
    });
  });
});
