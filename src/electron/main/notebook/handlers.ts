/** Registers notebook service operations on the validated IPC router. */

import type { ConfigEdit } from '../../../core/config/edit.js';
import type { RecoverySnapshot } from '../../../core/storage/recovery.js';
import type { DeletedPageDto } from '../../../core/model/app.js';
import type { WorkspaceId } from '../../../core/model/types.js';
import { RouterError, requireObject, requireStringField, type IpcRouter } from '../ipc/router.js';
import type { NotebookService } from './service.js';

function stringArrayField(payload: unknown, field: string): string[] | null {
  if (requireObject(payload)) return null;
  const value = (payload as Record<string, unknown>)[field];
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
    ? (value as string[])
    : null;
}

function numberField(payload: unknown, field: string): string | null {
  if (requireObject(payload)) return 'payload must be an object';
  const value = (payload as Record<string, unknown>)[field];
  return typeof value === 'number' && Number.isFinite(value) ? null : `${field} must be a number`;
}

function optionalStringOrNullField(payload: unknown, field: string): string | null {
  if (requireObject(payload)) return 'payload must be an object';
  const value = (payload as Record<string, unknown>)[field];
  if (value === undefined || value === null) return null;
  return typeof value === 'string' ? null : `${field} must be a string or null`;
}

/** Dialog hook for resource file selection in the main process. */
export interface NotebookHandlerOptions {
  chooseResourceFiles?: () => Promise<{ name: string; bytes: Uint8Array }[]>;
}

