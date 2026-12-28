/**
 * Pure productivity workflow mutations over `StorageAdapter`: baseline-checked
 * capture, destination-first clarification, project/action mutations, and safe
 * undo. Cross-note transitions write the destination before removing the
 * source so interruption can duplicate but never lose user content.
 */

import { createNote, parseNote, serializeNote, type Note } from '../document/note.js';
import {
  asRelPath,
  joinRelPath,
  pageBaseFromContent,
  pageContentPath,
  type RelPath
} from '../model/paths.js';
import type { FileBaseline } from '../model/types.js';
import { newPageBody } from '../notebook/journal.js';
import { pageDisplayTitle, slugifyTitle } from '../notebook/slug.js';
import type { StorageAdapter } from '../ports/storage.js';
import type { ProductivityLayout } from './layout.js';
import {
  appendListBlock,
  buildTaskLine,
  emptyActionMetadata,
  findUniqueBlock,
  formatCaptureBlock,
  formatTaskAnnotations,
  isValidDateKey,
  isValidScheduleValue,
  parseProjectMetadata,
  removeListBlock,
  replaceSpan,
  scanTopLevelListItems,
  type ActionMetadata,
  type EnergyLevel,
  type ProjectStatus
} from './metadata.js';

/** Documented `ProductivityErrorCode` type alias. */
export type ProductivityErrorCode =
  | 'invalid-input'
  | 'invalid-target'
  | 'not-a-note'
  | 'conflict'
  | 'not-found'
  | 'not-active-project'
  | 'open-tasks'
  | 'source-removal-failed'
  | 'io';

/** Structured productivity domain failure. */
export class ProductivityError extends Error {
  constructor(
    /** Structured error code for the failed productivity operation. */
    readonly code: ProductivityErrorCode,
    message: string,
    /** Optional offending notebook-relative page path. */
    readonly path?: RelPath
  ) {
    super(message);
    this.name = 'ProductivityError';
  }
}

/** Documented `CaptureResult` contract. */
export interface CaptureResult {
  /** Documented `path` property value. */
  path: RelPath;
  /** Documented `blockStart` property value. */
  blockStart: number;
  /** Documented `blockEnd` property value. */
  blockEnd: number;
  /** Documented `blockText` property value. */
  blockText: string;
  /** Documented `baseline` property value. */
  baseline: FileBaseline;
  /** Documented `createdNote` property value. */
  createdNote: boolean;
}

/** Documented `ProductivityItemSnapshot` contract. */
export interface ProductivityItemSnapshot {
  /** Documented `notePath` property value. */
  notePath: RelPath;
  /** Documented `blockStart` property value. */
  blockStart: number;
  /** Documented `blockEnd` property value. */
  blockEnd: number;
  /** Documented `blockText` property value. */
  blockText: string;
  /** Documented `text` property value. */
  text: string;
}

/** Documented `ProductivityActionRef` contract. */
export interface ProductivityActionRef extends ProductivityItemSnapshot {
  /** Documented `markerStart` property value. */
  markerStart: number;
  /** Documented `markerEnd` property value. */
  markerEnd: number;
}

/** Documented `ActionDestination` type alias. */
export type ActionDestination =
  | {
      /** Documented `kind` property value. */
      kind: 'project';
      /** Documented `path` property value. */
      path: RelPath;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'actions';
    };

/** Documented `ReferenceTarget` type alias. */
export type ReferenceTarget =
  | {
      /** Documented `kind` property value. */
      kind: 'existing';
      /** Documented `path` property value. */
      path: RelPath;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'new';
      /** Documented `path` property value. */
      path: RelPath;
      /** Documented `title` property value. */
      title: string;
    };

/** Documented `ActionAnnotationInput` contract. */
export interface ActionAnnotationInput {
  /** Documented `contexts` property value. */
  contexts?: string[];
  /** Documented `minutes` property value. */
  minutes?: number | null;
  /** Documented `energy` property value. */
  energy?: EnergyLevel | null;
}

