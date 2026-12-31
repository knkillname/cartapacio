/**
 * Compact per-page productivity summaries shared by the disposable workspace
 * index and overview projections. Reuses the shared lexical list/task scanner
 * and metadata parsers so indexed and fresh parses stay identical.
 */

import { scanTopLevelListItems } from '../document/lexical-list.js';
import { pageBaseFromContent, type RelPath } from '../model/paths.js';
import { pageDisplayTitle } from '../notebook/slug.js';
import {
  parseProjectMetadata,
  parseTaskText,
  type EnergyLevel,
  type ParsedTaskText,
  type ProductivityDiagnostic,
  type ProjectMetadata
} from './metadata.js';

/** Documented `ProductivityDiagnosticEntry` contract. */
export interface ProductivityDiagnosticEntry extends ProductivityDiagnostic {
  /** Documented `path` property value. */
  path: RelPath;
  /** Documented `lineNumber` property value. */
  lineNumber?: number;
}

/** Documented `ProductivityActionKind` type alias. */
export type ProductivityActionKind = 'next' | 'waiting' | 'scheduled';

/** Documented `ProductivityAction` contract. */
export interface ProductivityAction {
  /** Documented `notePath` property value. */
  notePath: RelPath;
  /** Documented `noteTitle` property value. */
  noteTitle: string;
  /** Documented `sourceKind` property value. */
  sourceKind: 'project' | 'actions' | 'waiting';
  /** Documented `kind` property value. */
  kind: ProductivityActionKind;
  /** Documented `text` property value. */
  text: string;
  /** Documented `lineNumber` property value. */
  lineNumber: number;
  /** Documented `blockStart` property value. */
  blockStart: number;
  /** Documented `blockEnd` property value. */
  blockEnd: number;
  /** Documented `blockText` property value. */
  blockText: string;
  /** Documented `markerStart` property value. */
  markerStart: number;
  /** Documented `markerEnd` property value. */
  markerEnd: number;
  /** Documented `contexts` property value. */
  contexts: string[];
  /** Documented `minutes` property value. */
  minutes: number | null;
  /** Documented `energy` property value. */
  energy: EnergyLevel | null;
  /** Documented `waiting` property value. */
  waiting: boolean;
  /** Documented `followUp` property value. */
  followUp: string | null;
  /** Documented `scheduled` property value. */
  scheduled: string | null;
  /** Documented `diagnostics` property value. */
  diagnostics: ProductivityDiagnostic[];
}

/** Cached project metadata, active project actions, and diagnostics for one page. */
export interface ProductivityPageSummary {
  /** Content path of the summarized page. */
  path: RelPath;
  /** Display title derived from the page base path. */
  title: string;
  /** Valid project metadata when present. */
  project: ProjectMetadata | null;
  /** Malformed project metadata diagnostic when present. */
  projectDiagnostic: ProductivityDiagnostic | null;
  /** Parsed unchecked actions for active projects in source order. */
  actions: ProductivityAction[];
}

/** Build one action projection and collect annotation diagnostics. */
export function actionFromTask(
  notePath: RelPath,
  noteTitleValue: string,
  sourceKind: ProductivityAction['sourceKind'],
  item: ReturnType<typeof scanTopLevelListItems>[number],
  parsed: ParsedTaskText,
  forceWaiting: boolean,
  diagnostics: ProductivityDiagnosticEntry[]
): ProductivityAction {
  const metadata = parsed.metadata;
  let kind: ProductivityActionKind = 'next';
  if (metadata.waiting) kind = 'waiting';
  else if (metadata.scheduled !== null) kind = 'scheduled';
  else if (forceWaiting) kind = 'waiting';
  for (const diagnostic of parsed.diagnostics) {
    diagnostics.push({ ...diagnostic, path: notePath, lineNumber: item.lineNumber });
  }
  return {
    notePath,
    noteTitle: noteTitleValue,
    sourceKind,
    kind,
    text: parsed.text || item.content,
    lineNumber: item.lineNumber,
    blockStart: item.blockStart,
    blockEnd: item.blockEnd,
    blockText: item.blockText,
    markerStart: item.markerStart ?? 0,
    markerEnd: item.markerEnd ?? 0,
    contexts: [...metadata.contexts],
    minutes: metadata.minutes,
    energy: metadata.energy,
    waiting: metadata.waiting || forceWaiting,
    followUp: metadata.followUp,
    scheduled: metadata.scheduled,
    diagnostics: parsed.diagnostics
  };
}

/** Return unchecked top-level task items for one note body. */
export function taskItems(body: string): ReturnType<typeof scanTopLevelListItems> {
  return scanTopLevelListItems(body).filter(
    (item) => item.task && !item.checked && item.markerStart !== null && item.markerEnd !== null
  );
}

/** Derive a lightweight summary for one parsed note without writing anything. */
export function extractProductivityPageSummary(
  path: RelPath,
  body: string,
  metadata: Record<string, unknown>
): ProductivityPageSummary {
  const base = pageBaseFromContent(path) ?? path;
  const title = pageDisplayTitle(base);
  const parsedProject = parseProjectMetadata(metadata);
  const actions: ProductivityAction[] = [];
  if (parsedProject.project?.status === 'active') {
    for (const item of taskItems(body)) {
      actions.push(
        actionFromTask(path, title, 'project', item, parseTaskText(item.content), false, [])
      );
    }
  }
  return {
    path,
    title,
    project: parsedProject.project,
    projectDiagnostic: parsedProject.diagnostic,
    actions
  };
}

/** Clone cached actions so overview callers cannot mutate summary state. */
export function cloneProductivityAction(action: ProductivityAction): ProductivityAction {
  return {
    ...action,
    contexts: [...action.contexts],
    diagnostics: action.diagnostics.map((diagnostic) => ({ ...diagnostic }))
  };
}
