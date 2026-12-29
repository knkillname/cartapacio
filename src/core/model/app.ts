/** Shared serializable DTOs exchanged between host service, IPC, and Vue UI. */

import type { FileBaseline, WorkspaceId, PageNode } from './types.js';
import type { RelPath } from './paths.js';
import type { ProductivityLayoutConfig } from '../productivity/layout.js';

/** UI page tree node with resolved display title. */
export interface PageDto {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentPath` property value. */
  contentPath: RelPath;
  /** Documented `name` property value. */
  name: string;
  /** Documented `title` property value. */
  title: string;
  /** Documented `pending` property value. */
  pending: boolean;
  /** Documented `hasContentFile` property value. */
  hasContentFile: boolean;
  /** Documented `subpages` property value. */
  subpages: PageDto[];
}

/** Effective notebook config/settings summary for the renderer. */
export interface NotebookConfigDto {
  /** Documented `initialPage` property value. */
  initialPage: string | null;
  /** Documented `ignoredFolders` property value. */
  ignoredFolders: string[];
  /** Documented `journalFolder` property value. */
  journalFolder: string;
  /** Documented `pageTemplate` property value. */
  pageTemplate: string | null;
  /** Documented `productivityLayout` property value. */
  productivityLayout: ProductivityLayoutConfig;
  /** Documented `capabilityOverrides` property value. */
  capabilityOverrides: Record<string, boolean>;
  /** Documented `pluginOverrides` property value. */
  pluginOverrides: Record<string, boolean>;
  /** Documented `diagnostics` property value. */
  diagnostics: {
    /** Documented `key` property value. */
    key: string;
    /** Documented `kind` property value. */
    kind: string;
  }[];
  /** Documented `activeFeatures` property value. */
  activeFeatures: string[];
  /** Documented `activePlugins` property value. */
  activePlugins: string[];
  /** Documented `capabilityOverrideIds` property value. */
  capabilityOverrideIds: string[];
  /** Documented `pluginOverrideIds` property value. */
  pluginOverrideIds: string[];
  /** Optional discrete automatic Trash retention token, or null when disabled. */
  trashRetention?: string | null;
}

/** Snapshot of the active notebook delivered to the renderer. */
export interface NotebookSnapshotDto {
  /** Documented `workspaceId` property value. */
  workspaceId: WorkspaceId;
  /** Documented `rootDisplayPath` property value. */
  rootDisplayPath: string;
  /** Documented `rootName` property value. */
  rootName: string;
  /** Documented `pages` property value. */
  pages: PageDto[];
  /** Documented `config` property value. */
  config: NotebookConfigDto;
  /** Documented `generation` property value. */
  generation: number;
  /** Documented `pageCount` property value. */
  pageCount: number;
}

/** Initial/last page target opened after notebook activation. */
export interface OpenPageTarget {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentPath` property value. */
  contentPath: RelPath;
  /** Documented `draft` property value. */
  draft: boolean;
}

/** Result of opening or restoring a notebook. */
export interface NotebookOpenResult {
  /** Documented `snapshot` property value. */
  snapshot: NotebookSnapshotDto;
  /** Documented `opened` property value. */
  opened: OpenPageTarget | null;
  /** Documented `notices` property value. */
  notices: string[];
}

/** Startup response when no notebook snapshot exists but notices must be shown. */
export interface NotebookStartupNoticeResult {
  /** No notebook is open on startup. */
  snapshot: null;
  /** No page was opened on startup. */
  opened: null;
  /** Structured notice codes for the renderer to present. */
  notices: string[];
}

/** Page content read result (existing note or in-memory draft). */
export type PageReadResult =
  | {
      /** Documented `kind` property value. */
      kind: 'content';
      /** Documented `contentPath` property value. */
      contentPath: RelPath;
      /** Documented `basePath` property value. */
      basePath: RelPath;
      /** Documented `title` property value. */
      title: string;
      /** Documented `displayTitle` property value. */
      displayTitle: string;
      /** Documented `body` property value. */
      body: string;
      /** Documented `created` property value. */
      created: string;
      /** Documented `updated` property value. */
      updated: string;
      /** Documented `baseline` property value. */
      baseline: FileBaseline;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'draft';
      /** Documented `contentPath` property value. */
      contentPath: RelPath;
      /** Documented `basePath` property value. */
      basePath: RelPath;
      /** Documented `title` property value. */
      title: string;
      /** Documented `displayTitle` property value. */
      displayTitle: string;
      /** Documented `body` property value. */
      body: string;
      /** Documented `pending` property value. */
      pending: boolean;
      /** Documented `draftKind` property value. */
      draftKind: 'pending' | 'missing-link';
      /** Documented `baseline` property value. */
      baseline: null;
    };

