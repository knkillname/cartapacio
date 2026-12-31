/**
 * Pure productivity projections over visible notebook notes. Views are always
 * derived from current files; no shadow database or sidecar state is stored.
 */

import { parseNote, type Note } from '../document/note.js';
import { pageBaseFromContent, type RelPath } from '../model/paths.js';
import type { PageNode } from '../model/types.js';
import type { StorageAdapter } from '../ports/storage.js';
import { notePaths, pageDisplayTitle } from '../notebook/slug.js';
import type { ProductivityLayout } from './layout.js';
import { parseTaskText, scanTopLevelListItems } from './metadata.js';
import type { EnergyLevel, ProjectStatus } from './metadata.js';
import {
  actionFromTask,
  cloneProductivityAction,
  extractProductivityPageSummary,
  taskItems,
  type ProductivityAction,
  type ProductivityDiagnosticEntry,
  type ProductivityPageSummary
} from './summary.js';
import type { WorkspaceIndex } from '../notebook/workspace-index.js';

export type {
  ProductivityAction,
  ProductivityActionKind,
  ProductivityDiagnosticEntry
} from './summary.js';

/** Documented `ProductivityInboxItem` contract. */
export interface ProductivityInboxItem {
  /** Documented `notePath` property value. */
  notePath: RelPath;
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
}

/** Documented `ProductivityProject` contract. */
export interface ProductivityProject {
  /** Documented `path` property value. */
  path: RelPath;
  /** Documented `title` property value. */
  title: string;
  /** Documented `outcome` property value. */
  outcome: string;
  /** Documented `status` property value. */
  status: ProjectStatus;
  /** Documented `openTaskCount` property value. */
  openTaskCount: number;
  /** Documented `nextActionCount` property value. */
  nextActionCount: number;
  /** Documented `waitingCount` property value. */
  waitingCount: number;
  /** Documented `scheduledCount` property value. */
  scheduledCount: number;
  /** Documented `stalled` property value. */
  stalled: boolean;
}

/** Documented `ProductivitySomedayItem` contract. */
export interface ProductivitySomedayItem {
  /** Documented `notePath` property value. */
  notePath: RelPath;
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
}

/** Documented `ProductivityOverview` contract. */
export interface ProductivityOverview {
  /** Documented `inbox` property value. */
  inbox: ProductivityInboxItem[];
  /** Documented `nextActions` property value. */
  nextActions: ProductivityAction[];
  /** Documented `projects` property value. */
  projects: ProductivityProject[];
  /** Documented `waiting` property value. */
  waiting: ProductivityAction[];
  /** Documented `scheduled` property value. */
  scheduled: ProductivityAction[];
  /** Documented `someday` property value. */
  someday: ProductivitySomedayItem[];
  /** Documented `diagnostics` property value. */
  diagnostics: ProductivityDiagnosticEntry[];
}

/** Documented `NextActionFilters` contract. */
export interface NextActionFilters {
  /** Documented `context` property value. */
  context?: string | null;
  /** Documented `maxMinutes` property value. */
  maxMinutes?: number | null;
  /** Documented `energy` property value. */
  energy?: EnergyLevel | null;
}

/** Documented `FilteredNextActions` contract. */
export interface FilteredNextActions {
  /** Documented `matching` property value. */
  matching: ProductivityAction[];
  /** Documented `other` property value. */
  other: ProductivityAction[];
}

/** Documented `TodayView` contract. */
export interface TodayView {
  /** Documented `scheduledToday` property value. */
  scheduledToday: ProductivityAction[];
  /** Documented `scheduledOverdue` property value. */
  scheduledOverdue: ProductivityAction[];
  /** Documented `waitingDue` property value. */
  waitingDue: ProductivityAction[];
}

/** Documented `ReviewSignals` contract. */
export interface ReviewSignals {
  /** Documented `inboxCount` property value. */
  inboxCount: number;
  /** Documented `stalledProjects` property value. */
  stalledProjects: ProductivityProject[];
  /** Documented `waiting` property value. */
  waiting: ProductivityAction[];
  /** Documented `waitingDue` property value. */
  waitingDue: ProductivityAction[];
  /** Documented `scheduledToday` property value. */
  scheduledToday: ProductivityAction[];
  /** Documented `scheduledOverdue` property value. */
  scheduledOverdue: ProductivityAction[];
  /** Documented `upcomingScheduled` property value. */
  upcomingScheduled: ProductivityAction[];
  /** Documented `someday` property value. */
  someday: ProductivitySomedayItem[];
}

