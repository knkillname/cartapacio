/**
 * Productivity layout paths, localized default suggestions, and pure path
 * validation. The configured layout is always explicit after first-time
 * setup; locale changes only affect future suggestions, never stored paths.
 */

import { asRelPath, type RelPath } from '../model/paths.js';
import {
  contentPathIsIgnored,
  folderPathIsIgnored,
  normalizeFolderPath,
  normalizeMarkdownPath,
  type ConfigPathProblem
} from '../config/paths.js';

/** All supported productivity layout fields in display order. */
export const PRODUCTIVITY_LAYOUT_FIELDS = [
  'inbox',
  'actions',
  'waiting',
  'someday',
  'projectsFolder'
] as const;

/** One configurable productivity layout field. */
export type ProductivityLayoutField = (typeof PRODUCTIVITY_LAYOUT_FIELDS)[number];

/** Complete, validated productivity layout paths. */
export interface ProductivityLayout {
  /** Documented `inbox` property value. */
  inbox: RelPath;
  /** Documented `actions` property value. */
  actions: RelPath;
  /** Documented `waiting` property value. */
  waiting: RelPath;
  /** Documented `someday` property value. */
  someday: RelPath;
  /** Documented `projectsFolder` property value. */
  projectsFolder: RelPath;
}

/** Raw editable productivity layout values used by first-time setup and settings. */
export interface ProductivityLayoutInput {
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
}

/** Per-key notebook configuration state for the productivity layout. */
export type ProductivityLayoutConfig = {
  [K in ProductivityLayoutField]: RelPath | null;
};

/** One invalid productivity layout field. */
export interface ProductivityLayoutProblem {
  /** Documented `field` property value. */
  field: ProductivityLayoutField;
  /** Documented `problem` property value. */
  problem:
    | ConfigPathProblem
    | {
        /** Documented `kind` property value. */
        kind: 'inside-ignored-folder';
      };
}

/** Validation result for a complete productivity layout. */
export type ProductivityLayoutValidation =
  | {
      /** Documented `ok` property value. */
      ok: true;
      /** Documented `layout` property value. */
      layout: ProductivityLayout;
    }
  | {
      /** Documented `ok` property value. */
      ok: false;
      /** Documented `problems` property value. */
      problems: ProductivityLayoutProblem[];
    };

/** Empty per-key layout config used when no `[productivity]` paths are set. */
export function emptyProductivityLayoutConfig(): ProductivityLayoutConfig {
  return {
    inbox: null,
    actions: null,
    waiting: null,
    someday: null,
    projectsFolder: null
  };
}

/** Localized default layout suggestions for all shipped interface locales. */
const SUGGESTED_LAYOUTS: Record<'en' | 'es' | 'fr' | 'de' | 'pt_BR' | 'it', ProductivityLayout> = {
  en: layout(
    'Productivity/Inbox.md',
    'Productivity/Actions.md',
    'Productivity/Waiting.md',
    'Productivity/Someday.md',
    'Projects'
  ),
  es: layout(
    'Productividad/Bandeja de entrada.md',
    'Productividad/Acciones.md',
    'Productividad/En espera.md',
    'Productividad/Algún día.md',
    'Proyectos'
  ),
  fr: layout(
    'Productivité/Boîte de réception.md',
    'Productivité/Actions.md',
    'Productivité/En attente.md',
    'Productivité/Plus tard.md',
    'Projets'
  ),
  de: layout(
    'Produktivität/Posteingang.md',
    'Produktivität/Aktionen.md',
    'Produktivität/Warten.md',
    'Produktivität/Irgendwann.md',
    'Projekte'
  ),
  pt_BR: layout(
    'Produtividade/Caixa de entrada.md',
    'Produtividade/Ações.md',
    'Produtividade/Aguardando.md',
    'Produtividade/Algum dia.md',
    'Projetos'
  ),
  it: layout(
    'Produttività/Posta in arrivo.md',
    'Produttività/Azioni.md',
    'Produttività/In attesa.md',
    'Produttività/Un giorno.md',
    'Progetti'
  )
};

