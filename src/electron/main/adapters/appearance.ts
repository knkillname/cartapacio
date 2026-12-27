/** System appearance adapter using Electron nativeTheme plus optional Linux gsettings. */

import { execFileSync, spawn } from 'node:child_process';
import type { SystemAppearance } from '../../../core/model/types.js';
import type { ThemeProvider } from '../../../core/ports/system.js';
import type { ColorThemeId } from '../../../core/theme/themes.js';

/** Minimal nativeTheme shape used by the appearance provider. */
export interface NativeThemeLike {
  shouldUseDarkColors: boolean;
  shouldUseHighContrastColors: boolean;
  themeSource: 'system' | 'light' | 'dark';
  on(event: 'updated', listener: () => void): unknown;
  removeListener(event: 'updated', listener: () => void): unknown;
}

/** Minimal process spawn shape for the optional Linux gsettings monitor. */
export type MonitorSpawn = (
  command: string,
  args: string[],
  options: { stdio: ['ignore', 'pipe', 'ignore'] }
) => {
  on(event: 'data', listener: (chunk: Buffer | string) => void): unknown;
  kill(): void;
};

/** Options for ElectronThemeProvider. */
export interface AppearanceOptions {
  platform?: NodeJS.Platform;
  nativeTheme: NativeThemeLike;
  accent?: string;
  foreground?: string;
  background?: string;
  readTextScale?: () => number;
  monitorSpawn?: MonitorSpawn;
}

/** Map a color theme to Electron nativeTheme.themeSource. */
export function themeSourceForColorTheme(theme: ColorThemeId): 'system' | 'light' | 'dark' {
  switch (theme) {
    case 'automatic':
      return 'system';
    case 'dracula':
    case 'github-dark':
    case 'gruvbox-dark':
    case 'idle-dark':
    case 'monokai':
    case 'one-dark':
    case 'solarized-dark':
    case 'zim-dark':
      return 'dark';
    default:
      return 'light';
  }
}

function parseTextScale(value: string): number {
  const parsed = Number.parseFloat(value.trim().replace(/^['"]|['"]$/gu, ''));
  return Number.isFinite(parsed) && parsed > 0.25 && parsed < 4 ? parsed : 1;
}

/** Read GNOME text scaling factor; only called on Linux. */
function defaultReadTextScale(): number {
  try {
    const output = execFileSync(
      'gsettings',
      ['get', 'org.gnome.desktop.interface', 'text-scaling-factor'],
      {
        encoding: 'utf8',
        timeout: 1000,
        stdio: ['ignore', 'pipe', 'ignore']
      }
    );
    return parseTextScale(output);
  } catch {
    return 1;
  }
}

/** Electron appearance provider implementing core ThemeProvider. */
export class ElectronThemeProvider implements ThemeProvider {
  private readonly platform: NodeJS.Platform;
  private readonly textScaleReader?: () => number;
  private readonly listeners = new Set<(appearance: SystemAppearance) => void>();
  private readonly nativeListener = (): void => this.notify();
  private monitor: { kill(): void } | null = null;
  private cachedTextScale = 1;
  private accent?: string;
  private foreground?: string;
  private background?: string;

  constructor(private readonly options: AppearanceOptions) {
    this.platform = options.platform ?? process.platform;
    if (options.readTextScale) this.textScaleReader = options.readTextScale;
    if (options.accent !== undefined) this.accent = options.accent;
    if (options.foreground !== undefined) this.foreground = options.foreground;
    if (options.background !== undefined) this.background = options.background;
    if (this.platform === 'linux') {
      this.cachedTextScale = (this.textScaleReader ?? defaultReadTextScale)();
    }
  }

  /** Apply selected theme polarity to Electron nativeTheme. */
  applyColorTheme(theme: ColorThemeId): void {
    this.options.nativeTheme.themeSource = themeSourceForColorTheme(theme);
    this.notify();
  }

  async get(): Promise<SystemAppearance> {
    const appearance: SystemAppearance = {
      dark: this.options.nativeTheme.shouldUseDarkColors,
      highContrast: this.options.nativeTheme.shouldUseHighContrastColors,
      textScale: this.platform === 'linux' ? this.cachedTextScale : 1
    };
    if (this.accent !== undefined) appearance.accent = this.accent;
    if (this.foreground !== undefined) appearance.foreground = this.foreground;
    if (this.background !== undefined) appearance.background = this.background;
    return appearance;
  }

  subscribe(onChange: (appearance: SystemAppearance) => void): () => void {
    this.listeners.add(onChange);
    this.options.nativeTheme.on('updated', this.nativeListener);
    if (this.platform === 'linux' && (this.options.readTextScale || this.options.monitorSpawn)) {
      this.startLinuxMonitor();
    }
    void this.get().then(onChange);
    return () => {
      this.listeners.delete(onChange);
      if (this.listeners.size === 0) {
        this.options.nativeTheme.removeListener('updated', this.nativeListener);
        this.stopLinuxMonitor();
      }
    };
  }

  private startLinuxMonitor(): void {
    if (this.monitor) return;
    const spawner = this.options.monitorSpawn;
    if (!spawner) return;
    try {
      const child = spawner('gsettings', ['monitor', 'org.gnome.desktop.interface'], {
        stdio: ['ignore', 'pipe', 'ignore']
      });
      child.on('data', () => {
        this.cachedTextScale = (this.textScaleReader ?? defaultReadTextScale)();
        this.notify();
      });
      this.monitor = child;
    } catch {
      this.monitor = null;
    }
  }

  private stopLinuxMonitor(): void {
    if (!this.monitor) return;
    try {
      this.monitor.kill();
    } catch {
      // ignore
    }
    this.monitor = null;
  }

  private notify(): void {
    void this.get().then((appearance) => {
      for (const listener of this.listeners) listener(appearance);
    });
  }
}

/** Create default Linux monitor spawner (used only when platform is linux). */
export const defaultMonitorSpawn: MonitorSpawn = (command, args, options) =>
  spawn(command, args, options);
