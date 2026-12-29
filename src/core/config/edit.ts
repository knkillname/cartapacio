/**
 * Format-preserving, span/line-based updates to `cartapacio.toml`.
 *
 * Only the targeted key/value or table key is changed. Comments, unrelated
 * settings, unknown keys, and surrounding formatting remain in place. Callers
 * write the returned content atomically through a storage adapter.
 */

import {
  CONFIG_FILE_NAME,
  DEFAULT_CONFIG_TEMPLATE,
  parseNotebookConfig,
  type NotebookConfigLoad
} from './toml.js';
import { emptyProductivityLayoutConfig } from '../productivity/layout.js';
import { isTrashRetentionToken, type TrashRetentionToken } from '../storage/trash-retention.js';
import {
  contentPathIsIgnored,
  folderPathIsIgnored,
  normalizeFolderPath,
  normalizeMarkdownPath
} from './paths.js';

/** One explicit configuration change requested by the UI. */
export type ConfigEdit =
  | {
      /** Documented `kind` property value. */
      kind: 'set-initial-page';
      /** Documented `path` property value. */
      path: string | null;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'add-ignored-folder';
      /** Documented `path` property value. */
      path: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'remove-ignored-folder';
      /** Documented `path` property value. */
      path: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'set-journal-folder';
      /** Documented `path` property value. */
      path: string | null;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'set-page-template';
      /** Documented `path` property value. */
      path: string | null;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'set-capability-override';
      /** Documented `id` property value. */
      id: string;
      /** Documented `enabled` property value. */
      enabled: boolean;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'remove-capability-override';
      /** Documented `id` property value. */
      id: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'set-plugin-override';
      /** Documented `id` property value. */
      id: string;
      /** Documented `enabled` property value. */
      enabled: boolean;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'remove-plugin-override';
      /** Documented `id` property value. */
      id: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'set-productivity-layout';
      /** Documented `layout` property value. */
      layout: {
        /** Documented `inbox` property value. */
        inbox: string;
        /** Documented `actions` property value. */
        actions: string;
        /** Documented `waiting` property value. */
        waiting: string;
        /** Documented `someday` property value. */
        someday: string;
        /** Documented `projectsFolder` property value. */
        projectsFolder: string;
      };
    }
  | {
      /** Set or clear the discrete automatic Trash retention period. */
      kind: 'set-trash-retention';
      /** Allowed retention token, or null to disable automatic emptying. */
      retention: TrashRetentionToken | null;
    };

/** Result of applying a config edit. */
export type ConfigEditResult =
  | {
      /** Documented `ok` property value. */
      ok: true;
      /** Documented `changed` property value. */
      changed: boolean;
      /** Documented `contents` property value. */
      contents: string;
      /** Documented `load` property value. */
      load: NotebookConfigLoad;
    }
  | {
      /** Documented `ok` property value. */
      ok: false;
      /** Documented `error` property value. */
      error: {
        /** Documented `key` property value. */
        key: string;
        /** Documented `message` property value. */
        message: string;
      };
    };

/** Whether an edit should create a missing config file. */
function createsFile(edit: ConfigEdit): boolean {
  switch (edit.kind) {
    case 'set-initial-page':
    case 'set-journal-folder':
    case 'set-page-template':
      return edit.path !== null;
    case 'add-ignored-folder':
    case 'set-capability-override':
    case 'set-plugin-override':
    case 'set-productivity-layout':
      return true;
    case 'set-trash-retention':
      return edit.retention !== null;
    default:
      return false;
  }
}