/** Save request body from renderer. */
export interface SavePageRequest {
  /** Documented `contentPath` property value. */
  contentPath: string;
  /** Documented `title` property value. */
  title: string;
  /** Documented `body` property value. */
  body: string;
  /** Documented `baseline` property value. */
  baseline: FileBaseline | null;
  /** Documented `force` property value. */
  force?: boolean;
}

/** Save result including conflict classification for UI dialogs. */
export type SavePageResult =
  | {
      /** Documented `status` property value. */
      status: 'saved';
      /** Documented `contentPath` property value. */
      contentPath: RelPath;
      /** Documented `basePath` property value. */
      basePath: RelPath;
      /** Documented `title` property value. */
      title: string;
      /** Documented `displayTitle` property value. */
      displayTitle: string;
      /** Documented `body` property value. */
      body: string;
      /** Documented `baseline` property value. */
      baseline: FileBaseline;
      /** Documented `created` property value. */
      created: boolean;
      /** Documented `createdTimestamp` property value. */
      createdTimestamp: string;
      /** Documented `updatedTimestamp` property value. */
      updatedTimestamp: string;
    }
  | {
      /** Documented `status` property value. */
      status: 'conflict';
      /** Documented `conflict` property value. */
      conflict: 'modified-note' | 'missing' | 'non-note';
    };

/** Result of a page mutation that refreshes the notebook snapshot. */
export interface PageMutationResult {
  /** Documented `snapshot` property value. */
  snapshot: NotebookSnapshotDto;
  /** Documented `change` property value. */
  change?: {
    /** Documented `oldBase` property value. */
    oldBase: RelPath;
    /** Documented `newBase` property value. */
    newBase: RelPath;
  };
  /** Documented `rewriteErrors` property value. */
  rewriteErrors?: {
    /** Documented `notePath` property value. */
    notePath: string;
    /** Documented `message` property value. */
    message: string;
  }[];
}

/** One page resource bundle asset shown in the Resource Explorer. */
export interface ResourceEntryDto {
  /** Documented `relativePath` property value. */
  relativePath: RelPath;
  /** Documented `filePath` property value. */
  filePath: RelPath;
  /** Documented `name` property value. */
  name: string;
  /** Documented `kind` property value. */
  kind: 'image' | 'file';
  /** Documented `size` property value. */
  size: number;
}

/** Resource list or mutation result including refreshed snapshot. */
export interface ResourceMutationResultDto {
  /** Documented `resources` property value. */
  resources: ResourceEntryDto[];
  /** Documented `snapshot` property value. */
  snapshot: NotebookSnapshotDto;
  /** Documented `rewriteErrors` property value. */
  rewriteErrors?: {
    /** Documented `notePath` property value. */
    notePath: string;
    /** Documented `message` property value. */
    message: string;
  }[];
}

/** Resource delete result carrying persistent trash id or memory-only undo snapshot. */
export interface ResourceDeleteResultDto extends ResourceMutationResultDto {
  /** Persistent Trash entry id when the Trash plugin is active; null for memory-only Undo. */
  id: string | null;
  /** Documented `relativePath` property value. */
  relativePath: RelPath;
  /** Exact removed bytes and full notebook path for memory-only Undo. */
  deleted: {
    /** Full notebook-relative resource path. */
    path: RelPath;
    /** Exact removed bytes. */
    bytes: Uint8Array;
  };
}

/** Navigable page reference for Page Information sections. */
export interface PageLinkDto {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentPath` property value. */
  contentPath: RelPath;
  /** Documented `title` property value. */
  title: string;
}

/** Read-only Page Facts values. */
export interface PageFactsDto {
  /** Documented `title` property value. */
  title: string;
  /** Documented `path` property value. */
  path: string;
  /** Documented `tags` property value. */
  tags: string[];
  /** Documented `tagsSupported` property value. */
  tagsSupported: boolean;
  /** Documented `created` property value. */
  created: string | null;
  /** Documented `updated` property value. */
  updated: string | null;
  /** Documented `headingCount` property value. */
  headingCount: number;
  /** Documented `wordCount` property value. */
  wordCount: number;
}

/** Derived Page Information sections for the Properties dialog. */
export interface PageInformationDto {
  /** Documented `backlinks` property value. */
  backlinks: PageLinkDto[];
  /** Documented `seeAlso` property value. */
  seeAlso: PageLinkDto[];
  /** Documented `related` property value. */
  related: PageLinkDto[];
  /** Documented `facts` property value. */
  facts: PageFactsDto;
}

/** Complete page properties payload for the Properties dialog. */
export interface PagePropertiesDto {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentPath` property value. */
  contentPath: RelPath;
  /** Documented `displayTitle` property value. */
  displayTitle: string;
  /** Documented `tags` property value. */
  tags: string[];
  /** Documented `tagsEditable` property value. */
  tagsEditable: boolean;
  /** Documented `created` property value. */
  created: string | null;
  /** Documented `updated` property value. */
  updated: string | null;
  /** Documented `pending` property value. */
  pending: boolean;
  /** Documented `pageInformation` property value. */
  pageInformation: PageInformationDto;
}