/** Documented `ClarifyDecision` type alias. */
export type ClarifyDecision =
  | {
      /** Documented `kind` property value. */
      kind: 'discard';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'do-now';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'reference';
      /** Documented `text` property value. */
      text: string;
      /** Documented `target` property value. */
      target: ReferenceTarget;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'someday';
      /** Documented `text` property value. */
      text: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'next-action';
      /** Documented `text` property value. */
      text: string;
      /** Documented `destination` property value. */
      destination: ActionDestination;
      /** Documented `annotations` property value. */
      annotations?: ActionAnnotationInput;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'scheduled';
      /** Documented `text` property value. */
      text: string;
      /** Documented `scheduled` property value. */
      scheduled: string;
      /** Documented `destination` property value. */
      destination: ActionDestination;
      /** Documented `annotations` property value. */
      annotations?: ActionAnnotationInput;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'waiting';
      /** Documented `text` property value. */
      text: string;
      /** Documented `followUp` property value. */
      followUp?: string | null;
      /** Documented `destination` property value. */
      destination:
        | {
            /** Documented `kind` property value. */
            kind: 'project';
            /** Documented `path` property value. */
            path: RelPath;
          }
        | {
            /** Documented `kind` property value. */
            kind: 'waiting';
          };
      /** Documented `annotations` property value. */
      annotations?: ActionAnnotationInput;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'project';
      /** Documented `text` property value. */
      text: string;
      /** Documented `title` property value. */
      title: string;
      /** Documented `outcome` property value. */
      outcome: string;
      /** Documented `projectPath` property value. */
      projectPath?: RelPath;
      /** Documented `annotations` property value. */
      annotations?: ActionAnnotationInput;
    };

/** Documented `ClarifyResult` contract. */
export interface ClarifyResult {
  /** Documented `decision` property value. */
  decision: ClarifyDecision['kind'];
  /** Documented `destinationPath` property value. */
  destinationPath: RelPath | null;
  /** Documented `projectPath` property value. */
  projectPath: RelPath | null;
  /** Documented `sourceBaseline` property value. */
  sourceBaseline: FileBaseline | null;
  /** Documented `undo` property value. */
  undo: {
    /** Documented `path` property value. */
    path: RelPath;
    /** Documented `blockStart` property value. */
    blockStart: number;
    /** Documented `blockEnd` property value. */
    blockEnd: number;
    /** Documented `blockText` property value. */
    blockText: string;
  } | null;
}

/** Documented `SetProjectStatusResult` contract. */
export interface SetProjectStatusResult {
  /** Documented `path` property value. */
  path: RelPath;
  /** Documented `status` property value. */
  status: ProjectStatus;
  /** Documented `openTaskCount` property value. */
  openTaskCount: number;
  /** Documented `baseline` property value. */
  baseline: FileBaseline;
}

interface LoadedNote {
  text: string;
  note: Note;
  baseline: FileBaseline;
}

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function baselineFromResult(result: {
  hash: string;
  stat: {
    size: number;
    mtimeMs: number;
  };
}): FileBaseline {
  return { hash: result.hash, size: result.stat.size, mtimeMs: result.stat.mtimeMs, exists: true };
}

function isConflictError(error: unknown): boolean {
  if (error instanceof ProductivityError && error.code === 'conflict') return true;
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  return (
    message.includes('conflict') || message.includes('baseline') || message.includes('expected')
  );
}

/** Documented `noteTitleForPath`. */
function noteTitleForPath(path: RelPath): string {
  const base = pageBaseFromContent(path) ?? path;
  return pageDisplayTitle('', base);
}

/** Load a marker-valid note or return null when absent. */
async function loadNote(
  storage: StorageAdapter,
  path: RelPath,
  now: string
): Promise<LoadedNote | null> {
  const stat = await storage.stat(path);
  if (!stat) return null;
  if (stat.kind !== 'file') throw new ProductivityError('not-a-note', 'Target is not a file', path);
  const baseline = await storage.baseline(path);
  const text = await storage.readText(path);
  const note = parseNote(text, noteTitleForPath(path), now, now);
  if (!note) throw new ProductivityError('not-a-note', 'Target is not a Cartapacio note', path);
  return { text, note, baseline };
}

/** Create a marker-valid note exclusively, returning its baseline. */
async function createNoteFile(
  storage: StorageAdapter,
  path: RelPath,
  title: string,
  body: string,
  now: string,
  metadata?: Record<string, unknown>
): Promise<FileBaseline> {
  const existing = await storage.stat(path);
  if (existing) throw new ProductivityError('conflict', 'Target already exists', path);
  const note = createNote(title, body, now);
  if (metadata) Object.assign(note.metadata, metadata);
  try {
    const result = await storage.writeExclusive(path, encode(serializeNote(note)), {
      createParents: true
    });
    return baselineFromResult(result);
  } catch (error) {
    if (
      (
        error as {
          /** Documented `code` property value. */
          code?: string;
        }
      ).code === 'EEXIST' ||
      isConflictError(error)
    ) {
      throw new ProductivityError('conflict', 'Target already exists', path);
    }
    throw error;
  }
}