/** Documented `LoadedOptionalNote` contract. */
interface LoadedOptionalNote {
  /** Documented `note` property value. */
  note: Note | null;
  /** Documented `title` property value. */
  title: string;
}

/** Documented `noteTitle`. */
function noteTitle(_note: Note, path: RelPath): string {
  const base = pageBaseFromContent(path) ?? path;
  return pageDisplayTitle(base);
}

/** Documented `loadOptionalNote`. */
async function loadOptionalNote(
  storage: StorageAdapter,
  path: RelPath,
  now: string,
  diagnostics: ProductivityDiagnosticEntry[]
): Promise<LoadedOptionalNote> {
  const stat = await storage.stat(path);
  if (!stat) return { note: null, title: pageDisplayTitle(pageBaseFromContent(path) ?? path) };
  if (stat.kind !== 'file') {
    diagnostics.push({ path, code: 'invalid-project-metadata', field: 'note' });
    return { note: null, title: pageDisplayTitle(pageBaseFromContent(path) ?? path) };
  }
  const text = await storage.readText(path);
  const note = parseNote(text, '', now, now);
  if (!note) {
    diagnostics.push({ path, code: 'invalid-project-metadata', field: 'note' });
    return { note: null, title: pageDisplayTitle(pageBaseFromContent(path) ?? path) };
  }
  return { note, title: noteTitle(note, path) };
}

/** Apply one project summary to the overview with exact diagnostics/action counts. */
function applyProjectSummary(
  summary: ProductivityPageSummary,
  overview: ProductivityOverview
): void {
  const path = summary.path;
  if (summary.projectDiagnostic) {
    overview.diagnostics.push({ ...summary.projectDiagnostic, path });
  }
  if (!summary.project) return;
  const project = summary.project;
  const projectRecord: ProductivityProject = {
    path,
    title: summary.title,
    outcome: project.outcome,
    status: project.status,
    openTaskCount: 0,
    nextActionCount: 0,
    waitingCount: 0,
    scheduledCount: 0,
    stalled: false
  };
  if (project.status === 'active') {
    for (const cached of summary.actions) {
      const action = cloneProductivityAction(cached);
      for (const diagnostic of action.diagnostics) {
        overview.diagnostics.push({
          ...diagnostic,
          path,
          lineNumber: action.lineNumber
        });
      }
      projectRecord.openTaskCount += 1;
      if (action.kind === 'next') projectRecord.nextActionCount += 1;
      else if (action.kind === 'waiting') projectRecord.waitingCount += 1;
      else projectRecord.scheduledCount += 1;
      pushAction(overview, action);
    }
  }
  projectRecord.stalled =
    projectRecord.status === 'active' &&
    projectRecord.nextActionCount === 0 &&
    projectRecord.waitingCount === 0 &&
    projectRecord.scheduledCount === 0;
  overview.projects.push(projectRecord);
}

