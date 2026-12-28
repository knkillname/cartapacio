/** Validated IPC handlers for productivity workflow operations. */

import type {
  ActionAnnotationInput,
  ActionDestination,
  ClarifyDecision,
  ProductivityActionRef,
  ProductivityItemSnapshot
} from '../../../core/productivity/workflow.js';
import type { CaptureResult } from '../../../core/productivity/workflow.js';
import type { ProductivityLayoutInput } from '../../../core/productivity/layout.js';
import type { ProductivityReviewState } from '../../../core/productivity/review.js';
import type { ProjectStatus } from '../../../core/productivity/metadata.js';
import { RouterError, requireObject, requireStringField, type IpcRouter } from '../ipc/router.js';
import type { NotebookService } from '../notebook/service.js';
import type { ProductivityService } from './service.js';

function objectField(payload: unknown, field: string): Record<string, unknown> | string {
  if (requireObject(payload)) return 'payload must be an object';
  const value = (payload as Record<string, unknown>)[field];
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return `${field} must be an object`;
  }
  return value as Record<string, unknown>;
}

function numberValue(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function validateSnapshotObject(value: Record<string, unknown>, action = false): string | null {
  if (typeof value.notePath !== 'string' || value.notePath.trim() === '') {
    return 'notePath must be a string';
  }
  if (!numberValue(value.blockStart) || !numberValue(value.blockEnd)) {
    return 'blockStart and blockEnd must be non-negative integers';
  }
  if (typeof value.blockText !== 'string' || typeof value.text !== 'string') {
    return 'blockText and text must be strings';
  }
  if (action && (!numberValue(value.markerStart) || !numberValue(value.markerEnd))) {
    return 'markerStart and markerEnd must be non-negative integers';
  }
  return null;
}

function validateAnnotations(value: unknown): string | null {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return 'annotations must be an object';
  }
  const data = value as Record<string, unknown>;
  if (
    data.contexts !== undefined &&
    (!Array.isArray(data.contexts) || !data.contexts.every((item) => typeof item === 'string'))
  ) {
    return 'annotations.contexts must be a string array';
  }
  if (
    data.minutes !== undefined &&
    data.minutes !== null &&
    (typeof data.minutes !== 'number' || !Number.isFinite(data.minutes))
  ) {
    return 'annotations.minutes must be a number or null';
  }
  if (
    data.energy !== undefined &&
    data.energy !== null &&
    !['low', 'medium', 'high'].includes(String(data.energy))
  ) {
    return 'annotations.energy must be low, medium, high, or null';
  }
  return null;
}

function validateDestination(value: unknown): string | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return 'destination must be an object';
  }
  const data = value as Record<string, unknown>;
  if (data.kind === 'actions') return null;
  if (data.kind === 'project' && typeof data.path === 'string' && data.path.trim() !== '')
    return null;
  return 'destination must be an actions or project destination';
}

function validateClarifyDecision(value: unknown): string | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return 'decision must be an object';
  }
  const data = value as Record<string, unknown>;
  switch (data.kind) {
    case 'discard':
    case 'do-now':
      return null;
    case 'reference': {
      if (typeof data.text !== 'string') return 'text must be a string';
      if (data.target === null || typeof data.target !== 'object' || Array.isArray(data.target)) {
        return 'target must be an object';
      }
      const target = data.target as Record<string, unknown>;
      if (typeof target.path !== 'string') return 'target.path must be a string';
      if (target.kind === 'existing') return null;
      if (target.kind === 'new' && typeof target.title === 'string') return null;
      return 'target must be existing or new';
    }
    case 'someday':
      return typeof data.text === 'string' ? null : 'text must be a string';
    case 'next-action':
      if (typeof data.text !== 'string') return 'text must be a string';
      return validateDestination(data.destination) ?? validateAnnotations(data.annotations);
    case 'scheduled':
      if (typeof data.text !== 'string' || typeof data.scheduled !== 'string') {
        return 'text and scheduled must be strings';
      }
      return validateDestination(data.destination) ?? validateAnnotations(data.annotations);
    case 'waiting': {
      if (typeof data.text !== 'string') return 'text must be a string';
      if (
        data.followUp !== undefined &&
        data.followUp !== null &&
        typeof data.followUp !== 'string'
      ) {
        return 'followUp must be a string or null';
      }
      const destinationError = validateDestination(data.destination);
      if (destinationError) return destinationError;
      const destination = data.destination as Record<string, unknown>;
      if (destination.kind !== 'waiting' && destination.kind !== 'project') {
        return 'waiting destination must be waiting or project';
      }
      return validateAnnotations(data.annotations);
    }
    case 'project':
      if (
        typeof data.text !== 'string' ||
        typeof data.title !== 'string' ||
        typeof data.outcome !== 'string'
      ) {
        return 'text, title, and outcome must be strings';
      }
      if (data.projectPath !== undefined && typeof data.projectPath !== 'string') {
        return 'projectPath must be a string';
      }
      return validateAnnotations(data.annotations);
    default:
      return 'unknown clarification decision';
  }
}

