/**
 * Optional notebook-local configuration stored in `cartapacio.toml`.
 *
 * Unknown keys are ignored. Invalid known values become per-key diagnostics
 * while unrelated valid settings still apply. Malformed TOML is reported as a
 * fatal parse error and never modifies the file.
 */

import { parse } from 'smol-toml';
import type { RelPath } from '../model/paths.js';
import {
  emptyProductivityLayoutConfig,
  type ProductivityLayoutConfig
} from '../productivity/layout.js';
import { isTrashRetentionToken, type TrashRetentionToken } from '../storage/trash-retention.js';
import {
  contentPathIsIgnored,
  folderPathIsIgnored,
  normalizeFolderPath,
  normalizeMarkdownPath,
  type ConfigPathProblem
} from './paths.js';

/** Name of the optional notebook configuration file. */
export const CONFIG_FILE_NAME = 'cartapacio.toml';

/** Default relative journal folder. */
export const DEFAULT_JOURNAL_FOLDER = 'Journal';

/** Default configuration template written when a new notebook is created. */
export const DEFAULT_CONFIG_TEMPLATE = `# Cartapacio notebook configuration
# Settings in this file apply only to this notebook

# Open this page first when the notebook starts.
# Relative paths are relative to the notebook root; .md is optional.
# initial_page = "home.md"

# Relative folder paths hidden from the notebook without deleting files.
ignored_folders = []

# New pages keep their automatic title heading and append this page’s body
# [page]
# template = "Templates/Page.md"

# Folder for journal notes; the year/month/date layout is preserved.
[journal]
folder = "Journal"

# Optional per-notebook capability overrides. Uncomment to override Preferences;
# remove an override to inherit the app-wide preference again.
# [capabilities]
# mermaid = false

# Optional per-notebook overrides for notebook-scoped shell plugins. Uncomment
# to override Preferences; remove an override to inherit the app-wide default again.
# [plugins]
# tasks-explorer = false

# Optional productivity workflow layout. Configure it from the Productivity
# plugin setup or uncomment and adjust these notebook-relative paths.
# [productivity]
# inbox = "Productivity/Inbox.md"
# actions = "Productivity/Actions.md"
# waiting = "Productivity/Waiting.md"
# someday = "Productivity/Someday.md"
# projects_folder = "Projects"

# Optional automatic Trash emptying for the Trash plugin.
# Allowed values: "1h", "1d", "3d", "7d", "14d", "30d"; omit to disable.
# [trash]
# retention = "30d"
`;

/** Parsed and validated notebook configuration values. */
export interface NotebookConfig {
  /** Documented `initialPage` property value. */
  initialPage: RelPath | null;
  /** Documented `ignoredFolders` property value. */
  ignoredFolders: RelPath[];
  /** Documented `journalFolder` property value. */
  journalFolder: RelPath | null;
  /** Documented `pageTemplate` property value. */
  pageTemplate: RelPath | null;
  /** Documented `productivityLayout` property value. */
  productivityLayout: ProductivityLayoutConfig;
  /** Documented `capabilityOverrides` property value. */
  capabilityOverrides: Record<string, boolean>;
  /** Documented `pluginOverrides` property value. */
  pluginOverrides: Record<string, boolean>;
  /** Optional discrete automatic Trash retention period; null disables it. */
  trashRetention: TrashRetentionToken | null;
}

/** Structured config problem kinds. */
export type ConfigProblem =
  | {
      /** Documented `kind` property value. */
      kind: 'expected-folder-array';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'folder-entry-not-string';
      /** Documented `position` property value. */
      position: number;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'folder-entry-invalid-path';
      /** Documented `position` property value. */
      position: number;
      /** Documented `problem` property value. */
      problem: ConfigPathProblem;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'expected-string-path';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'expected-string-folder-path';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'path-inside-ignored-folder';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'folder-inside-ignored-folder';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'invalid-path';
      /** Documented `problem` property value. */
      problem: ConfigPathProblem;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'expected-table';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'expected-boolean';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'invalid-trash-retention';
    };

/** One non-fatal configuration problem tied to a key. */
export interface ConfigDiagnostic {
  /** Documented `key` property value. */
  key: string;
  /** Documented `problem` property value. */
  problem: ConfigProblem;
}

/** Result of loading config with diagnostics. */
export interface NotebookConfigLoad {
  /** Documented `config` property value. */
  config: NotebookConfig;
  /** Documented `diagnostics` property value. */
  diagnostics: ConfigDiagnostic[];
}

/** Error for malformed TOML. */
export interface NotebookConfigError {
  /** Documented `kind` property value. */
  kind: 'parse';
  /** Documented `message` property value. */
  message: string;
}