/** Save tags result including refreshed properties and snapshot. */
export interface SavePageTagsResultDto {
  /** Documented `properties` property value. */
  properties: PagePropertiesDto;
  /** Documented `snapshot` property value. */
  snapshot: NotebookSnapshotDto;
}

/** Pending task DTO returned by host task collection. */
export interface PendingTaskDto {
  /** Documented `noteRelativePath` property value. */
  noteRelativePath: RelPath;
  /** Documented `noteTitle` property value. */
  noteTitle: string;
  /** Documented `text` property value. */
  text: string;
  /** Documented `markerStart` property value. */
  markerStart: number;
  /** Documented `markerEnd` property value. */
  markerEnd: number;
}

/** Aggregated pending tasks DTO. */
export interface PendingTasksDto {
  /** Documented `tasks` property value. */
  tasks: PendingTaskDto[];
  /** Documented `skippedNotes` property value. */
  skippedNotes: string[];
}

/** Search result DTO matching the core search shape. */
export interface SearchResultDto {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentPath` property value. */
  contentPath: RelPath;
  /** Documented `relativePath` property value. */
  relativePath: RelPath;
  /** Documented `title` property value. */
  title: string;
  /** Documented `snippet` property value. */
  snippet: string;
  /** Documented `rank` property value. */
  rank: 'title-exact' | 'title-prefix' | 'title-substring' | 'body' | 'approximate';
  /** Documented `pending` property value. */
  pending: boolean;
}

/** Incremental search batch DTO streamed to the renderer. */
export interface SearchBatchDto {
  /** Documented `generation` property value. */
  generation: number;
  /** Documented `results` property value. */
  results: SearchResultDto[];
  /** Documented `isFinal` property value. */
  isFinal: boolean;
}

/** Serializable page deletion snapshot for toast undo. */
export interface DeletedPageDto {
  /** Documented `basePath` property value. */
  basePath: RelPath;
  /** Documented `contentBytes` property value. */
  contentBytes: Uint8Array | null;
  /** Documented `directories` property value. */
  directories: RelPath[];
  /** Documented `files` property value. */
  files: {
    /** Documented `relativePath` property value. */
    relativePath: RelPath;
    /** Documented `bytes` property value. */
    bytes: Uint8Array;
  }[];
}

/** Serializable trash entry metadata for Trash dialog. */
export interface TrashEntryDto {
  /** Documented `id` property value. */
  id: string;
  /** Documented `kind` property value. */
  kind: 'page' | 'resource';
  /** Documented `notebookRoot` property value. */
  notebookRoot: string;
  /** Documented `pageBase` property value. */
  pageBase: string;
  /** Documented `resourcePath` property value. */
  resourcePath: string | null;
  /** Documented `label` property value. */
  label: string;
  /** Documented `deletedAt` property value. */
  deletedAt: string;
}

/** App preferences DTO for renderer Preferences dialog. */
export interface AppPreferencesDto {
  /** Documented `colorTheme` property value. */
  colorTheme: string;
  /** Documented `requested` property value. */
  requested: Record<string, boolean>;
}

/** Recovery snapshot DTO for renderer recovery list. */
export interface RecoverySnapshotDto {
  /** Documented `notebookRoot` property value. */
  notebookRoot: string;
  /** Documented `relativePath` property value. */
  relativePath: string;
  /** Documented `draft` property value. */
  draft: boolean;
  /** Documented `title` property value. */
  title: string;
  /** Documented `body` property value. */
  body: string;
  /** Documented `capturedAt` property value. */
  capturedAt: string;
}

export { pageBaseFromContent } from './paths.js';
export type { PageNode };