/** Append a block to an existing note or create a marker-valid list note. */
async function appendToListNote(
  storage: StorageAdapter,
  path: RelPath,
  blockText: string,
  now: string
): Promise<FileBaseline> {
  const loaded = await loadNote(storage, path, now);
  if (!loaded) {
    const title = noteTitleForPath(path);
    const baseBody = newPageBody(title, path);
    const appended = appendListBlock(baseBody, blockText);
    return createNoteFile(storage, path, title, appended.body, now);
  }
  const appended = appendListBlock(loaded.note.body, blockText);
  loaded.note.body = appended.body;
  loaded.note.updated = now;
  try {
    const result = await storage.writeAtomic(path, encode(serializeNote(loaded.note)), {
      expected: loaded.baseline,
      preserveMode: true
    });
    return baselineFromResult(result);
  } catch (error) {
    if (isConflictError(error))
      throw new ProductivityError('conflict', 'Note changed externally', path);
    throw error;
  }
}

/** Append text as a plain paragraph to an existing note. */
async function appendReferenceText(
  storage: StorageAdapter,
  path: RelPath,
  text: string,
  now: string
): Promise<void> {
  const loaded = await loadNote(storage, path, now);
  if (!loaded) throw new ProductivityError('not-found', 'Reference note does not exist', path);
  const prefix = loaded.note.body === '' || loaded.note.body.endsWith('\n') ? '' : '\n';
  const separator = loaded.note.body === '' || loaded.note.body.endsWith('\n\n') ? '' : '\n';
  loaded.note.body = `${loaded.note.body}${prefix}${separator}${text.trim()}\n`;
  loaded.note.updated = now;
  try {
    await storage.writeAtomic(path, encode(serializeNote(loaded.note)), {
      expected: loaded.baseline,
      preserveMode: true
    });
  } catch (error) {
    if (isConflictError(error))
      throw new ProductivityError('conflict', 'Note changed externally', path);
    throw error;
  }
}

/** Documented `normalizeActionText`. */
function normalizeActionText(text: string): string {
  const trimmed = text.trim().replace(/\s+/gu, ' ');
  if (trimmed === '') throw new ProductivityError('invalid-input', 'Action text cannot be empty');
  return trimmed;
}

/** Documented `annotationsFor`. */
function annotationsFor(
  input: ActionAnnotationInput | undefined,
  extras: Partial<ActionMetadata>
): ActionMetadata {
  const metadata = emptyActionMetadata();
  if (input?.contexts) metadata.contexts = [...input.contexts];
  if (typeof input?.minutes === 'number') metadata.minutes = input.minutes;
  if (input?.energy) metadata.energy = input.energy;
  Object.assign(metadata, extras);
  return metadata;
}

/** Documented `verifySourceBlock`. */
function verifySourceBlock(loaded: LoadedNote, snapshot: ProductivityItemSnapshot): void {
  if (
    loaded.note.body.slice(snapshot.blockStart, snapshot.blockEnd).replace(/\n$/u, '') !==
    snapshot.blockText
  ) {
    throw new ProductivityError('conflict', 'Inbox item changed externally', snapshot.notePath);
  }
}

/** Remove a verified source block and save atomically. */
async function removeSourceBlock(
  storage: StorageAdapter,
  snapshot: ProductivityItemSnapshot,
  now: string,
  allowShiftedUnique = false
): Promise<FileBaseline> {
  const loaded = await loadNote(storage, snapshot.notePath, now);
  if (!loaded)
    throw new ProductivityError('not-found', 'Source note no longer exists', snapshot.notePath);
  let start = snapshot.blockStart;
  let end = snapshot.blockEnd;
  if (allowShiftedUnique) {
    const located = findUniqueBlock(loaded.note.body, snapshot.blockText);
    if (!located)
      throw new ProductivityError('conflict', 'Captured item changed', snapshot.notePath);
    start = located.start;
    end = located.end;
  } else {
    verifySourceBlock(loaded, snapshot);
  }
  loaded.note.body = removeListBlock(loaded.note.body, { blockStart: start, blockEnd: end });
  loaded.note.updated = now;
  try {
    const result = await storage.writeAtomic(
      snapshot.notePath,
      encode(serializeNote(loaded.note)),
      {
        expected: loaded.baseline,
        preserveMode: true
      }
    );
    return baselineFromResult(result);
  } catch (error) {
    if (isConflictError(error))
      throw new ProductivityError('conflict', 'Note changed externally', snapshot.notePath);
    throw error;
  }
}

