/** Shared serializable DTOs exchanged between host service, IPC, and Vue UI. */

import type { FileBaseline, WorkspaceId, PageNode } from './types.js';
import type { RelPath } from './paths.js';
import type { ProductivityLayoutConfig } from '../productivity/layout.js';

/** UI page tree node with resolved display title. */
export interface PageDto {
  basePath: RelPath;
  contentPath: RelPath;
  name: string;
  title: string;
  pending: boolean;
  hasContentFile: boolean;
  subpages: PageDto[];
}

/** Effective notebook config/settings summary for the renderer. */
export interface NotebookConfigDto {
  initialPage: string | null;
  ignoredFolders: string[];
  journalFolder: string;
  pageTemplate: string | null;
  productivityLayout: ProductivityLayoutConfig;
  capabilityOverrides: Record<string, boolean>;
  pluginOverrides: Record<string, boolean>;
  diagnostics: { key: string; kind: string }[];
  activeFeatures: string[];
  activePlugins: string[];
  capabilityOverrideIds: string[];
  pluginOverrideIds: string[];
}

/** Snapshot of the active notebook delivered to the renderer. */
export interface NotebookSnapshotDto {
  workspaceId: WorkspaceId;
  rootDisplayPath: string;
  rootName: string;
  pages: PageDto[];
  config: NotebookConfigDto;
  generation: number;
  pageCount: number;
}

/** Initial/last page target opened after notebook activation. */
export interface OpenPageTarget {
  basePath: RelPath;
  contentPath: RelPath;
  draft: boolean;
}

/** Result of opening or restoring a notebook. */
export interface NotebookOpenResult {
  snapshot: NotebookSnapshotDto;
  opened: OpenPageTarget | null;
  notices: string[];
}

/** Page content read result (existing note or in-memory draft). */
export type PageReadResult =
  | {
      kind: 'content';
      contentPath: RelPath;
      basePath: RelPath;
      title: string;
      displayTitle: string;
      body: string;
      created: string;
      updated: string;
      baseline: FileBaseline;
    }
  | {
      kind: 'draft';
      contentPath: RelPath;
      basePath: RelPath;
      title: string;
      displayTitle: string;
      body: string;
      pending: boolean;
      draftKind: 'pending' | 'missing-link';
      baseline: null;
    };

/** Save request body from renderer. */
export interface SavePageRequest {
  contentPath: string;
  title: string;
  body: string;
  baseline: FileBaseline | null;
  force?: boolean;
}

/** Save result including conflict classification for UI dialogs. */
export type SavePageResult =
  | {
      status: 'saved';
      contentPath: RelPath;
      basePath: RelPath;
      title: string;
      displayTitle: string;
      body: string;
      baseline: FileBaseline;
      created: boolean;
      createdTimestamp: string;
      updatedTimestamp: string;
    }
  | {
      status: 'conflict';
      conflict: 'modified-note' | 'missing' | 'non-note';
    };

/** Result of a page mutation that refreshes the notebook snapshot. */
export interface PageMutationResult {
  snapshot: NotebookSnapshotDto;
  change?: { oldBase: RelPath; newBase: RelPath };
  rewriteErrors?: { notePath: string; message: string }[];
}

/** One page resource bundle asset shown in the Resource Explorer. */
export interface ResourceEntryDto {
  relativePath: RelPath;
  filePath: RelPath;
  name: string;
  kind: 'image' | 'file';
  size: number;
}

/** Resource list or mutation result including refreshed snapshot. */
export interface ResourceMutationResultDto {
  resources: ResourceEntryDto[];
  snapshot: NotebookSnapshotDto;
  rewriteErrors?: { notePath: string; message: string }[];
}

/** Resource delete result carrying persistent trash id for toast undo. */
export interface ResourceDeleteResultDto extends ResourceMutationResultDto {
  id: string;
  relativePath: RelPath;
}

/** Navigable page reference for Page Information sections. */
export interface PageLinkDto {
  basePath: RelPath;
  contentPath: RelPath;
  title: string;
}

/** Read-only Page Facts values. */
export interface PageFactsDto {
  title: string;
  path: string;
  tags: string[];
  tagsSupported: boolean;
  created: string | null;
  updated: string | null;
  headingCount: number;
  wordCount: number;
}

/** Derived Page Information sections for the Properties dialog. */
export interface PageInformationDto {
  backlinks: PageLinkDto[];
  seeAlso: PageLinkDto[];
  related: PageLinkDto[];
  facts: PageFactsDto;
}

/** Complete page properties payload for the Properties dialog. */
export interface PagePropertiesDto {
  basePath: RelPath;
  contentPath: RelPath;
  displayTitle: string;
  tags: string[];
  tagsEditable: boolean;
  created: string | null;
  updated: string | null;
  pending: boolean;
  pageInformation: PageInformationDto;
}

/** Save tags result including refreshed properties and snapshot. */
export interface SavePageTagsResultDto {
  properties: PagePropertiesDto;
  snapshot: NotebookSnapshotDto;
}

/** Pending task DTO returned by host task collection. */
export interface PendingTaskDto {
  noteRelativePath: RelPath;
  noteTitle: string;
  text: string;
  markerStart: number;
  markerEnd: number;
}

/** Aggregated pending tasks DTO. */
export interface PendingTasksDto {
  tasks: PendingTaskDto[];
  skippedNotes: string[];
}

/** Search result DTO matching the core search shape. */
export interface SearchResultDto {
  basePath: RelPath;
  contentPath: RelPath;
  relativePath: RelPath;
  title: string;
  snippet: string;
  rank: 'title-exact' | 'title-prefix' | 'title-substring' | 'body' | 'approximate';
  pending: boolean;
}

/** Incremental search batch DTO streamed to the renderer. */
export interface SearchBatchDto {
  generation: number;
  results: SearchResultDto[];
  isFinal: boolean;
}

/** Serializable page deletion snapshot for toast undo. */
export interface DeletedPageDto {
  basePath: RelPath;
  contentBytes: Uint8Array | null;
  directories: RelPath[];
  files: { relativePath: RelPath; bytes: Uint8Array }[];
}

/** Serializable trash entry metadata for Trash dialog. */
export interface TrashEntryDto {
  id: string;
  kind: 'page' | 'resource';
  notebookRoot: string;
  pageBase: string;
  resourcePath: string | null;
  label: string;
  deletedAt: string;
}

/** App preferences DTO for renderer Preferences dialog. */
export interface AppPreferencesDto {
  colorTheme: string;
  requested: Record<string, boolean>;
}

/** Recovery snapshot DTO for renderer recovery list. */
export interface RecoverySnapshotDto {
  notebookRoot: string;
  relativePath: string;
  draft: boolean;
  title: string;
  body: string;
  capturedAt: string;
}

export { pageBaseFromContent } from './paths.js';
export type { PageNode };