/** Build a layout from raw Unicode-normalized paths. */
function layout(
  inbox: string,
  actions: string,
  waiting: string,
  someday: string,
  projectsFolder: string
): ProductivityLayout {
  return {
    inbox: asRelPath(inbox.normalize('NFC')),
    actions: asRelPath(actions.normalize('NFC')),
    waiting: asRelPath(waiting.normalize('NFC')),
    someday: asRelPath(someday.normalize('NFC')),
    projectsFolder: asRelPath(projectsFolder.normalize('NFC'))
  };
}

/** Resolve a locale to one of the shipped layout locales, falling back to English. */
export function productivityLayoutLocale(
  locale: string | null | undefined
): keyof typeof SUGGESTED_LAYOUTS {
  const raw = (locale ?? '').trim().replace(/-/gu, '_');
  if (raw === '') return 'en';
  const lower = raw.toLowerCase();
  if (lower === 'pt_br') return 'pt_BR';
  const base = lower.split('_')[0];
  if (base === 'es' || base === 'fr' || base === 'de' || base === 'it') return base;
  return 'en';
}

/** Return localized default layout suggestions for the active interface locale. */
export function suggestProductivityLayout(locale?: string | null): ProductivityLayout {
  const selected = SUGGESTED_LAYOUTS[productivityLayoutLocale(locale)];
  return { ...selected };
}

/** Return the layout as editable string fields for a setup/settings form. */
export function layoutToInput(
  layout: ProductivityLayout | ProductivityLayoutConfig
): ProductivityLayoutInput {
  return {
    inbox: layout.inbox ?? '',
    actions: layout.actions ?? '',
    waiting: layout.waiting ?? '',
    someday: layout.someday ?? '',
    projectsFolder: layout.projectsFolder ?? ''
  };
}

/** Validate all layout fields against notebook path and ignored-folder rules. */
export function validateProductivityLayout(
  input: ProductivityLayoutInput,
  ignoredFolders: readonly RelPath[]
): ProductivityLayoutValidation {
  const problems: ProductivityLayoutProblem[] = [];
  const noteFields = ['inbox', 'actions', 'waiting', 'someday'] as const;
  const normalized: Partial<ProductivityLayout> = {};
  for (const field of noteFields) {
    const result = normalizeMarkdownPath(input[field].normalize('NFC'));
    if (!result.ok) {
      problems.push({ field, problem: result.problem });
      continue;
    }
    if (contentPathIsIgnored(result.path, ignoredFolders)) {
      problems.push({ field, problem: { kind: 'inside-ignored-folder' } });
      continue;
    }
    normalized[field] = result.path;
  }
  const folder = normalizeFolderPath(input.projectsFolder.normalize('NFC'));
  if (!folder.ok) {
    problems.push({ field: 'projectsFolder', problem: folder.problem });
  } else if (folderPathIsIgnored(folder.path, ignoredFolders)) {
    problems.push({ field: 'projectsFolder', problem: { kind: 'inside-ignored-folder' } });
  } else {
    normalized.projectsFolder = folder.path;
  }
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, layout: normalized as ProductivityLayout };
}

/** Return a complete layout only when every configured field is present. */
export function completeProductivityLayout(
  config: ProductivityLayoutConfig
): ProductivityLayout | null {
  if (
    config.inbox === null ||
    config.actions === null ||
    config.waiting === null ||
    config.someday === null ||
    config.projectsFolder === null
  ) {
    return null;
  }
  return {
    inbox: config.inbox,
    actions: config.actions,
    waiting: config.waiting,
    someday: config.someday,
    projectsFolder: config.projectsFolder
  };
}

/** Return the layout fields that are currently missing from configuration. */
export function missingProductivityLayoutFields(
  config: ProductivityLayoutConfig
): ProductivityLayoutField[] {
  return PRODUCTIVITY_LAYOUT_FIELDS.filter((field) => config[field] === null);
}