/** Apply one format-preserving edit to existing config text or null when absent. */
export function applyConfigEdit(existing: string | null, edit: ConfigEdit): ConfigEditResult {
  if (existing === null && !createsFile(edit)) {
    return {
      ok: true,
      changed: false,
      contents: '',
      load: { config: emptyConfig(), diagnostics: [] }
    };
  }
  const source = existing ?? DEFAULT_CONFIG_TEMPLATE;
  const parsed = parseNotebookConfig(source);
  if (!parsed.ok) {
    return { ok: false, error: { key: CONFIG_FILE_NAME, message: parsed.error.message } };
  }
  const lines = source.split('\n');
  let changed = false;
  switch (edit.kind) {
    case 'set-initial-page': {
      if (edit.path === null) {
        changed = removeTopLevelKey(lines, 'initial_page');
      } else {
        const normalized = normalizeMarkdownPath(edit.path);
        if (!normalized.ok)
          return invalid('initial_page', 'path must be a valid notebook-relative Markdown path');
        if (contentPathIsIgnored(normalized.path, parsed.load.config.ignoredFolders)) {
          return invalid('initial_page', 'path is inside an ignored folder');
        }
        changed = setTopLevelString(lines, 'initial_page', normalized.path);
      }
      break;
    }
    case 'set-journal-folder': {
      if (edit.path === null) {
        changed = removeSectionKey(lines, 'journal', 'folder');
      } else {
        const normalized = normalizeFolderPath(edit.path);
        if (!normalized.ok)
          return invalid('journal.folder', 'folder must be a valid notebook-relative path');
        if (folderPathIsIgnored(normalized.path, parsed.load.config.ignoredFolders)) {
          return invalid('journal.folder', 'folder is inside an ignored folder');
        }
        changed = setSectionValue(lines, 'journal', 'folder', JSON.stringify(normalized.path));
      }
      break;
    }
    case 'set-page-template': {
      if (edit.path === null) {
        changed = removeSectionKey(lines, 'page', 'template');
      } else {
        const normalized = normalizeMarkdownPath(edit.path);
        if (!normalized.ok)
          return invalid('page.template', 'path must be a valid notebook-relative Markdown path');
        if (contentPathIsIgnored(normalized.path, parsed.load.config.ignoredFolders)) {
          return invalid('page.template', 'path is inside an ignored folder');
        }
        changed = setSectionValue(lines, 'page', 'template', JSON.stringify(normalized.path));
      }
      break;
    }
    case 'add-ignored-folder':
    case 'remove-ignored-folder': {
      const normalized = normalizeFolderPath(edit.path);
      if (!normalized.ok)
        return invalid('ignored_folders', 'folder must be a valid notebook-relative path');
      const current = [...parsed.load.config.ignoredFolders];
      const exists = current.includes(normalized.path);
      if (edit.kind === 'add-ignored-folder') {
        if (exists) return { ok: true, changed: false, contents: source, load: parsed.load };
        current.push(normalized.path);
      } else {
        if (!exists) return { ok: true, changed: false, contents: source, load: parsed.load };
        current.splice(current.indexOf(normalized.path), 1);
      }
      current.sort();
      const value = `[${current.map((p) => JSON.stringify(p)).join(', ')}]`;
      changed = setTopLevelValue(lines, 'ignored_folders', value);
      break;
    }
    case 'set-capability-override': {
      validateOverrideId(edit.id);
      changed = setSectionValue(lines, 'capabilities', edit.id, String(edit.enabled));
      break;
    }
    case 'remove-capability-override': {
      validateOverrideId(edit.id);
      changed = removeSectionKey(lines, 'capabilities', edit.id);
      break;
    }
    case 'set-plugin-override': {
      validateOverrideId(edit.id);
      changed = setSectionValue(lines, 'plugins', edit.id, String(edit.enabled));
      break;
    }
    case 'remove-plugin-override': {
      validateOverrideId(edit.id);
      changed = removeSectionKey(lines, 'plugins', edit.id);
      break;
    }
    case 'set-productivity-layout': {
      const normalized: {
        /** Documented `inbox` property value. */
        inbox: string;
        /** Documented `actions` property value. */
        actions: string;
        /** Documented `waiting` property value. */
        waiting: string;
        /** Documented `someday` property value. */
        someday: string;
        /** Documented `projectsFolder` property value. */
        projectsFolder: string;
      } = { inbox: '', actions: '', waiting: '', someday: '', projectsFolder: '' };
      for (const field of ['inbox', 'actions', 'waiting', 'someday'] as const) {
        const result = normalizeMarkdownPath(edit.layout[field].normalize('NFC'));
        if (!result.ok) {
          return invalid(
            `productivity.${field}`,
            'path must be a valid notebook-relative Markdown path'
          );
        }
        if (contentPathIsIgnored(result.path, parsed.load.config.ignoredFolders)) {
          return invalid(`productivity.${field}`, 'path is inside an ignored folder');
        }
        normalized[field] = result.path;
      }
      const folder = normalizeFolderPath(edit.layout.projectsFolder.normalize('NFC'));
      if (!folder.ok) {
        return invalid(
          'productivity.projects_folder',
          'folder must be a valid notebook-relative path'
        );
      }
      if (folderPathIsIgnored(folder.path, parsed.load.config.ignoredFolders)) {
        return invalid('productivity.projects_folder', 'folder is inside an ignored folder');
      }
      normalized.projectsFolder = folder.path;
      for (const field of ['inbox', 'actions', 'waiting', 'someday'] as const) {
        changed =
          setSectionValue(lines, 'productivity', field, JSON.stringify(normalized[field])) ||
          changed;
      }
      changed =
        setSectionValue(
          lines,
          'productivity',
          'projects_folder',
          JSON.stringify(normalized.projectsFolder)
        ) || changed;
      break;
    }
    case 'set-trash-retention': {
      if (edit.retention === null) {
        changed = removeSectionKey(lines, 'trash', 'retention');
      } else if (!isTrashRetentionToken(edit.retention)) {
        return invalid('trash.retention', 'retention must be one of 1h, 1d, 3d, 7d, 14d, 30d');
      } else {
        changed = setSectionValue(lines, 'trash', 'retention', JSON.stringify(edit.retention));
      }
      break;
    }
  }
  if (!changed) return { ok: true, changed: false, contents: source, load: parsed.load };
  const contents = ensureTrailingNewline(lines.join('\n'));
  const reparsed = parseNotebookConfig(contents);
  if (!reparsed.ok)
    return { ok: false, error: { key: CONFIG_FILE_NAME, message: reparsed.error.message } };
  return { ok: true, changed: true, contents, load: reparsed.load };
}

