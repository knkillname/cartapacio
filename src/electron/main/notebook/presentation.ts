/** Pure presentation/config helpers for NotebookService snapshots. */

import { createHash } from 'node:crypto';

import {
  parseNotebookConfig,
  type NotebookConfig,
  type NotebookConfigLoad
} from '../../../core/config/toml.js';
import { asRelPath } from '../../../core/model/paths.js';
import type { NotebookConfigDto, NotebookSnapshotDto, PageDto } from '../../../core/model/app.js';
import type { PageNode, WorkspaceId } from '../../../core/model/types.js';
import type { NotebookSettings } from '../../../core/features/settings.js';
import type { NodeStorageAdapter } from '../adapters/node-storage.js';

export function normalizeDiagnostics(load: NotebookConfigLoad): { key: string; kind: string }[] {
  return load.diagnostics.map((d) => ({ key: d.key, kind: d.problem.kind }));
}

export async function loadWorkspaceConfig(storage: NodeStorageAdapter): Promise<{
  raw: string | null;
  configLoad: NotebookConfigLoad;
  diagnostics: { key: string; kind: string }[];
}> {
  let raw: string | null = null;
  try {
    const stat = await storage.stat(asRelPath('cartapacio.toml'));
    if (stat?.kind === 'file') raw = await storage.readText(asRelPath('cartapacio.toml'));
  } catch {
    raw = null;
  }
  if (raw === null) {
    const parsed = parseNotebookConfig('');
    if (!parsed.ok) throw new Error('default config parse failed');
    return { raw: null, configLoad: parsed.load, diagnostics: [] };
  }
  const parsed = parseNotebookConfig(raw);
  if (!parsed.ok) {
    const fallback = parseNotebookConfig('');
    if (!fallback.ok) throw new Error('default config parse failed');
    return {
      raw,
      configLoad: fallback.load,
      diagnostics: [{ key: 'cartapacio.toml', kind: 'parse-error' }]
    };
  }
  return { raw, configLoad: parsed.load, diagnostics: normalizeDiagnostics(parsed.load) };
}

export function buildPageDtos(
  nodes: readonly PageNode[],
  titles: Map<string, string>,
  fallbackTitle: (title: string, basePath: PageNode['basePath']) => string
): PageDto[] {
  return nodes.map((node) => ({
    basePath: node.basePath,
    contentPath: asRelPath(`${node.basePath}.md`),
    name: node.name,
    title: titles.get(node.basePath) ?? fallbackTitle('', node.basePath),
    pending: !node.hasContentFile,
    hasContentFile: node.hasContentFile,
    subpages: buildPageDtos(node.subpages, titles, fallbackTitle)
  }));
}

export function buildConfigDto(
  config: NotebookConfig,
  settings: NotebookSettings,
  diagnostics: { key: string; kind: string }[]
): NotebookConfigDto {
  return {
    initialPage: config.initialPage,
    ignoredFolders: [...config.ignoredFolders],
    journalFolder: settings.journalFolder,
    pageTemplate: config.pageTemplate,
    productivityLayout: { ...config.productivityLayout },
    capabilityOverrides: { ...config.capabilityOverrides },
    pluginOverrides: { ...config.pluginOverrides },
    diagnostics,
    activeFeatures: [...settings.features.active],
    activePlugins: [...settings.plugins.active],
    capabilityOverrideIds: [...settings.capabilityOverrides],
    pluginOverrideIds: [...settings.pluginOverrides],
    trashRetention: config.trashRetention
  };
}

export function buildSnapshot(
  workspace: {
    id: WorkspaceId;
    root: string;
    rootName: string;
    pages: PageNode[];
    titles: Map<string, string>;
    generation: number;
  },
  config: NotebookConfigDto,
  pageDtos: PageDto[]
): NotebookSnapshotDto {
  return {
    workspaceId: workspace.id,
    rootDisplayPath: workspace.root,
    rootName: workspace.rootName,
    pages: pageDtos,
    config,
    generation: workspace.generation,
    pageCount: workspace.pages.length
  };
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function workspaceKeyFor(root: string): string {
  return createHash('sha256').update(root).digest('hex').slice(0, 32);
}
