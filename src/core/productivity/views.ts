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
import { parseProjectMetadata, parseTaskText, scanTopLevelListItems } from './metadata.js';
import type {
  EnergyLevel,
  ParsedTaskText,
  ProductivityDiagnostic,
  ProjectStatus
} from './metadata.js';

export interface ProductivityDiagnosticEntry extends ProductivityDiagnostic {
  path: RelPath;
  lineNumber?: number;
}

export interface ProductivityInboxItem {
  notePath: RelPath;
  text: string;
  lineNumber: number;
  blockStart: number;
  blockEnd: number;
  blockText: string;
}

export type ProductivityActionKind = 'next' | 'waiting' | 'scheduled';

export interface ProductivityAction {
  notePath: RelPath;
  noteTitle: string;
  sourceKind: 'project' | 'actions' | 'waiting';
  kind: ProductivityActionKind;
  text: string;
  lineNumber: number;
  blockStart: number;
  blockEnd: number;
  blockText: string;
  markerStart: number;
  markerEnd: number;
  contexts: string[];
  minutes: number | null;
  energy: EnergyLevel | null;
  waiting: boolean;
  followUp: string | null;
  scheduled: string | null;
  diagnostics: ProductivityDiagnostic[];
}

export interface ProductivityProject {
  path: RelPath;
  title: string;
  outcome: string;
  status: ProjectStatus;
  openTaskCount: number;
  nextActionCount: number;
  waitingCount: number;
  scheduledCount: number;
  stalled: boolean;
}

export interface ProductivitySomedayItem {
  notePath: RelPath;
  text: string;
  lineNumber: number;
  blockStart: number;
  blockEnd: number;
  blockText: string;
}

export interface ProductivityOverview {
  inbox: ProductivityInboxItem[];
  nextActions: ProductivityAction[];
  projects: ProductivityProject[];
  waiting: ProductivityAction[];
  scheduled: ProductivityAction[];
  someday: ProductivitySomedayItem[];
  diagnostics: ProductivityDiagnosticEntry[];
}

export interface NextActionFilters {
  context?: string | null;
  maxMinutes?: number | null;
  energy?: EnergyLevel | null;
}

export interface FilteredNextActions {
  matching: ProductivityAction[];
  other: ProductivityAction[];
}

export interface TodayView {
  scheduledToday: ProductivityAction[];
  scheduledOverdue: ProductivityAction[];
  waitingDue: ProductivityAction[];
}

export interface ReviewSignals {
  inboxCount: number;
  stalledProjects: ProductivityProject[];
  waiting: ProductivityAction[];
  waitingDue: ProductivityAction[];
  scheduledToday: ProductivityAction[];
  scheduledOverdue: ProductivityAction[];
  upcomingScheduled: ProductivityAction[];
  someday: ProductivitySomedayItem[];
}

interface LoadedOptionalNote {
  note: Note | null;
  title: string;
}

function noteTitle(note: Note, path: RelPath): string {
  const base = pageBaseFromContent(path) ?? path;
  return pageDisplayTitle(note.title, base);
}

async function loadOptionalNote(
  storage: StorageAdapter,
  path: RelPath,
  now: string,
  diagnostics: ProductivityDiagnosticEntry[]
): Promise<LoadedOptionalNote> {
  const stat = await storage.stat(path);
  if (!stat) return { note: null, title: pageDisplayTitle('', pageBaseFromContent(path) ?? path) };
  if (stat.kind !== 'file') {
    diagnostics.push({ path, code: 'invalid-project-metadata', field: 'note' });
    return { note: null, title: pageDisplayTitle('', pageBaseFromContent(path) ?? path) };
  }
  const text = await storage.readText(path);
  const note = parseNote(text, '', now, now);
  if (!note) {
    diagnostics.push({ path, code: 'invalid-project-metadata', field: 'note' });
    return { note: null, title: pageDisplayTitle('', pageBaseFromContent(path) ?? path) };
  }
  return { note, title: noteTitle(note, path) };
}

function actionFromTask(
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

function taskItems(note: Note): ReturnType<typeof scanTopLevelListItems> {
  return scanTopLevelListItems(note.body).filter(
    (item) => item.task && !item.checked && item.markerStart !== null && item.markerEnd !== null
  );
}

/** Read all visible notes and derive a complete productivity overview. */
export async function readProductivityOverview(
  storage: StorageAdapter,
  pages: readonly PageNode[],
  layout: ProductivityLayout,
  now: string,
  options: { shouldCancel?: () => boolean } = {}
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
      for (const item of taskItems(actionsNote.note)) {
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
      for (const item of taskItems(waitingNote.note)) {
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
    const loaded = await loadOptionalNote(storage, path, now, overview.diagnostics);
    if (!loaded.note) continue;
    const parsedProject = parseProjectMetadata(loaded.note.metadata);
    if (parsedProject.diagnostic) {
      overview.diagnostics.push({
        ...parsedProject.diagnostic,
        path
      });
    }
    if (!parsedProject.project) continue;
    const project = parsedProject.project;
    const projectRecord: ProductivityProject = {
      path,
      title: loaded.title,
      outcome: project.outcome,
      status: project.status,
      openTaskCount: 0,
      nextActionCount: 0,
      waitingCount: 0,
      scheduledCount: 0,
      stalled: false
    };
    if (project.status === 'active') {
      for (const item of taskItems(loaded.note)) {
        const parsed = parseTaskText(item.content);
        const action = actionFromTask(
          path,
          loaded.title,
          'project',
          item,
          parsed,
          false,
          overview.diagnostics
        );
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

  return overview;
}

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