/** Register all notebook/page/config/journal/search/task/trash/recovery handlers. */
export function registerNotebookHandlers(
  router: IpcRouter,
  service: NotebookService,
  options: NotebookHandlerOptions = {}
): void {
  router.register('notebook:get-snapshot', {
    handler: () => service.initialView()
  });

  router.register('notebook:open-path', {
    validate: (payload) => requireStringField(payload, 'path'),
    handler: async (payload) => {
      const path = (payload as { path: string }).path;
      return service.openNotebookPath(path, 'open');
    }
  });

  router.register('notebook:list-recent', {
    handler: async () => ({ entries: await service.listRecent() })
  });

  router.register('notebook:refresh', {
    authorizeWorkspace: true,
    handler: async (_payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      return service.refresh(ws);
    }
  });

  router.register('notebook:close', {
    authorizeWorkspace: true,
    handler: (_payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      service.close(ws);
      return { closed: true };
    }
  });

  router.register('pages:read', {
    authorizeWorkspace: true,
    validate: (payload) => requireStringField(payload, 'contentPath'),
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { contentPath: string; draftTitle?: string };
      return service.readPage(ws, data.contentPath, data.draftTitle);
    }
  });

  router.register('pages:save', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const objectError = requireObject(payload);
      if (objectError) return objectError;
      const data = payload as Record<string, unknown>;
      if (typeof data.contentPath !== 'string') return 'contentPath must be a string';
      if (typeof data.title !== 'string') return 'title must be a string';
      if (typeof data.body !== 'string') return 'body must be a string';
      if (
        data.baseline !== null &&
        (typeof data.baseline !== 'object' || data.baseline === undefined)
      ) {
        return 'baseline must be an object or null';
      }
      return null;
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      return service.savePage(ws, payload as never);
    }
  });

  router.register('pages:create-untitled', {
    authorizeWorkspace: true,
    validate: (payload) => {
      if (payload === undefined) return null;
      return optionalStringOrNullField(payload, 'parentBase');
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = (payload ?? {}) as { parentBase?: string | null };
      return service.createUntitled(ws, data.parentBase ?? null);
    }
  });

  router.register('pages:create-named', {
    authorizeWorkspace: true,
    validate: (payload) => requireStringField(payload, 'title'),
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { title: string; parentBase?: string | null };
      return service.createNamed(ws, data.parentBase ?? null, data.title);
    }
  });

  router.register('pages:rename', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const base = requireStringField(payload, 'basePath');
      if (base) return base;
      return requireStringField(payload, 'newTitle', true);
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { basePath: string; newTitle: string };
      return service.rename(ws, data.basePath, data.newTitle);
    }
  });

  router.register('pages:move', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const base = requireStringField(payload, 'basePath');
      if (base) return base;
      return optionalStringOrNullField(payload, 'newParentBase');
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { basePath: string; newParentBase?: string | null };
      return service.move(ws, data.basePath, data.newParentBase ?? null);
    }
  });

  router.register('pages:delete', {
    authorizeWorkspace: true,
    validate: (payload) => requireStringField(payload, 'basePath'),
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      return service.deletePage(ws, (payload as { basePath: string }).basePath);
    }
  });

  router.register('pages:restore-deleted', {
    authorizeWorkspace: true,
    validate: (payload) => requireObject(payload),
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { snapshot: DeletedPageDto; trashId?: string | null };
      return service.restoreDeleted(ws, data.snapshot, data.trashId);
    }
  });

  router.register('links:classify', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const page = requireStringField(payload, 'pagePath');
      if (page) return page;
      return stringArrayField(payload, 'destinations')
        ? null
        : 'destinations must be a string array';
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { pagePath: string; destinations: string[] };
      return service.classify(ws, data.pagePath, data.destinations);
    }
  });

  router.register('search:start', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const query = requireStringField(payload, 'query', true);
      if (query) return query;
      return numberField(payload, 'generation');
    },
    handler: (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { query: string; generation: number };
      return service.startSearch(ws, context.requestId, data.query, data.generation, {
        onBatch: (batch) => context.emit('search:batch', batch, context.requestId),
        onDone: (info) =>
          context.emit('search:done', { ...info, requestId: context.requestId }, context.requestId),
        registerCancel: (cancel) => context.registerCancel(context.requestId, cancel)
      });
    }
  });

  router.register('search:cancel', {
    validate: (payload) => requireStringField(payload, 'requestId', true),
    handler: async (payload) => {
      const requestId = (payload as { requestId?: string }).requestId;
      if (!requestId) return { cancelled: false };
      return { cancelled: await router.cancel(requestId) };
    }
  });

  router.register('tasks:collect', {
    authorizeWorkspace: true,
    handler: async (_payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      return service.collectTasks(ws);
    }
  });

  router.register('tasks:complete', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const path = requireStringField(payload, 'notePath');
      if (path) return path;
      const start = numberField(payload, 'markerStart');
      if (start) return start;
      return numberField(payload, 'markerEnd');
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { notePath: string; markerStart: number; markerEnd: number };
      return service.completeTask(ws, data.notePath, data.markerStart, data.markerEnd);
    }
  });

  router.register('config:load', {
    authorizeWorkspace: true,
    handler: async (_payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      return service.snapshot(ws);
    }
  });

  router.register('config:update', {
    authorizeWorkspace: true,
    validate: (payload) => {
      if (requireObject(payload)) return 'payload must be an object';
      const edit = (payload as Record<string, unknown>).edit;
      return edit &&
        typeof edit === 'object' &&
        typeof (edit as { kind?: unknown }).kind === 'string'
        ? null
        : 'edit must be a config edit object';
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      return service.updateConfig(ws, (payload as { edit: ConfigEdit }).edit);
    }
  });

  router.register('preferences:load', {
    handler: () => service.loadPreferences()
  });

  router.register('preferences:save', {
    validate: requireObject,
    handler: async (payload) => {
      const data = payload as { colorTheme?: string; requested?: Record<string, unknown> };
      return service.savePreferences(data);
    }
  });

  router.register('journal:open', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const year = numberField(payload, 'year');
      if (year) return year;
      const month = numberField(payload, 'month');
      if (month) return month;
      return numberField(payload, 'day');
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { year: number; month: number; day: number };
      const result = await service.openJournal(ws, data.year, data.month, data.day);
      context.emit('notebook:changed', { snapshot: result.snapshot }, context.requestId);
      return result;
    }
  });

  router.register('journal:calendar', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const year = numberField(payload, 'year');
      if (year) return year;
      return numberField(payload, 'month');
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { year: number; month: number };
      return { days: await service.journalCalendar(ws, data.year, data.month) };
    }
  });

  router.register('recovery:list', {
    handler: async () => ({ snapshots: await service.listRecovery() })
  });

  router.register('recovery:capture', {
    validate: (payload) => {
      if (requireObject(payload)) return 'payload must be an object';
      const data = payload as Record<string, unknown>;
      for (const field of ['notebookRoot', 'relativePath', 'title', 'body', 'capturedAt']) {
        if (typeof data[field] !== 'string') return `${field} must be a string`;
      }
      if (typeof data.draft !== 'boolean') return 'draft must be a boolean';
      if (
        data.revision !== undefined &&
        (typeof data.revision !== 'number' || !Number.isInteger(data.revision))
      ) {
        return 'revision must be an integer';
      }
      return null;
    },
    handler: async (payload) => {
      const { revision, ...snapshot } = payload as RecoverySnapshot & { revision?: number };
      await service.captureRecovery(snapshot, typeof revision === 'number' ? { revision } : {});
      return { ok: true };
    }
  });

  router.register('recovery:discard', {
    validate: (payload) => {
      const root = requireStringField(payload, 'notebookRoot');
      if (root) return root;
      return requireStringField(payload, 'relativePath');
    },
    handler: async (payload) => {
      const data = payload as { notebookRoot: string; relativePath: string };
      await service.discardRecovery(data.notebookRoot, data.relativePath);
      return { ok: true };
    }
  });

  router.register('trash:list', {
    authorizeWorkspace: true,
    handler: async (_payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      return { entries: await service.listTrash(ws) };
    }
  });

  router.register('trash:restore', {
    authorizeWorkspace: true,
    validate: (payload) => requireStringField(payload, 'id'),
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      return service.restoreTrashEntry(ws, (payload as { id: string }).id);
    }
  });

  router.register('trash:delete', {
    authorizeWorkspace: true,
    validate: (payload) => requireStringField(payload, 'id'),
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      await service.deleteTrash(ws, (payload as { id: string }).id);
      return { ok: true };
    }
  });

  router.register('trash:empty', {
    authorizeWorkspace: true,
    handler: async (_payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      await service.emptyTrash(ws);
      return { ok: true };
    }
  });

  router.register('app:get-toc-open', {
    handler: async () => ({ open: (await service.readState()).tocOpen })
  });

  router.register('app:set-toc-open', {
    validate: (payload) => {
      if (requireObject(payload)) return 'payload must be an object';
      return typeof (payload as Record<string, unknown>).open === 'boolean'
        ? null
        : 'open must be a boolean';
    },
    handler: async (payload) => {
      const state = await service.readState();
      state.tocOpen = (payload as { open: boolean }).open;
      await service.writeState(state);
      return { open: state.tocOpen };
    }
  });

  router.register('pages:properties', {
    authorizeWorkspace: true,
    validate: (payload) => requireStringField(payload, 'basePath'),
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      return service.pageProperties(ws, (payload as { basePath: string }).basePath);
    }
  });

  router.register('pages:save-tags', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const basePath = requireStringField(payload, 'basePath');
      if (basePath) return basePath;
      if (requireObject(payload)) return 'payload must be an object';
      const tags = (payload as Record<string, unknown>).tags;
      return Array.isArray(tags) && tags.every((item) => typeof item === 'string')
        ? null
        : 'tags must be a string array';
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { basePath: string; tags: string[] };
      return service.savePageTags(ws, data.basePath, data.tags);
    }
  });

  router.register('resources:list', {
    authorizeWorkspace: true,
    validate: (payload) => requireStringField(payload, 'basePath'),
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      return service.listResources(ws, (payload as { basePath: string }).basePath);
    }
  });

  router.register('resources:add', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const basePath = requireStringField(payload, 'basePath');
      if (basePath) return basePath;
      return optionalStringOrNullField(payload, 'title');
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { basePath: string; title?: string | null };
      const files = (await options.chooseResourceFiles?.()) ?? [];
      return service.addResources(
        ws,
        data.basePath,
        files,
        typeof data.title === 'string' ? data.title : undefined
      );
    }
  });

  router.register('resources:rename', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const basePath = requireStringField(payload, 'basePath');
      if (basePath) return basePath;
      const relativePath = requireStringField(payload, 'relativePath');
      if (relativePath) return relativePath;
      return requireStringField(payload, 'newName');
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { basePath: string; relativePath: string; newName: string };
      return service.renameResource(ws, data.basePath, data.relativePath, data.newName);
    }
  });

  router.register('resources:delete', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const basePath = requireStringField(payload, 'basePath');
      if (basePath) return basePath;
      return requireStringField(payload, 'relativePath');
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as { basePath: string; relativePath: string };
      return service.deleteResource(ws, data.basePath, data.relativePath);
    }
  });

  router.register('resources:restore-deleted', {
    authorizeWorkspace: true,
    validate: (payload) => {
      if (requireObject(payload)) return 'payload must be an object';
      const data = payload as Record<string, unknown>;
      const snapshot = data.snapshot as Record<string, unknown> | undefined;
      if (!snapshot || typeof snapshot !== 'object') return 'snapshot must be an object';
      if (typeof snapshot.path !== 'string') return 'snapshot.path must be a string';
      if (!(snapshot.bytes instanceof Uint8Array)) return 'snapshot.bytes must be bytes';
      if (data.trashId !== undefined && data.trashId !== null && typeof data.trashId !== 'string') {
        return 'trashId must be a string or null';
      }
      return null;
    },
    handler: async (payload, context) => {
      const ws = service.requireWorkspace(context.workspaceId);
      const data = payload as {
        snapshot: { path: string; bytes: Uint8Array };
        trashId?: string | null;
      };
      return service.restoreDeletedResource(ws, data.snapshot as never, data.trashId);
    }
  });
}

export { requireObject, requireStringField, RouterError };
export type { WorkspaceId };