/** Return an empty default config. */
export function defaultNotebookConfig(): NotebookConfig {
  return {
    initialPage: null,
    ignoredFolders: [],
    journalFolder: null,
    pageTemplate: null,
    productivityLayout: emptyProductivityLayoutConfig(),
    capabilityOverrides: {},
    pluginOverrides: {},
    trashRetention: null
  };
}

/** Parse and validate TOML notebook configuration, returning null on malformed TOML. */
export function parseNotebookConfig(contents: string):
  | {
      /** Documented `ok` property value. */
      ok: true;
      /** Documented `load` property value. */
      load: NotebookConfigLoad;
    }
  | {
      /** Documented `ok` property value. */
      ok: false;
      /** Documented `error` property value. */
      error: NotebookConfigError;
    } {
  let table: Record<string, unknown>;
  try {
    table = parse(contents) as Record<string, unknown>;
  } catch (error) {
    return {
      ok: false,
      error: { kind: 'parse', message: error instanceof Error ? error.message : 'Invalid TOML' }
    };
  }
  const diagnostics: ConfigDiagnostic[] = [];
  const ignoredFolders = parseIgnoredFolders(table.ignored_folders, diagnostics);
  const initialPage = parsePagePath(
    table,
    'initial_page',
    'initial_page',
    ignoredFolders,
    diagnostics
  );
  const journalFolder = parseJournalFolder(table, ignoredFolders, diagnostics);
  const pageTemplate = parsePageTemplate(table, ignoredFolders, diagnostics);
  const productivityLayout = parseProductivityLayout(table, ignoredFolders, diagnostics);
  const capabilityOverrides = parseOverrides(table.capabilities, 'capabilities', diagnostics);
  const pluginOverrides = parseOverrides(table.plugins, 'plugins', diagnostics);
  const trashRetention = parseTrashRetentionConfig(table, diagnostics);
  return {
    ok: true,
    load: {
      config: {
        initialPage,
        ignoredFolders,
        journalFolder,
        pageTemplate,
        productivityLayout,
        capabilityOverrides,
        pluginOverrides,
        trashRetention
      },
      diagnostics
    }
  };
}

/** Parse optional `[trash] retention` using only the allowed discrete tokens. */
function parseTrashRetentionConfig(
  table: Record<string, unknown>,
  diagnostics: ConfigDiagnostic[]
): TrashRetentionToken | null {
  const section = readSection(table, 'trash', 'trash', diagnostics);
  if (!section) return null;
  const value = section.retention;
  if (value === undefined) return null;
  if (!isTrashRetentionToken(value)) {
    diagnostics.push({ key: 'trash.retention', problem: { kind: 'invalid-trash-retention' } });
    return null;
  }
  return value;
}

/** Parse top-level ignored_folders entries individually. */
function parseIgnoredFolders(value: unknown, diagnostics: ConfigDiagnostic[]): RelPath[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    diagnostics.push({ key: 'ignored_folders', problem: { kind: 'expected-folder-array' } });
    return [];
  }
  const folders: RelPath[] = [];
  value.forEach((entry, index) => {
    const position = index + 1;
    if (typeof entry !== 'string') {
      diagnostics.push({
        key: 'ignored_folders',
        problem: { kind: 'folder-entry-not-string', position }
      });
      return;
    }
    const normalized = normalizeFolderPath(entry);
    if (!normalized.ok) {
      diagnostics.push({
        key: 'ignored_folders',
        problem: { kind: 'folder-entry-invalid-path', position, problem: normalized.problem }
      });
      return;
    }
    if (!folders.includes(normalized.path)) folders.push(normalized.path);
  });
  return folders;
}

/** Parse a top-level string Markdown path setting. */
function parsePagePath(
  table: Record<string, unknown>,
  property: string,
  key: string,
  ignoredFolders: RelPath[],
  diagnostics: ConfigDiagnostic[]
): RelPath | null {
  const value = table[property];
  if (value === undefined) return null;
  if (typeof value !== 'string') {
    diagnostics.push({ key, problem: { kind: 'expected-string-path' } });
    return null;
  }
  const normalized = normalizeMarkdownPath(value);
  if (!normalized.ok) {
    diagnostics.push({ key, problem: { kind: 'invalid-path', problem: normalized.problem } });
    return null;
  }
  if (contentPathIsIgnored(normalized.path, ignoredFolders)) {
    diagnostics.push({ key, problem: { kind: 'path-inside-ignored-folder' } });
    return null;
  }
  return normalized.path;
}