/** Append a raw capture bullet to the configured inbox, creating the note when absent. */
export async function captureItem(
  storage: StorageAdapter,
  layout: ProductivityLayout,
  text: string,
  now: string
): Promise<CaptureResult> {
  const blockText = formatCaptureBlock(text);
  const loaded = await loadNote(storage, layout.inbox, now);
  if (!loaded) {
    const title = noteTitleForPath(layout.inbox);
    const baseBody = newPageBody(title, layout.inbox);
    const appended = appendListBlock(baseBody, blockText);
    const baseline = await createNoteFile(storage, layout.inbox, title, appended.body, now);
    return {
      path: layout.inbox,
      blockStart: appended.start,
      blockEnd: appended.end,
      blockText,
      baseline,
      createdNote: true
    };
  }
  const appended = appendListBlock(loaded.note.body, blockText);
  loaded.note.body = appended.body;
  loaded.note.updated = now;
  try {
    const result = await storage.writeAtomic(layout.inbox, encode(serializeNote(loaded.note)), {
      expected: loaded.baseline,
      preserveMode: true
    });
    return {
      path: layout.inbox,
      blockStart: appended.start,
      blockEnd: appended.end,
      blockText,
      baseline: baselineFromResult(result),
      createdNote: false
    };
  } catch (error) {
    if (isConflictError(error))
      throw new ProductivityError('conflict', 'Inbox changed externally', layout.inbox);
    throw error;
  }
}

/** Undo a capture only when the appended item is still present unchanged. */
export async function undoCapture(
  storage: StorageAdapter,
  capture: CaptureResult,
  now: string
): Promise<FileBaseline> {
  return removeSourceBlock(
    storage,
    {
      notePath: capture.path,
      blockStart: capture.blockStart,
      blockEnd: capture.blockEnd,
      blockText: capture.blockText,
      text: ''
    },
    now,
    true
  );
}

/** Remove a clarified item and return an undo snapshot; used for discard and do-now. */
export async function removeClarifiedItem(
  storage: StorageAdapter,
  snapshot: ProductivityItemSnapshot,
  now: string
): Promise<FileBaseline> {
  return removeSourceBlock(storage, snapshot, now);
}

/** Verify and remove a source item as the second step of a destination-first move. */
async function removeSourceAfterDestination(
  storage: StorageAdapter,
  snapshot: ProductivityItemSnapshot,
  now: string
): Promise<FileBaseline> {
  try {
    return await removeSourceBlock(storage, snapshot, now);
  } catch (error) {
    if (error instanceof ProductivityError && error.code === 'conflict') throw error;
    throw new ProductivityError(
      'source-removal-failed',
      'Destination was written but the inbox item could not be removed',
      snapshot.notePath
    );
  }
}

/** Append an action task to an existing active project or the standalone actions note. */
async function appendActionToDestination(
  storage: StorageAdapter,
  layout: ProductivityLayout,
  destination: ActionDestination,
  taskLine: string,
  now: string
): Promise<RelPath> {
  if (destination.kind === 'actions') {
    await appendToListNote(storage, layout.actions, taskLine, now);
    return layout.actions;
  }
  const loaded = await loadNote(storage, destination.path, now);
  if (!loaded) throw new ProductivityError('not-found', 'Project note not found', destination.path);
  const parsed = parseProjectMetadata(loaded.note.metadata);
  if (!parsed.project || parsed.project.status !== 'active') {
    throw new ProductivityError(
      'not-active-project',
      'Destination is not an active project',
      destination.path
    );
  }
  const appended = appendListBlock(loaded.note.body, taskLine);
  loaded.note.body = appended.body;
  loaded.note.updated = now;
  try {
    await storage.writeAtomic(destination.path, encode(serializeNote(loaded.note)), {
      expected: loaded.baseline,
      preserveMode: true
    });
  } catch (error) {
    if (isConflictError(error))
      throw new ProductivityError('conflict', 'Project changed externally', destination.path);
    throw error;
  }
  return destination.path;
}

