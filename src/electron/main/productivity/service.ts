/**
 * Electron host orchestration for the productivity plugin. Composes pure core
 * workflow/projections with notebook storage, config refreshes, and app-local
 * review state without exposing filesystem paths to the renderer.
 */

import type { NotebookConfigDto, NotebookSnapshotDto } from '../../../core/model/app.js';
import { asRelPath } from '../../../core/model/paths.js';
import type { CoreErrorCode } from '../../../core/model/types.js';
import type { ConfigEdit } from '../../../core/config/edit.js';
import type {
  ProductivityLayout,
  ProductivityLayoutInput
} from '../../../core/productivity/layout.js';
import {
  completeProductivityLayout,
  validateProductivityLayout
} from '../../../core/productivity/layout.js';
import type {
  ClarifyDecision,
  ClarifyResult,
  CaptureResult,
  ProductivityActionRef,
  ProductivityItemSnapshot,
  SetProjectStatusResult,
  ActionDestination,
  ActionAnnotationInput
} from '../../../core/productivity/workflow.js';
import {
  addProductivityAction,
  captureItem,
  clarifyItem,
  completeProductivityAction,
  ProductivityError,
  restoreRemovedItem,
  setProjectStatus,
  undoCapture
} from '../../../core/productivity/workflow.js';
import type { ProductivityOverview } from '../../../core/productivity/views.js';
import { readProductivityOverview } from '../../../core/productivity/views.js';
import type { ProductivityReviewState } from '../../../core/productivity/review.js';
import { parseReviewState, serializeReviewState } from '../../../core/productivity/review.js';
import type { ProjectStatus } from '../../../core/productivity/metadata.js';
import type { NodePlatformPaths } from '../adapters/platform-paths.js';
import { NodeStorageAdapter } from '../adapters/node-storage.js';
import { RouterError } from '../ipc/router.js';
import type { ActiveWorkspace, NotebookService } from '../notebook/service.js';
import { nowIso } from '../notebook/presentation.js';

/** Host adapter composing productivity operations with a notebook workspace. */
export class ProductivityService {
  private readonly notebooks: NotebookService;
  private readonly stateStorage: NodeStorageAdapter;

  constructor(paths: NodePlatformPaths, notebooks: NotebookService) {
    this.notebooks = notebooks;
    this.stateStorage = new NodeStorageAdapter(paths.rootPath('state'), { create: true });
  }

  private mapError(error: unknown): never {
    if (error instanceof ProductivityError) {
      const code: CoreErrorCode =
        error.code === 'invalid-target' ? 'invalid-path' : (error.code as CoreErrorCode);
      throw new RouterError(code, error.message, error.path);
    }
    throw error;
  }

  private layoutFor(ws: ActiveWorkspace): ProductivityLayout {
    const layout = completeProductivityLayout(ws.configLoad.config.productivityLayout);
    if (!layout) {
      throw new RouterError(
        'invalid-path',
        'Productivity layout is not configured',
        'productivity'
      );
    }
    return layout;
  }

  private suppress(ws: ActiveWorkspace): void {
    ws.suppressUntil = Date.now() + 800;
  }

  async overview(ws: ActiveWorkspace): Promise<ProductivityOverview> {
    const layout = this.layoutFor(ws);
    try {
      await ws.workspaceIndex.update(ws.storage, ws.pages, ws.ignoredFolders);
      return await readProductivityOverview(ws.storage, ws.pages, layout, nowIso(), {
        workspaceIndex: ws.workspaceIndex
      });
    } catch (error) {
      this.mapError(error);
    }
  }

  async capture(
    ws: ActiveWorkspace,
    text: string
  ): Promise<{ capture: CaptureResult; snapshot: NotebookSnapshotDto }> {
    const layout = this.layoutFor(ws);
    try {
      this.suppress(ws);
      const capture = await captureItem(ws.storage, layout, text, nowIso());
      await this.notebooks.refresh(ws);
      return { capture, snapshot: this.notebooks.snapshot(ws) };
    } catch (error) {
      this.mapError(error);
    }
  }

  async clarify(
    ws: ActiveWorkspace,
    snapshot: ProductivityItemSnapshot,
    decision: ClarifyDecision
  ): Promise<{ result: ClarifyResult; snapshot: NotebookSnapshotDto }> {
    const layout = this.layoutFor(ws);
    try {
      this.suppress(ws);
      const result = await clarifyItem(ws.storage, layout, snapshot, decision, nowIso());
      await this.notebooks.refresh(ws);
      return { result, snapshot: this.notebooks.snapshot(ws) };
    } catch (error) {
      this.mapError(error);
    }
  }