/** Read an optional TOML section table. */
function readSection(
  table: Record<string, unknown>,
  name: string,
  key: string,
  diagnostics: ConfigDiagnostic[]
): Record<string, unknown> | null {
  const value = table[name];
  if (value === undefined) return null;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    diagnostics.push({ key, problem: { kind: 'expected-table' } });
    return null;
  }
  return value as Record<string, unknown>;
}

/** Parse `[journal] folder`. */
function parseJournalFolder(
  table: Record<string, unknown>,
  ignoredFolders: RelPath[],
  diagnostics: ConfigDiagnostic[]
): RelPath | null {
  const section = readSection(table, 'journal', 'journal', diagnostics);
  if (!section) return null;
  const value = section.folder;
  if (value === undefined) return null;
  if (typeof value !== 'string') {
    diagnostics.push({ key: 'journal.folder', problem: { kind: 'expected-string-folder-path' } });
    return null;
  }
  const normalized = normalizeFolderPath(value);
  if (!normalized.ok) {
    diagnostics.push({
      key: 'journal.folder',
      problem: { kind: 'invalid-path', problem: normalized.problem }
    });
    return null;
  }
  if (folderPathIsIgnored(normalized.path, ignoredFolders)) {
    diagnostics.push({ key: 'journal.folder', problem: { kind: 'folder-inside-ignored-folder' } });
    return null;
  }
  return normalized.path;
}

/** Parse `[page] template`. */
function parsePageTemplate(
  table: Record<string, unknown>,
  ignoredFolders: RelPath[],
  diagnostics: ConfigDiagnostic[]
): RelPath | null {
  const section = readSection(table, 'page', 'page', diagnostics);
  if (!section) return null;
  const value = section.template;
  if (value === undefined) return null;
  if (typeof value !== 'string') {
    diagnostics.push({ key: 'page.template', problem: { kind: 'expected-string-path' } });
    return null;
  }
  const normalized = normalizeMarkdownPath(value);
  if (!normalized.ok) {
    diagnostics.push({
      key: 'page.template',
      problem: { kind: 'invalid-path', problem: normalized.problem }
    });
    return null;
  }
  if (contentPathIsIgnored(normalized.path, ignoredFolders)) {
    diagnostics.push({ key: 'page.template', problem: { kind: 'path-inside-ignored-folder' } });
    return null;
  }
  return normalized.path;
}

/** Parse `[productivity]` layout note and folder paths key by key. */
function parseProductivityLayout(
  table: Record<string, unknown>,
  ignoredFolders: RelPath[],
  diagnostics: ConfigDiagnostic[]
): ProductivityLayoutConfig {
  const layout = emptyProductivityLayoutConfig();
  const section = readSection(table, 'productivity', 'productivity', diagnostics);
  if (!section) return layout;
  for (const field of ['inbox', 'actions', 'waiting', 'someday'] as const) {
    const value = section[field];
    if (value === undefined) continue;
    const key = `productivity.${field}`;
    if (typeof value !== 'string') {
      diagnostics.push({ key, problem: { kind: 'expected-string-path' } });
      continue;
    }
    const normalized = normalizeMarkdownPath(value);
    if (!normalized.ok) {
      diagnostics.push({ key, problem: { kind: 'invalid-path', problem: normalized.problem } });
      continue;
    }
    if (contentPathIsIgnored(normalized.path, ignoredFolders)) {
      diagnostics.push({ key, problem: { kind: 'path-inside-ignored-folder' } });
      continue;
    }
    layout[field] = normalized.path;
  }
  const folderValue = section.projects_folder;
  if (folderValue !== undefined) {
    const key = 'productivity.projects_folder';
    if (typeof folderValue !== 'string') {
      diagnostics.push({ key, problem: { kind: 'expected-string-folder-path' } });
    } else {
      const normalized = normalizeFolderPath(folderValue);
      if (!normalized.ok) {
        diagnostics.push({ key, problem: { kind: 'invalid-path', problem: normalized.problem } });
      } else if (folderPathIsIgnored(normalized.path, ignoredFolders)) {
        diagnostics.push({ key, problem: { kind: 'folder-inside-ignored-folder' } });
      } else {
        layout.projectsFolder = normalized.path;
      }
    }
  }
  return layout;
}

/** Parse a `[capabilities]` or `[plugins]` boolean override table. */
function parseOverrides(
  value: unknown,
  key: string,
  diagnostics: ConfigDiagnostic[]
): Record<string, boolean> {
  const overrides: Record<string, boolean> = {};
  if (value === undefined) return overrides;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    diagnostics.push({ key, problem: { kind: 'expected-table' } });
    return overrides;
  }
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw !== 'boolean') {
      diagnostics.push({ key: `${key}.${id}`, problem: { kind: 'expected-boolean' } });
      continue;
    }
    overrides[id] = raw;
  }
  return overrides;
}