/** Append a new task directly to an active project or the actions note. */
export async function addProductivityAction(
  storage: StorageAdapter,
  layout: ProductivityLayout,
  destination: ActionDestination,
  text: string,
  annotations: ActionAnnotationInput | undefined,
  now: string
): Promise<RelPath> {
  const line = buildTaskLine(normalizeActionText(text), annotationsFor(annotations, {}));
  return appendActionToDestination(storage, layout, destination, line, now);
}

/** Restore an undone discard/do-now item by appending its exact block to its note. */
export async function restoreRemovedItem(
  storage: StorageAdapter,
  undo: {
    /** Documented `path` property value. */
    path: RelPath;
    /** Documented `blockText` property value. */
    blockText: string;
  },
  now: string
): Promise<FileBaseline> {
  return appendToListNote(storage, undo.path, undo.blockText, now);
}

/** Choose a unique project note path from a title inside the configured projects folder. */
async function uniqueProjectPath(
  storage: StorageAdapter,
  layout: ProductivityLayout,
  title: string
): Promise<RelPath> {
  const slug = slugifyTitle(title);
  for (let suffix = 1; ; suffix += 1) {
    const name = suffix === 1 ? slug : `${slug}-${suffix}`;
    const base = joinRelPath(layout.projectsFolder, asRelPath(name));
    const content = pageContentPath(base);
    const [contentStat, folderStat] = await Promise.all([
      storage.stat(content),
      storage.stat(base)
    ]);
    if (!contentStat && !folderStat) return content;
  }
}

/** Create a marker-valid project note with outcome/status and first action. */
export async function createProjectNote(
  storage: StorageAdapter,
  layout: ProductivityLayout,
  input: {
    /** Documented `path` property value. */
    path?: RelPath;
    /** Documented `title` property value. */
    title: string;
    /** Documented `outcome` property value. */
    outcome: string;
    /** Documented `firstAction` property value. */
    firstAction?: string;
    /** Documented `annotations` property value. */
    annotations?: ActionAnnotationInput;
  },
  now: string
): Promise<{
  /** Documented `path` property value. */
  path: RelPath;
  /** Documented `baseline` property value. */
  baseline: FileBaseline;
}> {
  const title = input.title.trim();
  const outcome = input.outcome.trim();
  if (title === '' || outcome === '') {
    throw new ProductivityError('invalid-input', 'Project title and outcome are required');
  }
  const path = input.path ?? (await uniqueProjectPath(storage, layout, title));
  const actionLine = input.firstAction
    ? buildTaskLine(normalizeActionText(input.firstAction), annotationsFor(input.annotations, {}))
    : null;
  const baseBody = newPageBody(title, path);
  const body = actionLine
    ? `${baseBody}\n## Next actions\n\n${actionLine}\n`
    : `${baseBody}\n## Next actions\n`;
  const baseline = await createNoteFile(storage, path, title, body, now, {
    productivity: { outcome, status: 'active' }
  });
  return { path, baseline };
}

