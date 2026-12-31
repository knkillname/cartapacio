/** Headless authorized-root runtime backing MCP tools and resources. */

import { Buffer } from 'node:buffer';
import { getTags, parseNote } from '../core/document/note.js';
import { flattenPages, searchFinal } from '../core/search/index.js';
import {
  asRelPath,
  joinRelPath,
  pageBaseFromContent,
  pageContentPath,
  parentPath,
  type RelPath
} from '../core/model/paths.js';
import { pageDisplayTitle, slugifyTitle } from '../core/notebook/index.js';
import type { SavePageRequest } from '../core/model/app.js';
import { WorkspaceRegistry } from '../electron/main/ipc/router.js';
import { NodePlatformPaths } from '../electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../electron/main/jobs/inline-runner.js';
import { NotebookService, type ActiveWorkspace } from '../electron/main/notebook/service.js';
import type { ConfigEdit as ConfigEditType } from '../core/config/edit.js';
import { completeProductivityLayout } from '../core/productivity/layout.js';
import { isTrashRetentionToken } from '../core/storage/trash-retention.js';
import {
  captureItem as captureProductivityItemCore,
  ProductivityError
} from '../core/productivity/workflow.js';
import { readProductivityOverview } from '../core/productivity/views.js';
import { McpError } from './errors.js';
import { AuthorizedRoots, type AuthorizedRoot } from './roots.js';

const NOW = '2026-12-27T00:00:00+00:00';