/** Read all visible notes and derive a complete productivity overview. */
export async function readProductivityOverview(
  storage: StorageAdapter,
  pages: readonly PageNode[],
  layout: ProductivityLayout,
  now: string,
  options: {
    /** Documented `shouldCancel` property value. */
    shouldCancel?: () => boolean;
    /** Optional workspace summary cache avoiding unrelated note reads. */
    workspaceIndex?: WorkspaceIndex;
  } = {}
): Promise<ProductivityOverview> {
  const overview: ProductivityOverview = {
    inbox: [],
    nextActions: [],
    projects: [],
    waiting: [],
    scheduled: [],
    someday: [],
    diagnostics: []
  };
  const visiblePaths = notePaths(pages);
  const processed = new Set<RelPath>();

  const inbox = await loadOptionalNote(storage, layout.inbox, now, overview.diagnostics);
  if (inbox.note) {
    for (const item of scanTopLevelListItems(inbox.note.body)) {
      overview.inbox.push({
        notePath: layout.inbox,
        text: item.content,
        lineNumber: item.lineNumber,
        blockStart: item.blockStart,
        blockEnd: item.blockEnd,
        blockText: item.blockText
      });
    }
  }
  processed.add(layout.inbox);

  const someday = await loadOptionalNote(storage, layout.someday, now, overview.diagnostics);
  if (someday.note) {
    for (const item of scanTopLevelListItems(someday.note.body)) {
      if (item.task) continue;
      overview.someday.push({
        notePath: layout.someday,
        text: item.content,
        lineNumber: item.lineNumber,
        blockStart: item.blockStart,
        blockEnd: item.blockEnd,
        blockText: item.blockText
      });
    }
  }
  processed.add(layout.someday);

  if (!processed.has(layout.actions)) {
    const actionsNote = await loadOptionalNote(storage, layout.actions, now, overview.diagnostics);
    if (actionsNote.note) {
      for (const item of taskItems(actionsNote.note.body)) {
        const parsed = parseTaskText(item.content);
        const action = actionFromTask(
          layout.actions,
          actionsNote.title,
          'actions',
          item,
          parsed,
          false,
          overview.diagnostics
        );
        pushAction(overview, action);
      }
    }
    processed.add(layout.actions);
  }

  if (!processed.has(layout.waiting)) {
    const waitingNote = await loadOptionalNote(storage, layout.waiting, now, overview.diagnostics);
    if (waitingNote.note) {
      for (const item of taskItems(waitingNote.note.body)) {
        const parsed = parseTaskText(item.content);
        const action = actionFromTask(
          layout.waiting,
          waitingNote.title,
          'waiting',
          item,
          parsed,
          true,
          overview.diagnostics
        );
        pushAction(overview, action);
      }
    }
    processed.add(layout.waiting);
  }

  for (const path of visiblePaths) {
    if (options.shouldCancel?.()) throw new Error('cancelled');
    if (processed.has(path)) continue;
    processed.add(path);
    const cached = options.workspaceIndex?.productivitySummary(path) ?? null;
    if (cached) {
      applyProjectSummary(cached, overview);
      continue;
    }
    const loaded = await loadOptionalNote(storage, path, now, overview.diagnostics);
    if (!loaded.note) continue;
    applyProjectSummary(
      extractProductivityPageSummary(path, loaded.note.body, loaded.note.metadata),
      overview
    );
  }

  return overview;
}

/** Documented `pushAction`. */
function pushAction(overview: ProductivityOverview, action: ProductivityAction): void {
  if (action.kind === 'waiting') overview.waiting.push(action);
  else if (action.kind === 'scheduled') overview.scheduled.push(action);
  else overview.nextActions.push(action);
}

/** Filter next actions while keeping non-matching/unannotated actions reachable. */
export function filterNextActions(
  actions: readonly ProductivityAction[],
  filters: NextActionFilters
): FilteredNextActions {
  const hasFilter = Boolean(filters.context || filters.maxMinutes || filters.energy);
  if (!hasFilter) return { matching: [...actions], other: [] };
  const matching: ProductivityAction[] = [];
  const other: ProductivityAction[] = [];
  for (const action of actions) {
    const matchesContext = !filters.context || action.contexts.includes(filters.context);
    const matchesTime =
      !filters.maxMinutes || (action.minutes !== null && action.minutes <= filters.maxMinutes);
    const matchesEnergy = !filters.energy || action.energy === filters.energy;
    if (matchesContext && matchesTime && matchesEnergy) matching.push(action);
    else other.push(action);
  }
  return { matching, other };
}

/** Extract the YYYY-MM-DD day from a scheduled value. */
export function scheduledDate(value: string): string {
  return value.slice(0, 10);
}

/** Derive Today and review due dates from an overview and local date key. */
export function todayView(overview: ProductivityOverview, dateKey: string): TodayView {
  const scheduledToday: ProductivityAction[] = [];
  const scheduledOverdue: ProductivityAction[] = [];
  for (const action of overview.scheduled) {
    if (!action.scheduled) continue;
    const day = scheduledDate(action.scheduled);
    if (day === dateKey) scheduledToday.push(action);
    else if (day < dateKey) scheduledOverdue.push(action);
  }
  const waitingDue = overview.waiting.filter(
    (action) => action.followUp !== null && action.followUp <= dateKey
  );
  return { scheduledToday, scheduledOverdue, waitingDue };
}

/** Derive the signals shown by the resumable review surface. */
export function reviewSignals(overview: ProductivityOverview, dateKey: string): ReviewSignals {
  const today = todayView(overview, dateKey);
  return {
    inboxCount: overview.inbox.length,
    stalledProjects: overview.projects.filter(
      (project) => project.status === 'active' && project.stalled
    ),
    waiting: [...overview.waiting],
    waitingDue: today.waitingDue,
    scheduledToday: today.scheduledToday,
    scheduledOverdue: today.scheduledOverdue,
    upcomingScheduled: overview.scheduled.filter(
      (action) => action.scheduled !== null && scheduledDate(action.scheduled) > dateKey
    ),
    someday: [...overview.someday]
  };
}