/** Apply one clarification decision to an inbox snapshot. */
export async function clarifyItem(
  storage: StorageAdapter,
  layout: ProductivityLayout,
  snapshot: ProductivityItemSnapshot,
  decision: ClarifyDecision,
  now: string
): Promise<ClarifyResult> {
  const source = await loadNote(storage, snapshot.notePath, now);
  if (!source)
    throw new ProductivityError('not-found', 'Source note no longer exists', snapshot.notePath);
  verifySourceBlock(source, snapshot);

  if (decision.kind === 'discard' || decision.kind === 'do-now') {
    const sourceBaseline = await removeSourceBlock(storage, snapshot, now);
    return {
      decision: decision.kind,
      destinationPath: null,
      projectPath: null,
      sourceBaseline,
      undo: {
        path: snapshot.notePath,
        blockStart: snapshot.blockStart,
        blockEnd: snapshot.blockEnd,
        blockText: snapshot.blockText
      }
    };
  }

  if (decision.kind === 'reference') {
    const text = normalizeActionText(decision.text);
    if (decision.target.path === snapshot.notePath) {
      throw new ProductivityError(
        'invalid-target',
        'Reference target must differ from the inbox',
        decision.target.path
      );
    }
    if (decision.target.kind === 'existing') {
      await appendReferenceText(storage, decision.target.path, text, now);
    } else {
      const title = decision.target.title.trim() || noteTitleForPath(decision.target.path);
      const body = `${newPageBody(title, decision.target.path)}\n${text}\n`;
      await createNoteFile(storage, decision.target.path, title, body, now);
    }
    const sourceBaseline = await removeSourceAfterDestination(storage, snapshot, now);
    return {
      decision: decision.kind,
      destinationPath: decision.target.path,
      projectPath: null,
      sourceBaseline,
      undo: {
        path: snapshot.notePath,
        blockStart: snapshot.blockStart,
        blockEnd: snapshot.blockEnd,
        blockText: snapshot.blockText
      }
    };
  }

  if (decision.kind === 'someday') {
    const text = normalizeActionText(decision.text);
    await appendToListNote(storage, layout.someday, `- ${text}`, now);
    const sourceBaseline = await removeSourceAfterDestination(storage, snapshot, now);
    return {
      decision: decision.kind,
      destinationPath: layout.someday,
      projectPath: null,
      sourceBaseline,
      undo: {
        path: snapshot.notePath,
        blockStart: snapshot.blockStart,
        blockEnd: snapshot.blockEnd,
        blockText: snapshot.blockText
      }
    };
  }

  if (decision.kind === 'project') {
    if (snapshot.notePath === (decision.projectPath ?? '')) {
      throw new ProductivityError('invalid-target', 'Project path must differ from the inbox');
    }
    const title = decision.title.trim();
    const text = normalizeActionText(decision.text);
    const outcome = decision.outcome.trim();
    const projectPath =
      decision.projectPath ?? (await uniqueProjectPath(storage, layout, title || 'project'));
    if (projectPath === snapshot.notePath) {
      throw new ProductivityError(
        'invalid-target',
        'Project path must differ from the inbox',
        projectPath
      );
    }
    const created = await createProjectNote(
      storage,
      layout,
      {
        path: projectPath,
        title,
        outcome,
        firstAction: text,
        ...(decision.annotations ? { annotations: decision.annotations } : {})
      },
      now
    );
    const sourceBaseline = await removeSourceAfterDestination(storage, snapshot, now);
    return {
      decision: decision.kind,
      destinationPath: created.path,
      projectPath: created.path,
      sourceBaseline,
      undo: {
        path: snapshot.notePath,
        blockStart: snapshot.blockStart,
        blockEnd: snapshot.blockEnd,
        blockText: snapshot.blockText
      }
    };
  }

  if (decision.kind === 'next-action') {
    const text = normalizeActionText(decision.text);
    const line = buildTaskLine(text, annotationsFor(decision.annotations, {}));
    const destinationPath = await appendActionToDestination(
      storage,
      layout,
      decision.destination,
      line,
      now
    );
    const sourceBaseline = await removeSourceAfterDestination(storage, snapshot, now);
    return {
      decision: decision.kind,
      destinationPath,
      projectPath: decision.destination.kind === 'project' ? decision.destination.path : null,
      sourceBaseline,
      undo: {
        path: snapshot.notePath,
        blockStart: snapshot.blockStart,
        blockEnd: snapshot.blockEnd,
        blockText: snapshot.blockText
      }
    };
  }

  if (decision.kind === 'scheduled') {
    if (!isValidScheduleValue(decision.scheduled)) {
      throw new ProductivityError('invalid-input', 'Scheduled date/time is invalid');
    }
    const text = normalizeActionText(decision.text);
    const line = buildTaskLine(
      text,
      annotationsFor(decision.annotations, { scheduled: decision.scheduled })
    );
    const destinationPath = await appendActionToDestination(
      storage,
      layout,
      decision.destination,
      line,
      now
    );
    const sourceBaseline = await removeSourceAfterDestination(storage, snapshot, now);
    return {
      decision: decision.kind,
      destinationPath,
      projectPath: decision.destination.kind === 'project' ? decision.destination.path : null,
      sourceBaseline,
      undo: {
        path: snapshot.notePath,
        blockStart: snapshot.blockStart,
        blockEnd: snapshot.blockEnd,
        blockText: snapshot.blockText
      }
    };
  }

  if (decision.followUp && !isValidDateKey(decision.followUp)) {
    throw new ProductivityError('invalid-input', 'Follow-up date is invalid');
  }
  const text = normalizeActionText(decision.text);
  const line = buildTaskLine(
    text,
    annotationsFor(decision.annotations, {
      waiting: true,
      followUp: decision.followUp ?? null
    })
  );
  const destinationPath =
    decision.destination.kind === 'project'
      ? await appendActionToDestination(
          storage,
          layout,
          { kind: 'project', path: decision.destination.path },
          line,
          now
        )
      : await (async () => {
          await appendToListNote(storage, layout.waiting, line, now);
          return layout.waiting;
        })();
  const sourceBaseline = await removeSourceAfterDestination(storage, snapshot, now);
  return {
    decision: decision.kind,
    destinationPath,
    projectPath: decision.destination.kind === 'project' ? decision.destination.path : null,
    sourceBaseline,
    undo: {
      path: snapshot.notePath,
      blockStart: snapshot.blockStart,
      blockEnd: snapshot.blockEnd,
      blockText: snapshot.blockText
    }
  };
}

