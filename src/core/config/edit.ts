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
import {
  contentPathIsIgnored,
  folderPathIsIgnored,
  normalizeFolderPath,
  normalizeMarkdownPath
} from './paths.js';

/** One explicit configuration change requested by the UI. */
export type ConfigEdit =
  | { kind: 'set-initial-page'; path: string | null }
  | { kind: 'add-ignored-folder'; path: string }
  | { kind: 'remove-ignored-folder'; path: string }
  | { kind: 'set-journal-folder'; path: string | null }
  | { kind: 'set-page-template'; path: string | null }
  | { kind: 'set-capability-override'; id: string; enabled: boolean }
  | { kind: 'remove-capability-override'; id: string }
  | { kind: 'set-plugin-override'; id: string; enabled: boolean }
  | { kind: 'remove-plugin-override'; id: string }
  | {
      kind: 'set-productivity-layout';
      layout: {
        inbox: string;
        actions: string;
        waiting: string;
        someday: string;
        projectsFolder: string;
      };
    };

/** Result of applying a config edit. */
export type ConfigEditResult =
  | { ok: true; changed: boolean; contents: string; load: NotebookConfigLoad }
  | { ok: false; error: { key: string; message: string } };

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
        inbox: string;
        actions: string;
        waiting: string;
        someday: string;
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
  }
  if (!changed) return { ok: true, changed: false, contents: source, load: parsed.load };
  const contents = ensureTrailingNewline(lines.join('\n'));
  const reparsed = parseNotebookConfig(contents);
  if (!reparsed.ok)
    return { ok: false, error: { key: CONFIG_FILE_NAME, message: reparsed.error.message } };
  return { ok: true, changed: true, contents, load: reparsed.load };
}

function emptyConfig() {
  return parseNotebookConfig('').ok
    ? (parseNotebookConfig('') as { ok: true; load: NotebookConfigLoad }).load.config
    : {
        initialPage: null,
        ignoredFolders: [],
        journalFolder: null,
        pageTemplate: null,
        productivityLayout: emptyProductivityLayoutConfig(),
        capabilityOverrides: {},
        pluginOverrides: {}
      };
}

function invalid(key: string, message: string): ConfigEditResult {
  return { ok: false, error: { key, message } };
}

function validateOverrideId(id: string): void {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(id)) {
    throw new Error(`Invalid override identifier: ${id}`);
  }
}

function ensureTrailingNewline(text: string): string {
  return text.endsWith('\n') ? text : `${text}\n`;
}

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

function setTopLevelString(lines: string[], key: string, value: string): boolean {
  return setTopLevelValue(lines, key, JSON.stringify(value));
}

function removeTopLevelKey(lines: string[], key: string): boolean {
  const index = findTopLevelKey(lines, key);
  if (index < 0) return false;
  lines.splice(index, 1);
  return true;
}

interface SectionRange {
  header: number;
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