  async completeAction(
    ws: ActiveWorkspace,
    action: ProductivityActionRef
  ): Promise<{ snapshot: NotebookSnapshotDto }> {
    try {
      this.suppress(ws);
      await completeProductivityAction(ws.storage, action, nowIso());
      await this.notebooks.refresh(ws);
      return { snapshot: this.notebooks.snapshot(ws) };
    } catch (error) {
      this.mapError(error);
    }
  }

  async setProjectStatus(
    ws: ActiveWorkspace,
    path: string,
    status: ProjectStatus,
    confirmOpenTasks: boolean
  ): Promise<{ result: SetProjectStatusResult; snapshot: NotebookSnapshotDto }> {
    try {
      this.suppress(ws);
      const result = await setProjectStatus(ws.storage, asRelPath(path), status, nowIso(), {
        confirmOpenTasks
      });
      await this.notebooks.refresh(ws);
      return { result, snapshot: this.notebooks.snapshot(ws) };
    } catch (error) {
      this.mapError(error);
    }
  }

  async addAction(
    ws: ActiveWorkspace,
    destination: ActionDestination,
    text: string,
    annotations?: ActionAnnotationInput
  ): Promise<{ destinationPath: string; snapshot: NotebookSnapshotDto }> {
    const layout = this.layoutFor(ws);
    try {
      this.suppress(ws);
      const destinationPath = await addProductivityAction(
        ws.storage,
        layout,
        destination,
        text,
        annotations,
        nowIso()
      );
      await this.notebooks.refresh(ws);
      return { destinationPath, snapshot: this.notebooks.snapshot(ws) };
    } catch (error) {
      this.mapError(error);
    }
  }

  async undoCapture(
    ws: ActiveWorkspace,
    capture: CaptureResult
  ): Promise<{ snapshot: NotebookSnapshotDto }> {
    try {
      this.suppress(ws);
      await undoCapture(ws.storage, capture, nowIso());
      await this.notebooks.refresh(ws);
      return { snapshot: this.notebooks.snapshot(ws) };
    } catch (error) {
      this.mapError(error);
    }
  }

  async undoRemove(
    ws: ActiveWorkspace,
    undo: { path: string; blockText: string }
  ): Promise<{ snapshot: NotebookSnapshotDto }> {
    try {
      this.suppress(ws);
      const layout = this.layoutFor(ws);
      const path = undo.path === layout.inbox ? layout.inbox : asRelPath(undo.path);
      await restoreRemovedItem(ws.storage, { path, blockText: undo.blockText }, nowIso());
      await this.notebooks.refresh(ws);
      return { snapshot: this.notebooks.snapshot(ws) };
    } catch (error) {
      this.mapError(error);
    }
  }

  async saveLayout(
    ws: ActiveWorkspace,
    input: ProductivityLayoutInput
  ): Promise<NotebookSnapshotDto & { changed: boolean }> {
    const validation = validateProductivityLayout(input, ws.configLoad.config.ignoredFolders);
    if (!validation.ok) {
      const first = validation.problems[0];
      throw new RouterError(
        'invalid-path',
        `Invalid productivity path: ${first?.field ?? 'layout'}`,
        first
          ? `productivity.${first.field.replace('projectsFolder', 'projects_folder')}`
          : 'productivity'
      );
    }
    const edit: ConfigEdit = { kind: 'set-productivity-layout', layout: input };
    const result = await this.notebooks.updateConfig(ws, edit);
    return {
      ...result,
      config: {
        ...result.config,
        productivityLayout: { ...result.config.productivityLayout }
      } as NotebookConfigDto
    };
  }

  private reviewStatePath(ws: ActiveWorkspace): ReturnType<typeof asRelPath> {
    return asRelPath(`productivity-review-${ws.workspaceKey}.conf`);
  }

  async loadReviewState(ws: ActiveWorkspace): Promise<ProductivityReviewState> {
    const path = this.reviewStatePath(ws);
    const stat = await this.stateStorage.stat(path);
    if (!stat || stat.kind !== 'file') return parseReviewState(null);
    try {
      return parseReviewState(await this.stateStorage.readText(path));
    } catch {
      return parseReviewState(null);
    }
  }

  async saveReviewState(
    ws: ActiveWorkspace,
    state: ProductivityReviewState
  ): Promise<ProductivityReviewState> {
    const path = this.reviewStatePath(ws);
    const sanitized = parseReviewState(serializeReviewState(state));
    const bytes = new TextEncoder().encode(serializeReviewState(sanitized));
    const stat = await this.stateStorage.stat(path);
    if (stat?.kind === 'file') {
      await this.stateStorage.writeAtomic(path, bytes, {
        expected: await this.stateStorage.baseline(path),
        preserveMode: true
      });
    } else {
      await this.stateStorage.writeExclusive(path, bytes, { createParents: true });
    }
    return sanitized;
  }
}