/** Register all productivity IPC commands on the validated router. */
export function registerProductivityHandlers(
  router: IpcRouter,
  notebooks: NotebookService,
  productivity: ProductivityService
): void {
  router.register('productivity:overview', {
    authorizeWorkspace: true,
    handler: (_payload, context) =>
      productivity.overview(notebooks.requireWorkspace(context.workspaceId))
  });

  router.register('productivity:capture', {
    authorizeWorkspace: true,
    validate: (payload) => requireStringField(payload, 'text', true),
    handler: (payload, context) =>
      productivity.capture(
        notebooks.requireWorkspace(context.workspaceId),
        (payload as { text: string }).text
      )
  });

  router.register('productivity:clarify', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const snapshot = objectField(payload, 'snapshot');
      if (typeof snapshot === 'string') return snapshot;
      const snapshotError = validateSnapshotObject(snapshot);
      if (snapshotError) return snapshotError;
      const decision = objectField(payload, 'decision');
      if (typeof decision === 'string') return decision;
      return validateClarifyDecision(decision);
    },
    handler: (payload, context) => {
      const data = payload as { snapshot: ProductivityItemSnapshot; decision: ClarifyDecision };
      return productivity.clarify(
        notebooks.requireWorkspace(context.workspaceId),
        data.snapshot,
        data.decision
      );
    }
  });

  router.register('productivity:complete-action', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const action = objectField(payload, 'action');
      if (typeof action === 'string') return action;
      return validateSnapshotObject(action, true);
    },
    handler: (payload, context) =>
      productivity.completeAction(
        notebooks.requireWorkspace(context.workspaceId),
        (payload as { action: ProductivityActionRef }).action
      )
  });

  router.register('productivity:set-project-status', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const pathError = requireStringField(payload, 'path');
      if (pathError) return pathError;
      const data = payload as Record<string, unknown>;
      if (!['active', 'someday', 'done'].includes(String(data.status))) {
        return 'status must be active, someday, or done';
      }
      if (data.confirmOpenTasks !== undefined && typeof data.confirmOpenTasks !== 'boolean') {
        return 'confirmOpenTasks must be boolean';
      }
      return null;
    },
    handler: (payload, context) => {
      const data = payload as {
        path: string;
        status: ProjectStatus;
        confirmOpenTasks?: boolean;
      };
      return productivity.setProjectStatus(
        notebooks.requireWorkspace(context.workspaceId),
        data.path,
        data.status,
        data.confirmOpenTasks === true
      );
    }
  });

  router.register('productivity:add-action', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const destination = objectField(payload, 'destination');
      if (typeof destination === 'string') return destination;
      const destinationError = validateDestination(destination);
      if (destinationError) return destinationError;
      const textError = requireStringField(payload, 'text', true);
      if (textError) return textError;
      return validateAnnotations((payload as Record<string, unknown>).annotations);
    },
    handler: (payload, context) => {
      const data = payload as {
        destination: ActionDestination;
        text: string;
        annotations?: ActionAnnotationInput;
      };
      return productivity.addAction(
        notebooks.requireWorkspace(context.workspaceId),
        data.destination,
        data.text,
        data.annotations
      );
    }
  });

  router.register('productivity:save-layout', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const layout = objectField(payload, 'layout');
      if (typeof layout === 'string') return layout;
      for (const field of ['inbox', 'actions', 'waiting', 'someday', 'projectsFolder']) {
        if (typeof layout[field] !== 'string') return `layout.${field} must be a string`;
      }
      return null;
    },
    handler: (payload, context) =>
      productivity.saveLayout(
        notebooks.requireWorkspace(context.workspaceId),
        (payload as { layout: ProductivityLayoutInput }).layout
      )
  });

  router.register('productivity:undo-capture', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const capture = objectField(payload, 'capture');
      if (typeof capture === 'string') return capture;
      if (typeof capture.path !== 'string') return 'capture.path must be a string';
      if (!numberValue(capture.blockStart) || !numberValue(capture.blockEnd)) {
        return 'capture offsets must be non-negative integers';
      }
      return typeof capture.blockText === 'string' ? null : 'capture.blockText must be a string';
    },
    handler: (payload, context) =>
      productivity.undoCapture(
        notebooks.requireWorkspace(context.workspaceId),
        (payload as { capture: CaptureResult }).capture
      )
  });

  router.register('productivity:undo-remove', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const undo = objectField(payload, 'undo');
      if (typeof undo === 'string') return undo;
      if (typeof undo.path !== 'string') return 'undo.path must be a string';
      return typeof undo.blockText === 'string' ? null : 'undo.blockText must be a string';
    },
    handler: (payload, context) =>
      productivity.undoRemove(
        notebooks.requireWorkspace(context.workspaceId),
        (payload as { undo: { path: string; blockText: string } }).undo
      )
  });

  router.register('productivity:review-load', {
    authorizeWorkspace: true,
    handler: (_payload, context) =>
      productivity.loadReviewState(notebooks.requireWorkspace(context.workspaceId))
  });

  router.register('productivity:review-save', {
    authorizeWorkspace: true,
    validate: (payload) => {
      const state = objectField(payload, 'state');
      if (typeof state === 'string') return state;
      if (
        state.lastCompletedAt !== null &&
        state.lastCompletedAt !== undefined &&
        typeof state.lastCompletedAt !== 'string'
      ) {
        return 'lastCompletedAt must be a string or null';
      }
      if (state.inProgress !== null && state.inProgress !== undefined) {
        if (typeof state.inProgress !== 'object' || Array.isArray(state.inProgress)) {
          return 'inProgress must be an object or null';
        }
        const progress = state.inProgress as Record<string, unknown>;
        if (typeof progress.currentSection !== 'string') return 'currentSection must be a string';
        if (
          !Array.isArray(progress.completedSections) ||
          !progress.completedSections.every((item) => typeof item === 'string')
        ) {
          return 'completedSections must be a string array';
        }
      }
      return null;
    },
    handler: (payload, context) =>
      productivity.saveReviewState(
        notebooks.requireWorkspace(context.workspaceId),
        (payload as { state: ProductivityReviewState }).state
      )
  });
}

export { RouterError };