function toPagePath(rawPath: string): string {
  return rawPath.replace(/^\.\//u, '');
}

function safeBasePath(rawPath: string): RelPath {
  const normalized = toPagePath(rawPath);
  try {
    if (normalized.endsWith('.md')) {
      const base = pageBaseFromContent(asRelPath(normalized));
      if (!base) throw new Error('invalid');
      return base;
    }
    return asRelPath(normalized);
  } catch {
    throw new McpError('invalid-path', `Invalid page path: ${rawPath}`);
  }
}

interface RuntimeWorkspace {
  root: AuthorizedRoot;
  ws: ActiveWorkspace;
}

/** Authorized notebook operations shared by MCP stdio handlers. */
export class McpRuntime {
  readonly roots: AuthorizedRoots;
  readonly service: NotebookService;
  private readonly active = new Map<string, RuntimeWorkspace>();

  constructor(options: { cwd?: string; service?: NotebookService } = {}) {
    this.roots = new AuthorizedRoots(options.cwd ?? process.cwd());
    this.service =
      options.service ??
      new NotebookService({
        registry: new WorkspaceRegistry(),
        paths: new NodePlatformPaths(),
        jobRunner: new InlineJobRunner(),
        persistGuiState: false
      });
  }

  /** Validate every explicit root, initialize storage, and open all roots headlessly. */
  async start(notebookPaths: readonly string[]): Promise<void> {
    if (notebookPaths.length === 0) {
      throw new McpError('invalid-root', 'At least one --notebook <path> is required');
    }
    const added = notebookPaths.map((path) => this.roots.add(path));
    await this.service.init();
    const opened: RuntimeWorkspace[] = [];
    try {
      for (const root of added) {
        let result;
        try {
          result = await this.service.openNotebookPath(root.root, 'open');
        } catch (error) {
          throw new McpError(
            'invalid-root',
            error instanceof Error ? error.message : 'Could not open authorized notebook'
          );
        }
        const ws = this.service.requireWorkspace(result.snapshot.workspaceId);
        const entry = { root, ws };
        opened.push(entry);
        this.active.set(root.workspaceId, entry);
      }
    } catch (error) {
      for (const entry of opened) {
        try {
          this.service.close(entry.ws);
        } catch {
          // best-effort rollback of previously opened roots
        }
      }
      this.active.clear();
      throw error;
    }
  }

  /** Release all active workspaces, archive locks, and workspace timers. */
  close(): void {
    for (const entry of [...this.active.values()]) {
      try {
        this.service.close(entry.ws);
      } catch {
        // best-effort shutdown cleanup
      }
    }
    this.active.clear();
  }

  private workspace(workspaceId: string): RuntimeWorkspace {
    const entry = this.active.get(workspaceId);
    if (!entry) this.roots.require(workspaceId);
    if (!entry)
      throw new McpError('unauthorized-workspace', 'Workspace is not authorized or not open');
    return entry;
  }

  private resolvePage(
    workspaceId: string,
    rawPath: string
  ): {
    root: AuthorizedRoot;
    ws: ActiveWorkspace;
    basePath: RelPath;
    contentPath: RelPath;
    absolute: string | null;
  } {
    const basePath = safeBasePath(rawPath);
    const contentPath = pageContentPath(basePath);
    const resolved = this.roots.resolveRelative(workspaceId, String(contentPath));
    const entry = this.workspace(workspaceId);
    return {
      root: entry.root,
      ws: entry.ws,
      basePath,
      contentPath,
      absolute: resolved.absolute
    };
  }

  private allPageSummaries(ws: ActiveWorkspace) {
    return flattenPages(ws.pages).map((page) => ({
      path: String(page.basePath),
      title: ws.titles.get(String(page.basePath)) ?? pageDisplayTitle(page.basePath),
      pending: !page.hasContentFile,
      hasContentFile: page.hasContentFile
    }));
  }

  private async readData(workspaceId: string, rawPath: string) {
    const target = this.resolvePage(workspaceId, rawPath);
    const read = await this.service.readPage(target.ws, String(target.contentPath));
    if (read.kind === 'content') {
      let tags: string[] = [];
      try {
        const raw = await target.ws.storage.readText(target.contentPath);
        const note = parseNote(raw, '', NOW, NOW);
        if (note) tags = getTags(note.metadata) ?? [];
      } catch {
        tags = [];
      }
      return {
        workspaceId,
        path: String(target.basePath),
        title: read.title,
        displayTitle: read.displayTitle,
        pending: false,
        body: read.body,
        contentHash: read.baseline.hash,
        created: read.created,
        updated: read.updated,
        tags,
        draftKind: null
      };
    }
    return {
      workspaceId,
      path: String(target.basePath),
      title: read.title,
      displayTitle: read.displayTitle,
      pending: read.pending,
      body: '',
      contentHash: null,
      created: null,
      updated: null,
      tags: [],
      draftKind: read.draftKind
    };
  }

  listNotebooks() {
    return {
      notebooks: [...this.active.values()].map(({ root, ws }) => ({
        workspaceId: root.workspaceId,
        root: root.root,
        name: root.name,
        pageCount: flattenPages(ws.pages).length
      }))
    };
  }

  async refreshNotebook(workspaceId: string) {
    const entry = this.workspace(workspaceId);
    await this.service.refresh(entry.ws);
    const pages = this.allPageSummaries(entry.ws);
    return {
      notebook: {
        workspaceId,
        root: entry.root.root,
        name: entry.root.name,
        pageCount: pages.length
      },
      pages
    };
  }

  listPages(workspaceId: string) {
    const entry = this.workspace(workspaceId);
    return { pages: this.allPageSummaries(entry.ws) };
  }

  readPage(workspaceId: string, path: string) {
    return this.readData(workspaceId, path);
  }

  async searchPages(workspaceId: string, query: string, limit = 50) {
    const entry = this.workspace(workspaceId);
    const results = await searchFinal(entry.ws.storage, entry.ws.pages, query);
    return { results: results.slice(0, limit) };
  }

  async classifyLink(workspaceId: string, path: string, destinations: string[]) {
    const target = this.resolvePage(workspaceId, path);
    const results = await this.service.classify(
      target.ws,
      String(target.contentPath),
      destinations
    );
    return { results };
  }

  async createPage(
    workspaceId: string,
    input: { title: string; parentPath?: string | null; body?: string }
  ) {
    const entry = this.workspace(workspaceId);
    let parentBase: string | null = null;
    if (input.parentPath) {
      const parent = this.resolvePage(workspaceId, input.parentPath);
      parentBase = String(parent.basePath);
    }
    const created = await this.service.createNamed(entry.ws, parentBase, input.title);
    if (input.body !== undefined) {
      const current = await this.service.readPage(entry.ws, String(created.contentPath));
      if (current.kind === 'content') {
        const separator = current.body.endsWith('\n\n')
          ? ''
          : current.body.endsWith('\n')
            ? '\n'
            : '\n\n';
        const body = `${current.body}${separator}${input.body}`;
        const saved = await this.service.savePage(entry.ws, {
          contentPath: String(created.contentPath),
          title: current.title,
          body,
          baseline: current.baseline
        });
        if (saved.status !== 'saved') {
          throw new McpError('conflict', `Could not save new page body: ${saved.status}`);
        }
      }
    }
    return this.readData(workspaceId, String(created.contentPath));
  }

  async updatePage(
    workspaceId: string,
    input: { path: string; expectedHash: string; title?: string; body?: string }
  ) {
    const target = this.resolvePage(workspaceId, input.path);
    const current = await this.service.readPage(target.ws, String(target.contentPath));
    if (current.kind === 'content') {
      if (input.expectedHash !== current.baseline.hash) {
        throw new McpError('conflict', 'Page changed on disk since the provided content hash');
      }
      let basePath = String(target.basePath);
      let contentPath = String(target.contentPath);
      let baseline = current.baseline;
      let body = input.body ?? current.body;
      if (input.title !== undefined) {
        const renamed = await this.service.rename(target.ws, basePath, input.title);
        basePath = String(renamed.change?.newBase ?? basePath);
        contentPath = String(pageContentPath(asRelPath(basePath)));
        const fresh = await this.service.readPage(target.ws, contentPath);
        if (fresh.kind !== 'content') {
          throw new McpError('conflict', 'Renamed page is not readable');
        }
        baseline = fresh.baseline;
        body = input.body ?? fresh.body;
      }
      const request: SavePageRequest = {
        contentPath,
        title: input.title ?? current.title,
        body,
        baseline
      };
      const saved = await this.service.savePage(target.ws, request);
      if (saved.status !== 'saved') {
        throw new McpError('conflict', `Page changed on disk: ${saved.conflict}`);
      }
      return this.readData(workspaceId, basePath);
    }
    if (input.expectedHash !== '') {
      throw new McpError(
        'conflict',
        'Page does not exist; pass an empty expectedHash to materialize it'
      );
    }
    let basePath = target.basePath;
    let contentPath = target.contentPath;
    if (input.title !== undefined) {
      const wantedTitle = input.title;
      const parent = parentPath(basePath);
      const desiredBase = joinRelPath(parent, asRelPath(slugifyTitle(wantedTitle)));
      const desiredLower = String(desiredBase).toLowerCase();
      const occupied = flattenPages(target.ws.pages).some(
        (page) => page.basePath !== basePath && page.basePath.toLowerCase() === desiredLower
      );
      if (occupied) throw new McpError('conflict', 'A page with that name already exists');
      if (desiredLower !== String(basePath).toLowerCase()) {
        if (current.pending) {
          const renamed = await this.service.rename(target.ws, String(basePath), wantedTitle);
          basePath = asRelPath(String(renamed.change?.newBase ?? basePath));
        } else {
          basePath = desiredBase;
        }
        contentPath = pageContentPath(basePath);
      }
    }
    const saved = await this.service.savePage(target.ws, {
      contentPath: String(contentPath),
      title: input.title ?? current.displayTitle,
      body: input.body ?? '',
      baseline: null
    });
    if (saved.status !== 'saved') {
      throw new McpError('conflict', `Page changed on disk: ${saved.conflict}`);
    }
    return this.readData(workspaceId, String(basePath));
  }

  async renamePage(workspaceId: string, path: string, newTitle: string) {
    const target = this.resolvePage(workspaceId, path);
    const result = await this.service.rename(target.ws, String(target.basePath), newTitle);
    const newBase = result.change?.newBase ?? target.basePath;
    const data = await this.readData(workspaceId, String(newBase));
    return {
      workspaceId,
      path: String(newBase),
      contentPath: String(pageContentPath(newBase)),
      title: data.title,
      rewriteErrors: result.rewriteErrors ?? []
    };
  }

  async movePage(workspaceId: string, path: string, newParentPath?: string | null) {
    const target = this.resolvePage(workspaceId, path);
    let parentBase: string | null = null;
    if (newParentPath) {
      parentBase = String(safeBasePath(newParentPath));
      this.roots.resolveRelative(workspaceId, String(parentBase));
    }
    const result = await this.service.move(target.ws, String(target.basePath), parentBase);
    const newBase = result.change?.newBase ?? target.basePath;
    const data = await this.readData(workspaceId, String(newBase));
    return {
      workspaceId,
      path: String(newBase),
      contentPath: String(pageContentPath(newBase)),
      title: data.title,
      rewriteErrors: result.rewriteErrors ?? []
    };
  }

  private trashContext(workspaceId: string) {
    const entry = this.workspace(workspaceId);
    if (!this.service.snapshot(entry.ws).config.activePlugins.includes('trash')) {
      throw new McpError('plugin-inactive', 'The trash plugin is disabled for this notebook');
    }
    return entry;
  }

  async deletePage(workspaceId: string, path: string) {
    const target = this.resolvePage(workspaceId, path);
    this.trashContext(workspaceId);
    const result = await this.service.deletePage(target.ws, String(target.basePath));
    if (result.trashId === null) {
      throw new McpError('plugin-inactive', 'The trash plugin is disabled for this notebook');
    }
    return { workspaceId, path: String(target.basePath), trashId: result.trashId };
  }

  async getPageProperties(workspaceId: string, path: string) {
    const target = this.resolvePage(workspaceId, path);
    return this.service.pageProperties(target.ws, String(target.basePath));
  }

  async setPageTags(workspaceId: string, path: string, tags: string[]) {
    const target = this.resolvePage(workspaceId, path);
    const result = await this.service.savePageTags(target.ws, String(target.basePath), tags);
    return { properties: result.properties };
  }

  async listPendingTasks(workspaceId: string) {
    const entry = this.workspace(workspaceId);
    return this.service.collectTasks(entry.ws);
  }

  async completeTask(
    workspaceId: string,
    notePath: string,
    markerStart: number,
    markerEnd: number
  ) {
    this.roots.resolveRelative(workspaceId, notePath);
    const entry = this.workspace(workspaceId);
    await this.service.completeTask(entry.ws, notePath, markerStart, markerEnd);
    return { ok: true };
  }

  async openJournal(workspaceId: string, year: number, month: number, day: number) {
    const entry = this.workspace(workspaceId);
    const result = await this.service.openJournal(entry.ws, year, month, day);
    return { path: String(result.relativePath), created: result.created };
  }

  async journalCalendar(workspaceId: string, year: number, month: number) {
    const entry = this.workspace(workspaceId);
    return { days: await this.service.journalCalendar(entry.ws, year, month) };
  }

  private productivityContext(workspaceId: string) {
    const entry = this.workspace(workspaceId);
    const snapshot = this.service.snapshot(entry.ws);
    if (!snapshot.config.activePlugins.includes('productivity')) {
      throw new McpError(
        'productivity-disabled',
        'The productivity plugin is disabled for this notebook'
      );
    }
    const layout = completeProductivityLayout(entry.ws.configLoad.config.productivityLayout);
    if (!layout) {
      throw new McpError(
        'productivity-unconfigured',
        'The productivity layout is missing or invalid for this notebook'
      );
    }
    return { entry, layout };
  }

  async getProductivityOverview(workspaceId: string) {
    const { entry, layout } = this.productivityContext(workspaceId);
    await this.service.refresh(entry.ws);
    const overview = await readProductivityOverview(entry.ws.storage, entry.ws.pages, layout, NOW);
    return { workspaceId, ...overview };
  }

  async captureProductivityItem(workspaceId: string, text: string) {
    if (text.trim() === '') {
      throw new McpError('invalid-arguments', 'text must not be empty');
    }
    const { entry, layout } = this.productivityContext(workspaceId);
    try {
      const capture = await captureProductivityItemCore(entry.ws.storage, layout, text, NOW);
      await this.service.refresh(entry.ws);
      return {
        captured: true,
        path: String(capture.path),
        blockText: capture.blockText
      };
    } catch (error) {
      if (error instanceof ProductivityError) {
        throw new McpError(error.code, error.message);
      }
      throw error;
    }
  }

  async listResources(workspaceId: string, path: string) {
    const target = this.resolvePage(workspaceId, path);
    const resources = await this.service.listResources(target.ws, String(target.basePath));
    return { resources };
  }

  async addResource(
    workspaceId: string,
    input: { path: string; name: string; title?: string; text?: string; base64?: string }
  ) {
    if (
      input.name.trim() === '' ||
      input.name.includes('/') ||
      input.name.includes('\\') ||
      input.name.startsWith('.')
    ) {
      throw new McpError('invalid-arguments', 'Resource name must be a non-hidden file name');
    }
    const hasText = input.text !== undefined;
    const hasBase64 = input.base64 !== undefined;
    if (hasText === hasBase64) {
      throw new McpError('invalid-arguments', 'Provide exactly one of text or base64');
    }
    const bytes = hasText
      ? new TextEncoder().encode(input.text ?? '')
      : new Uint8Array(Buffer.from(input.base64 ?? '', 'base64'));
    const target = this.resolvePage(workspaceId, input.path);
    const result = await this.service.addResources(
      target.ws,
      String(target.basePath),
      [{ name: input.name, bytes }],
      input.title
    );
    return { resources: result.resources, rewriteErrors: result.rewriteErrors ?? [] };
  }

  async renameResource(workspaceId: string, path: string, relativePath: string, newName: string) {
    const target = this.resolvePage(workspaceId, path);
    this.roots.resolveRelative(workspaceId, `${String(target.basePath)}/${relativePath}`);
    const result = await this.service.renameResource(
      target.ws,
      String(target.basePath),
      relativePath,
      newName
    );
    return { resources: result.resources, rewriteErrors: result.rewriteErrors ?? [] };
  }

  async deleteResource(workspaceId: string, path: string, relativePath: string) {
    const target = this.resolvePage(workspaceId, path);
    this.trashContext(workspaceId);
    this.roots.resolveRelative(workspaceId, `${String(target.basePath)}/${relativePath}`);
    const result = await this.service.deleteResource(
      target.ws,
      String(target.basePath),
      relativePath
    );
    if (result.id === null) {
      throw new McpError('plugin-inactive', 'The trash plugin is disabled for this notebook');
    }
    return {
      id: result.id,
      relativePath: String(result.relativePath),
      resources: result.resources,
      rewriteErrors: result.rewriteErrors ?? []
    };
  }

  async listTrash(workspaceId: string) {
    const entry = this.trashContext(workspaceId);
    return { entries: await this.service.listTrash(entry.ws) };
  }

  async restoreTrashEntry(workspaceId: string, id: string) {
    const entry = this.trashContext(workspaceId);
    const entries = await this.service.listTrash(entry.ws);
    const target = entries.find((candidate) => candidate.id === id);
    if (!target) {
      for (const other of this.active.values()) {
        if (other.ws.record.id === entry.ws.record.id) continue;
        if (!this.service.snapshot(other.ws).config.activePlugins.includes('trash')) continue;
        const otherEntries = await this.service.listTrash(other.ws);
        if (otherEntries.some((candidate) => candidate.id === id)) {
          throw new McpError(
            'unauthorized-workspace',
            'Trash entry belongs to another authorized notebook'
          );
        }
      }
      throw new McpError('not-found', 'Trash entry not found');
    }
    await this.service.restoreTrashEntry(entry.ws, id);
    return { workspaceId, restored: true };
  }

  async deleteTrashEntry(workspaceId: string, id: string, confirm: boolean) {
    const entry = this.trashContext(workspaceId);
    if (confirm !== true) {
      throw new McpError(
        'confirmation-required',
        'Permanent Trash deletion requires confirm: true'
      );
    }
    const entries = await this.service.listTrash(entry.ws);
    if (!entries.some((candidate) => candidate.id === id)) {
      throw new McpError('not-found', 'Trash entry not found in this workspace');
    }
    await this.service.deleteTrash(entry.ws, id);
    return { ok: true };
  }

  async emptyTrash(workspaceId: string, confirm: boolean) {
    const entry = this.trashContext(workspaceId);
    if (confirm !== true) {
      throw new McpError('confirmation-required', 'Emptying Trash requires confirm: true');
    }
    await this.service.emptyTrash(entry.ws);
    return { ok: true };
  }

  getNotebookConfig(workspaceId: string) {
    const entry = this.workspace(workspaceId);
    return { config: this.service.snapshot(entry.ws).config };
  }

  async updateNotebookConfig(workspaceId: string, rawEdit: unknown) {
    const edit = this.normalizeConfigEdit(rawEdit);
    const entry = this.workspace(workspaceId);
    const result = await this.service.updateConfig(entry.ws, edit);
    return { config: result.config, changed: result.changed };
  }

  private normalizeConfigEdit(rawEdit: unknown): ConfigEditType {
    if (!rawEdit || typeof rawEdit !== 'object' || Array.isArray(rawEdit)) {
      throw new McpError('invalid-arguments', 'edit must be an object');
    }
    const edit = rawEdit as Record<string, unknown>;
    const kind = edit.kind;
    const path = typeof edit.path === 'string' ? edit.path : edit.path === null ? null : undefined;
    const id = typeof edit.id === 'string' ? edit.id : undefined;
    const enabled = typeof edit.enabled === 'boolean' ? edit.enabled : undefined;
    const retention = edit.retention;
    switch (kind) {
      case 'set-initial-page':
        if (path === undefined) throw new McpError('invalid-arguments', 'path is required');
        return { kind, path };
      case 'set-journal-folder':
        if (path === undefined) throw new McpError('invalid-arguments', 'path is required');
        return { kind, path };
      case 'set-page-template':
        if (path === undefined) throw new McpError('invalid-arguments', 'path is required');
        return { kind, path };
      case 'add-ignored-folder':
      case 'remove-ignored-folder':
        if (typeof path !== 'string')
          throw new McpError('invalid-arguments', 'path must be a string');
        return { kind, path };
      case 'set-capability-override':
      case 'set-plugin-override':
        if (id === undefined || enabled === undefined) {
          throw new McpError('invalid-arguments', 'id and enabled are required');
        }
        return { kind, id, enabled };
      case 'remove-capability-override':
      case 'remove-plugin-override':
        if (id === undefined) throw new McpError('invalid-arguments', 'id is required');
        return { kind, id };
      case 'set-trash-retention':
        if (retention !== null && !isTrashRetentionToken(retention)) {
          throw new McpError(
            'invalid-arguments',
            'retention must be one of 1h, 1d, 3d, 7d, 14d, 30d, or null'
          );
        }
        return { kind, retention };
      default:
        throw new McpError('invalid-arguments', `Unknown configuration edit kind: ${String(kind)}`);
    }
  }

  async listResourceEntries() {
    const resources: { uri: string; name: string; description: string; mimeType: string }[] = [];
    for (const { root, ws } of this.active.values()) {
      resources.push({
        uri: `cartapacio://${root.workspaceId}`,
        name: `notebook: ${root.name}`,
        description: 'Authorized Cartapacio notebook summary.',
        mimeType: 'application/json'
      });
      for (const page of flattenPages(ws.pages)) {
        if (!page.hasContentFile) continue;
        const encoded = String(page.basePath)
          .split('/')
          .map((segment) => encodeURIComponent(segment))
          .join('/');
        resources.push({
          uri: `cartapacio://${root.workspaceId}/${encoded}`,
          name: `${root.name}/${page.basePath}`,
          description: `Cartapacio page ${page.basePath}`,
          mimeType: 'application/json'
        });
      }
    }
    return resources;
  }

  async readResourceUri(uri: string) {
    const match = /^cartapacio:\/\/([^/]+)(?:\/(.*))?$/u.exec(uri);
    if (!match) throw new McpError('invalid-uri', `Invalid Cartapacio resource URI: ${uri}`);
    const workspaceId = decodeURIComponent(match[1] ?? '');
    const rawPath = match[2] ? decodeURIComponent(match[2]) : '';
    const entry = this.workspace(workspaceId);
    if (rawPath === '') {
      const data = this.listNotebooks().notebooks.find(
        (notebook) => notebook.workspaceId === workspaceId
      );
      if (!data) throw new McpError('not-found', 'Notebook resource not found');
      return {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify(data)
      };
    }
    const target = this.resolvePage(workspaceId, rawPath);
    const flat = flattenPages(entry.ws.pages);
    if (
      !flat.some((page) => String(page.basePath) === String(target.basePath) && page.hasContentFile)
    ) {
      throw new McpError('not-found', `Page resource not found: ${rawPath}`);
    }
    const data = await this.readData(workspaceId, rawPath);
    return { uri, mimeType: 'application/json', text: JSON.stringify(data) };
  }
}