/** Documented `emptyConfig`. */
function emptyConfig() {
  return parseNotebookConfig('').ok
    ? (
        parseNotebookConfig('') as {
          /** Documented `ok` property value. */
          ok: true;
          /** Documented `load` property value. */
          load: NotebookConfigLoad;
        }
      ).load.config
    : {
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

/** Documented `invalid`. */
function invalid(key: string, message: string): ConfigEditResult {
  return { ok: false, error: { key, message } };
}

/** Documented `validateOverrideId`. */
function validateOverrideId(id: string): void {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(id)) {
    throw new Error(`Invalid override identifier: ${id}`);
  }
}

/** Documented `ensureTrailingNewline`. */
function ensureTrailingNewline(text: string): string {
  return text.endsWith('\n') ? text : `${text}\n`;
}

/** Documented `escapeRegExp`. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/** Find a top-level `key = value` line before the first section header. */
function findTopLevelKey(lines: string[], key: string): number {
  const expression = new RegExp(`^\\s*${escapeRegExp(key)}\\s*=`, 'u');
  for (let index = 0; index < lines.length; index += 1) {
    if (/^\s*\[/u.test(lines[index] ?? '')) break;
    if (expression.test(lines[index] ?? '')) return index;
  }
  return -1;
}

/** Replace a top-level value, preserving an inline trailing comment. */
function setTopLevelValue(lines: string[], key: string, rendered: string): boolean {
  const index = findTopLevelKey(lines, key);
  if (index >= 0) {
    const line = lines[index] ?? '';
    const match = new RegExp(`^(\\s*${escapeRegExp(key)}\\s*=\\s*)(.*?)(\\s+#.*)?$`, 'u').exec(
      line
    );
    if (!match) return false;
    const next = `${match[1] ?? ''}${rendered}${match[3] ?? ''}`;
    if (next === line) return false;
    lines[index] = next;
    return true;
  }
  const firstSection = lines.findIndex((line) => /^\s*\[/u.test(line));
  const insertAt = firstSection >= 0 ? firstSection : lines.length;
  const prefix = insertAt > 0 && lines[insertAt - 1] !== '' ? [''] : [];
  lines.splice(insertAt, 0, ...prefix, `${key} = ${rendered}`);
  return true;
}

/** Documented `setTopLevelString`. */
function setTopLevelString(lines: string[], key: string, value: string): boolean {
  return setTopLevelValue(lines, key, JSON.stringify(value));
}

/** Documented `removeTopLevelKey`. */
function removeTopLevelKey(lines: string[], key: string): boolean {
  const index = findTopLevelKey(lines, key);
  if (index < 0) return false;
  lines.splice(index, 1);
  return true;
}

/** Documented `SectionRange` contract. */
interface SectionRange {
  /** Documented `header` property value. */
  header: number;
  /** Documented `end` property value. */
  end: number;
}

/** Locate a table section's header and body range (excluding following section). */
function findSection(lines: string[], section: string): SectionRange | null {
  const headerExpression = new RegExp(`^\\s*\\[${escapeRegExp(section)}\\]\\s*(?:#.*)?$`, 'u');
  const header = lines.findIndex((line) => headerExpression.test(line));
  if (header < 0) return null;
  let end = lines.length;
  for (let index = header + 1; index < lines.length; index += 1) {
    if (/^\s*\[/u.test(lines[index] ?? '')) {
      end = index;
      break;
    }
  }
  return { header, end };
}

/** Set or replace a key inside a table section, creating the section if absent. */
function setSectionValue(lines: string[], section: string, key: string, rendered: string): boolean {
  const range = findSection(lines, section);
  const keyExpression = new RegExp(`^(\\s*${escapeRegExp(key)}\\s*=\\s*)(.*?)(\\s+#.*)?$`, 'u');
  if (range) {
    for (let index = range.header + 1; index < range.end; index += 1) {
      const line = lines[index] ?? '';
      if (!keyExpression.test(line)) continue;
      const match = keyExpression.exec(line);
      const next = `${match?.[1] ?? ''}${rendered}${match?.[3] ?? ''}`;
      if (next === line) return false;
      lines[index] = next;
      return true;
    }
    let insertAt = range.end;
    while (insertAt > range.header + 1 && (lines[insertAt - 1] ?? '').trim() === '') insertAt -= 1;
    lines.splice(insertAt, 0, `${key} = ${rendered}`);
    return true;
  }
  if (lines.length > 0 && lines[lines.length - 1] !== '') lines.push('');
  lines.push(`[${section}]`, `${key} = ${rendered}`);
  return true;
}

/** Remove a key inside a table section, leaving unrelated lines/comments intact. */
function removeSectionKey(lines: string[], section: string, key: string): boolean {
  const range = findSection(lines, section);
  if (!range) return false;
  const keyExpression = new RegExp(`^\\s*${escapeRegExp(key)}\\s*=`, 'u');
  for (let index = range.header + 1; index < range.end; index += 1) {
    if (keyExpression.test(lines[index] ?? '')) {
      lines.splice(index, 1);
      return true;
    }
  }
  return false;
}