/** Mark one exact scanned action task done while preserving all surrounding bytes. */
export async function completeProductivityAction(
  storage: StorageAdapter,
  snapshot: ProductivityActionRef,
  now: string
): Promise<FileBaseline> {
  const loaded = await loadNote(storage, snapshot.notePath, now);
  if (!loaded)
    throw new ProductivityError('not-found', 'Action note no longer exists', snapshot.notePath);
  verifySourceBlock(loaded, snapshot);
  if (
    snapshot.markerStart < snapshot.blockStart ||
    snapshot.markerEnd > snapshot.blockEnd ||
    loaded.note.body.slice(snapshot.markerStart, snapshot.markerEnd) !== '[ ]'
  ) {
    throw new ProductivityError('conflict', 'Action marker changed externally', snapshot.notePath);
  }
  loaded.note.body = replaceSpan(loaded.note.body, snapshot.markerStart, snapshot.markerEnd, '[x]');
  loaded.note.updated = now;
  try {
    const result = await storage.writeAtomic(
      snapshot.notePath,
      encode(serializeNote(loaded.note)),
      {
        expected: loaded.baseline,
        preserveMode: true
      }
    );
    return baselineFromResult(result);
  } catch (error) {
    if (isConflictError(error))
      throw new ProductivityError('conflict', 'Note changed externally', snapshot.notePath);
    throw error;
  }
}

/** Count pending top-level tasks in a project note (used for done warnings). */
export async function countOpenProjectTasks(
  storage: StorageAdapter,
  path: RelPath,
  now: string
): Promise<number> {
  const loaded = await loadNote(storage, path, now);
  if (!loaded) throw new ProductivityError('not-found', 'Project note not found', path);
  return scanTopLevelListItems(loaded.note.body).filter((item) => item.task && !item.checked)
    .length;
}

/** Update a project's status without changing any task; done requires explicit confirmation when open. */
export async function setProjectStatus(
  storage: StorageAdapter,
  path: RelPath,
  status: ProjectStatus,
  now: string,
  options: {
    /** Documented `confirmOpenTasks` property value. */
    confirmOpenTasks?: boolean;
  } = {}
): Promise<SetProjectStatusResult> {
  const loaded = await loadNote(storage, path, now);
  if (!loaded) throw new ProductivityError('not-found', 'Project note not found', path);
  const parsed = parseProjectMetadata(loaded.note.metadata);
  if (!parsed.project)
    throw new ProductivityError('not-active-project', 'Note is not a project', path);
  const openTaskCount = scanTopLevelListItems(loaded.note.body).filter(
    (item) => item.task && !item.checked
  ).length;
  if (status === 'done' && openTaskCount > 0 && options.confirmOpenTasks !== true) {
    throw new ProductivityError('open-tasks', 'Project has open tasks', path);
  }
  const raw = loaded.note.metadata.productivity;
  const merged = {
    ...(typeof raw === 'object' && raw !== null && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {}),
    outcome: parsed.project.outcome,
    status
  };
  loaded.note.metadata.productivity = merged;
  loaded.note.updated = now;
  try {
    const result = await storage.writeAtomic(path, encode(serializeNote(loaded.note)), {
      expected: loaded.baseline,
      preserveMode: true
    });
    return { path, status, openTaskCount, baseline: baselineFromResult(result) };
  } catch (error) {
    if (isConflictError(error))
      throw new ProductivityError('conflict', 'Project changed externally', path);
    throw error;
  }
}

/** Re-export annotation formatting helper for callers building clarification forms. */
export { formatTaskAnnotations };
