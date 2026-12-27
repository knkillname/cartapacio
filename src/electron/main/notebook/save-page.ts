/** Explicit page save operation with baseline conflict detection and safe recreate. */

import { createNote, parseNote, serializeNote } from '../../../core/document/note.js';
import { asRelPath, type RelPath } from '../../../core/model/paths.js';
import { pageBaseFromContent } from '../../../core/model/paths.js';
import type { SavePageRequest, SavePageResult } from '../../../core/model/app.js';
import { pageDisplayTitle } from '../../../core/notebook/index.js';
import type { NodeStorageAdapter } from '../adapters/node-storage.js';
import { RouterError } from '../ipc/router.js';

/** Save one page (new draft, recreate missing, or update existing) with conflict checks. */
export async function savePageOperation(
  storage: NodeStorageAdapter,
  input: SavePageRequest,
  now: string,
  hooks: {
    suppress: () => void;
    touch: (contentPath: RelPath) => Promise<void>;
  }
): Promise<SavePageResult> {
  let rel: RelPath;
  try {
    rel = asRelPath(input.contentPath);
  } catch {
    throw new RouterError('invalid-path', 'Invalid page path');
  }
  const base = pageBaseFromContent(rel);
  if (!base) throw new RouterError('invalid-path', 'Page path must end in .md');
  const baseline = input.baseline;
  const exists = baseline?.exists === true;

  if (!exists) {
    const currentStat = await storage.stat(rel);
    if (currentStat) {
      let conflict: 'modified-note' | 'non-note' = 'non-note';
      if (currentStat.kind === 'file') {
        try {
          if (parseNote(await storage.readText(rel, { maxBytes: 64 * 1024 }), '', now, now)) {
            conflict = 'modified-note';
          }
        } catch {
          conflict = 'non-note';
        }
      }
      return { status: 'conflict', conflict };
    }
    const note = createNote(input.title, input.body, now);
    const bytes = new TextEncoder().encode(serializeNote(note));
    hooks.suppress();
    let result;
    try {
      result = await storage.writeExclusive(rel, bytes, { createParents: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        return { status: 'conflict', conflict: 'modified-note' };
      }
      throw error;
    }
    await hooks.touch(rel);
    return {
      status: 'saved',
      contentPath: rel,
      basePath: base,
      title: input.title,
      displayTitle: pageDisplayTitle(input.title, base),
      body: input.body,
      baseline: {
        hash: result.hash,
        size: result.stat.size,
        mtimeMs: result.stat.mtimeMs,
        exists: true
      },
      created: true,
      createdTimestamp: note.created,
      updatedTimestamp: note.updated
    };
  }

  const currentBaseline = await storage.baseline(rel);
  if (!currentBaseline.exists && input.force !== true) {
    return { status: 'conflict', conflict: 'missing' };
  }
  if (!currentBaseline.exists && input.force === true) {
    const stat = await storage.stat(rel);
    if (stat !== null) return { status: 'conflict', conflict: 'non-note' };
    const recreated = createNote(input.title, input.body, now);
    hooks.suppress();
    const result = await storage.writeExclusive(
      rel,
      new TextEncoder().encode(serializeNote(recreated)),
      { createParents: true }
    );
    await hooks.touch(rel);
    return {
      status: 'saved',
      contentPath: rel,
      basePath: base,
      title: input.title,
      displayTitle: pageDisplayTitle(input.title, base),
      body: input.body,
      baseline: {
        hash: result.hash,
        size: result.stat.size,
        mtimeMs: result.stat.mtimeMs,
        exists: true
      },
      created: true,
      createdTimestamp: recreated.created,
      updatedTimestamp: recreated.updated
    };
  }

  const unchanged =
    currentBaseline.hash === baseline!.hash && currentBaseline.size === baseline!.size;
  if (!unchanged && input.force !== true) {
    let conflict: 'modified-note' | 'non-note' = 'non-note';
    try {
      if (parseNote(await storage.readText(rel), '', now, now)) conflict = 'modified-note';
    } catch {
      conflict = 'non-note';
    }
    return { status: 'conflict', conflict };
  }
  let currentNote;
  try {
    currentNote = parseNote(await storage.readText(rel), '', now, now);
  } catch {
    currentNote = null;
  }
  if (!currentNote) return { status: 'conflict', conflict: 'non-note' };
  currentNote.title = input.title;
  currentNote.body = input.body;
  currentNote.updated = now;
  const bytes = new TextEncoder().encode(serializeNote(currentNote));
  hooks.suppress();
  let result;
  try {
    result = await storage.writeAtomic(rel, bytes, {
      expected: currentBaseline,
      preserveMode: true
    });
  } catch (error) {
    if ((error as Error).message.includes('ECONFLICT')) {
      return { status: 'conflict', conflict: 'modified-note' };
    }
    throw error;
  }
  await hooks.touch(rel);
  return {
    status: 'saved',
    contentPath: rel,
    basePath: base,
    title: input.title,
    displayTitle: pageDisplayTitle(input.title, base),
    body: input.body,
    baseline: {
      hash: result.hash,
      size: result.stat.size,
      mtimeMs: result.stat.mtimeMs,
      exists: true
    },
    created: false,
    createdTimestamp: currentNote.created,
    updatedTimestamp: currentNote.updated
  };
}
