/**
 * Shared MCP tool/resource/prompt catalog. This is the single source for
 * runtime validation, MCP discovery, and generated OpenMCP descriptions.
 */

import type { JsonSchema, PromptDescriptor, ResourceDescriptor, ToolDescriptor } from './types.js';

/** Documented `SchemaMap` type alias. */
type SchemaMap = Record<string, JsonSchema>;

/** Documented `text`. */
function text(description?: string): JsonSchema {
  return description ? { type: 'string', description } : { type: 'string' };
}

/** Documented `nullableText`. */
function nullableText(description?: string): JsonSchema {
  return description ? { type: ['string', 'null'], description } : { type: ['string', 'null'] };
}

/** Documented `flag`. */
function flag(description?: string): JsonSchema {
  return description ? { type: 'boolean', description } : { type: 'boolean' };
}

/** Documented `count`. */
function count(description?: string): JsonSchema {
  return {
    type: 'integer',
    ...(description ? { description } : {})
  };
}

/** Documented `listOf`. */
function listOf(items: JsonSchema, description?: string): JsonSchema {
  return description ? { type: 'array', items, description } : { type: 'array', items };
}

/** Documented `object`. */
function object(
  properties: SchemaMap,
  required: string[] = [],
  additionalProperties: boolean | JsonSchema = false
): JsonSchema {
  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties
  };
}

const workspaceId = text('Opaque authorized workspace identifier from list_notebooks.');
const pagePath = text('Notebook-relative page base path (for example Projects/Plan).');

const notebookSummary: JsonSchema = object({
  workspaceId,
  root: text('Canonical authorized notebook root path.'),
  name: text('Notebook display name.'),
  pageCount: count('Number of discovered pages.')
});

const pageSummary: JsonSchema = object({
  path: pagePath,
  title: text('Display title.'),
  pending: flag('True when the page is backed only by a directory.'),
  hasContentFile: flag('True when a marker-valid content file exists.')
});

const searchResult: JsonSchema = object({
  basePath: text(),
  contentPath: text(),
  relativePath: text(),
  title: text(),
  snippet: text(),
  rank: {
    type: 'string',
    enum: ['title-exact', 'title-prefix', 'title-substring', 'body', 'approximate']
  },
  pending: flag()
});

const pageData: JsonSchema = object({
  workspaceId,
  path: pagePath,
  title: text(),
  displayTitle: text(),
  pending: flag(),
  body: text(),
  contentHash: nullableText(
    'SHA-256 baseline hash returned by read_page; null for pending drafts.'
  ),
  created: nullableText(),
  updated: nullableText(),
  tags: listOf(text()),
  draftKind: {
    type: ['string', 'null'],
    enum: ['pending', 'missing-link', null]
  }
});

const pageMutation: JsonSchema = object({
  workspaceId,
  path: pagePath,
  contentPath: text(),
  title: text(),
  rewriteErrors: listOf(object({ notePath: text(), message: text() }, ['notePath', 'message']))
});

const resourceEntry: JsonSchema = object({
  relativePath: text(),
  filePath: text(),
  name: text(),
  kind: { type: 'string', enum: ['image', 'file'] },
  size: { type: 'number' }
});

const resourceMutation: JsonSchema = object({
  resources: listOf(resourceEntry),
  rewriteErrors: listOf(object({ notePath: text(), message: text() }, ['notePath', 'message']))
});

const taskEntry: JsonSchema = object(
  {
    noteRelativePath: text(),
    noteTitle: text(),
    text: text(),
    markerStart: count(),
    markerEnd: count()
  },
  ['noteRelativePath', 'noteTitle', 'text', 'markerStart', 'markerEnd']
);

const trashEntry: JsonSchema = object(
  {
    id: text(),
    kind: { type: 'string', enum: ['page', 'resource'] },
    notebookRoot: text(),
    pageBase: text(),
    resourcePath: nullableText(),
    label: text(),
    deletedAt: text()
  },
  ['id', 'kind', 'notebookRoot', 'pageBase', 'label', 'deletedAt']
);

const propertiesOutput: JsonSchema = object(
  {
    basePath: text(),
    contentPath: text(),
    displayTitle: text(),
    tags: listOf(text()),
    tagsEditable: flag(),
    created: nullableText(),
    updated: nullableText(),
    pending: flag(),
    pageInformation: object({}, [], true)
  },
  [
    'basePath',
    'contentPath',
    'displayTitle',
    'tags',
    'tagsEditable',
    'created',
    'updated',
    'pending',
    'pageInformation'
  ]
);

const configOutput: JsonSchema = object(
  {
    initialPage: nullableText(),
    ignoredFolders: listOf(text()),
    journalFolder: text(),
    pageTemplate: nullableText(),
    productivityLayout: object(
      {
        inbox: nullableText(),
        actions: nullableText(),
        waiting: nullableText(),
        someday: nullableText(),
        projectsFolder: nullableText()
      },
      ['inbox', 'actions', 'waiting', 'someday', 'projectsFolder']
    ),
    capabilityOverrides: object({}, [], true),
    pluginOverrides: object({}, [], true),
    diagnostics: listOf(object({}, [], true)),
    activeFeatures: listOf(text()),
    activePlugins: listOf(text()),
    capabilityOverrideIds: listOf(text()),
    pluginOverrideIds: listOf(text()),
    trashRetention: {
      type: ['string', 'null'],
      enum: ['1h', '1d', '3d', '7d', '14d', '30d', null]
    }
  },
  [
    'initialPage',
    'ignoredFolders',
    'journalFolder',
    'pageTemplate',
    'productivityLayout',
    'capabilityOverrides',
    'pluginOverrides',
    'diagnostics',
    'activeFeatures',
    'activePlugins',
    'capabilityOverrideIds',
    'pluginOverrideIds',
    'trashRetention'
  ]
);

const productivityDiagnostic: JsonSchema = object({
  code: text(),
  token: text(),
  field: text(),
  path: text(),
  lineNumber: count()
});

const productivityInboxItem: JsonSchema = object(
  {
    notePath: text(),
    text: text(),
    lineNumber: count(),
    blockStart: count(),
    blockEnd: count(),
    blockText: text()
  },
  ['notePath', 'text', 'lineNumber', 'blockStart', 'blockEnd', 'blockText']
);

const productivityAction: JsonSchema = object(
  {
    notePath: text(),
    noteTitle: text(),
    sourceKind: { type: 'string', enum: ['project', 'actions', 'waiting'] },
    kind: { type: 'string', enum: ['next', 'waiting', 'scheduled'] },
    text: text(),
    lineNumber: count(),
    blockStart: count(),
    blockEnd: count(),
    blockText: text(),
    markerStart: count(),
    markerEnd: count(),
    contexts: listOf(text()),
    minutes: { type: ['integer', 'null'] },
    energy: { type: ['string', 'null'], enum: ['low', 'medium', 'high', null] },
    waiting: flag(),
    followUp: nullableText(),
    scheduled: nullableText(),
    diagnostics: listOf(productivityDiagnostic)
  },
  [
    'notePath',
    'noteTitle',
    'sourceKind',
    'kind',
    'text',
    'lineNumber',
    'blockStart',
    'blockEnd',
    'blockText',
    'markerStart',
    'markerEnd',
    'contexts',
    'minutes',
    'energy',
    'waiting',
    'followUp',
    'scheduled',
    'diagnostics'
  ]
);

const productivityProject: JsonSchema = object(
  {
    path: text(),
    title: text(),
    outcome: text(),
    status: { type: 'string', enum: ['active', 'someday', 'done'] },
    openTaskCount: count(),
    nextActionCount: count(),
    waitingCount: count(),
    scheduledCount: count(),
    stalled: flag()
  },
  [
    'path',
    'title',
    'outcome',
    'status',
    'openTaskCount',
    'nextActionCount',
    'waitingCount',
    'scheduledCount',
    'stalled'
  ]
);

const productivitySomedayItem: JsonSchema = object(
  {
    notePath: text(),
    text: text(),
    lineNumber: count(),
    blockStart: count(),
    blockEnd: count(),
    blockText: text()
  },
  ['notePath', 'text', 'lineNumber', 'blockStart', 'blockEnd', 'blockText']
);

const productivityOverviewOutput: JsonSchema = object(
  {
    workspaceId,
    inbox: listOf(productivityInboxItem),
    nextActions: listOf(productivityAction),
    projects: listOf(productivityProject),
    waiting: listOf(productivityAction),
    scheduled: listOf(productivityAction),
    someday: listOf(productivitySomedayItem),
    diagnostics: listOf(productivityDiagnostic)
  },
  [
    'workspaceId',
    'inbox',
    'nextActions',
    'projects',
    'waiting',
    'scheduled',
    'someday',
    'diagnostics'
  ]
);

const productivityCaptureOutput: JsonSchema = object(
  {
    captured: flag(),
    path: text(),
    blockText: text()
  },
  ['captured', 'path', 'blockText']
);

const pageScope = object({ workspaceId, path: pagePath }, ['workspaceId', 'path']);

const toolList: ToolDescriptor[] = [
  {
    name: 'list_notebooks',
    description:
      'List the explicitly authorized Cartapacio notebooks and their opaque workspace IDs.',
    input: object({}),
    output: object({ notebooks: listOf(notebookSummary) }, ['notebooks']),
    readOnly: true,
    idempotent: true
  },
  {
    name: 'refresh_notebook',
    description:
      'Rescan one authorized notebook from disk and return its summary and current pages.',
    input: object({ workspaceId }, ['workspaceId']),
    output: object({ notebook: notebookSummary, pages: listOf(pageSummary) }, [
      'notebook',
      'pages'
    ]),
    readOnly: true,
    idempotent: true
  },
  {
    name: 'list_pages',
    description: 'List marker-valid and pending pages in one authorized notebook.',
    input: object({ workspaceId }, ['workspaceId']),
    output: object({ pages: listOf(pageSummary) }, ['pages']),
    readOnly: true,
    idempotent: true
  },
  {
    name: 'read_page',
    description:
      'Read a page body, metadata, tags, and content hash; pending pages open as empty drafts.',
    input: pageScope,
    output: pageData,
    readOnly: true,
    idempotent: true
  },
  {
    name: 'search_pages',
    description:
      'Search titles and bodies with desktop-equivalent tolerance, ranking, snippets, and exclusions.',
    input: object(
      {
        workspaceId,
        query: text('Search query.'),
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Maximum results.' }
      },
      ['workspaceId', 'query']
    ),
    output: object({ results: listOf(searchResult) }, ['results']),
    readOnly: true,
    idempotent: true
  },
  {
    name: 'classify_link',
    description: 'Classify Markdown link destinations relative to a page using notebook rules.',
    input: object({ workspaceId, path: pagePath, destinations: listOf(text()) }, [
      'workspaceId',
      'path',
      'destinations'
    ]),
    output: object({ results: object({}, [], true) }, ['results']),
    readOnly: true,
    idempotent: true
  },
  {
    name: 'create_page',
    description:
      'Create a titled page or subpage with managed front matter, automatic heading/template rules, and optional appended body.',
    input: object(
      {
        workspaceId,
        title: text('Page title.'),
        parentPath: nullableText('Optional existing parent page base path.'),
        body: text('Optional Markdown body appended after the automatic heading/template.')
      },
      ['workspaceId', 'title']
    ),
    output: pageData,
    idempotent: false
  },
  {
    name: 'update_page',
    description:
      'Update page title/body using the expected content hash; rejects stale concurrent edits.',
    input: object(
      {
        workspaceId,
        path: pagePath,
        expectedHash: text('Content hash returned by read_page or a previous update.'),
        title: text('Replacement title (optional).'),
        body: text('Replacement body (optional).')
      },
      ['workspaceId', 'path', 'expectedHash']
    ),
    output: pageData,
    idempotent: false
  },
  {
    name: 'rename_page',
    description:
      'Rename a page, update its metadata, and rewrite relative links across the notebook.',
    input: object({ workspaceId, path: pagePath, newTitle: text() }, [
      'workspaceId',
      'path',
      'newTitle'
    ]),
    output: pageMutation,
    idempotent: false
  },
  {
    name: 'move_page',
    description: 'Move a page and its bundle under another page or the notebook root.',
    input: object(
      {
        workspaceId,
        path: pagePath,
        newParentPath: nullableText('Target parent page path or null.')
      },
      ['workspaceId', 'path']
    ),
    output: pageMutation,
    idempotent: false
  },
  {
    name: 'delete_page',
    description:
      'Delete a page subtree, persisting an exact restorable Trash entry when the notebook trash plugin is active.',
    input: pageScope,
    output: object({ workspaceId, path: pagePath, trashId: text() }, [
      'workspaceId',
      'path',
      'trashId'
    ]),
    destructive: true,
    idempotent: false
  },
  {
    name: 'get_page_properties',
    description: 'Read page tags, timestamps, and capability-derived Page Information sections.',
    input: pageScope,
    output: propertiesOutput,
    readOnly: true,
    idempotent: true
  },
  {
    name: 'set_page_tags',
    description:
      'Replace editable string tags on a page while preserving body and unknown metadata.',
    input: object({ workspaceId, path: pagePath, tags: listOf(text()) }, [
      'workspaceId',
      'path',
      'tags'
    ]),
    output: object({ properties: propertiesOutput }, ['properties']),
    idempotent: false
  },
  {
    name: 'list_pending_tasks',
    description: 'Collect pending Markdown tasks across a notebook, excluding ignored folders.',
    input: object({ workspaceId }, ['workspaceId']),
    output: object({ tasks: listOf(taskEntry), skippedNotes: listOf(text()) }, [
      'tasks',
      'skippedNotes'
    ]),
    readOnly: true,
    idempotent: true
  },
  {
    name: 'complete_task',
    description: 'Mark one pending task complete using its exact marker offsets.',
    input: object(
      {
        workspaceId,
        notePath: text('Notebook-relative Markdown path containing the task.'),
        markerStart: count(),
        markerEnd: count()
      },
      ['workspaceId', 'notePath', 'markerStart', 'markerEnd']
    ),
    output: object({ ok: flag() }, ['ok']),
    idempotent: false
  },
  {
    name: 'open_journal',
    description: 'Open or create a canonical journal entry for a date.',
    input: object({ workspaceId, year: count(), month: count(), day: count() }, [
      'workspaceId',
      'year',
      'month',
      'day'
    ]),
    output: object({ path: text(), created: flag() }, ['path', 'created']),
    idempotent: false
  },
  {
    name: 'journal_calendar',
    description: 'List canonical journal entry dates present in a month.',
    input: object({ workspaceId, year: count(), month: count() }, ['workspaceId', 'year', 'month']),
    output: object({ days: listOf(text()) }, ['days']),
    readOnly: true,
    idempotent: true
  },
  {
    name: 'get_productivity_overview',
    description:
      'Read the current productivity overview for an active, configured notebook: inbox, next actions, projects, waiting, scheduled, someday, and diagnostics.',
    input: object({ workspaceId }, ['workspaceId']),
    output: productivityOverviewOutput,
    readOnly: true,
    idempotent: true
  },
  {
    name: 'capture_productivity_item',
    description:
      'Append a raw inbox bullet to the configured productivity inbox without classifying it.',
    input: object(
      {
        workspaceId,
        text: text('Unclassified item text to append as one inbox bullet.')
      },
      ['workspaceId', 'text']
    ),
    output: productivityCaptureOutput,
    idempotent: false
  },
  {
    name: 'list_resources',
    description: 'List assets owned by a page bundle.',
    input: pageScope,
    output: object({ resources: listOf(resourceEntry) }, ['resources']),
    readOnly: true,
    idempotent: true
  },
  {
    name: 'add_resource',
    description:
      'Add an inline text or base64 resource to a page bundle with collision-safe naming; host paths are not accepted.',
    input: object(
      {
        workspaceId,
        path: pagePath,
        name: text('Resource file name inside the bundle.'),
        title: text('Optional title when materializing a pending page.'),
        text: text('Inline UTF-8 text data (mutually exclusive with base64).'),
        base64: text('Inline base64 bytes (mutually exclusive with text).')
      },
      ['workspaceId', 'path', 'name']
    ),
    output: resourceMutation,
    idempotent: false
  },
  {
    name: 'rename_resource',
    description: 'Rename a resource within its page bundle and rewrite referencing links.',
    input: object(
      {
        workspaceId,
        path: pagePath,
        relativePath: text('Bundle-relative resource path.'),
        newName: text('New file name.')
      },
      ['workspaceId', 'path', 'relativePath', 'newName']
    ),
    output: resourceMutation,
    idempotent: false
  },
  {
    name: 'delete_resource',
    description:
      'Delete a resource, persisting an exact restorable Trash entry when the notebook trash plugin is active.',
    input: object(
      {
        workspaceId,
        path: pagePath,
        relativePath: text('Bundle-relative resource path.')
      },
      ['workspaceId', 'path', 'relativePath']
    ),
    output: object(
      {
        id: text(),
        relativePath: text(),
        resources: listOf(resourceEntry),
        rewriteErrors: listOf(
          object({ notePath: text(), message: text() }, ['notePath', 'message'])
        )
      },
      ['id', 'relativePath', 'resources']
    ),
    destructive: true,
    idempotent: false
  },
  {
    name: 'list_trash',
    description:
      'List one authorized notebook’s retained deleted pages and resources newest first; requires its trash plugin to be active.',
    input: object({ workspaceId }, ['workspaceId']),
    output: object({ entries: listOf(trashEntry) }, ['entries']),
    readOnly: true,
    idempotent: true
  },
  {
    name: 'restore_trash_entry',
    description:
      'Restore one Trash entry of an authorized notebook without overwriting; requires its trash plugin to be active.',
    input: object({ workspaceId, id: text('Trash entry id.') }, ['workspaceId', 'id']),
    output: object({ workspaceId, restored: flag() }, ['workspaceId', 'restored']),
    idempotent: false
  },
  {
    name: 'delete_trash_entry',
    description:
      'Permanently delete one Trash entry from its authorized notebook; requires explicit confirm: true and an active trash plugin.',
    input: object({ workspaceId, id: text('Trash entry id.'), confirm: flag('Must be true.') }, [
      'workspaceId',
      'id',
      'confirm'
    ]),
    output: object({ ok: flag() }, ['ok']),
    destructive: true,
    idempotent: false
  },
  {
    name: 'empty_trash',
    description:
      'Permanently delete all Trash entries of one authorized notebook; requires explicit confirm: true and an active trash plugin.',
    input: object({ workspaceId, confirm: flag('Must be true.') }, ['workspaceId', 'confirm']),
    output: object({ ok: flag() }, ['ok']),
    destructive: true,
    idempotent: false
  },
  {
    name: 'get_notebook_config',
    description: 'Read effective notebook configuration and diagnostics in structured form.',
    input: object({ workspaceId }, ['workspaceId']),
    output: object({ config: configOutput }, ['config']),
    readOnly: true,
    idempotent: true
  },
  {
    name: 'update_notebook_config',
    description:
      'Apply one format-preserving notebook configuration edit, preserving comments and unknown keys.',
    input: object(
      {
        workspaceId,
        edit: object(
          {
            kind: {
              type: 'string',
              enum: [
                'set-initial-page',
                'add-ignored-folder',
                'remove-ignored-folder',
                'set-journal-folder',
                'set-page-template',
                'set-capability-override',
                'remove-capability-override',
                'set-plugin-override',
                'remove-plugin-override',
                'set-trash-retention'
              ]
            },
            path: nullableText(),
            id: text(),
            enabled: flag(),
            retention: {
              type: ['string', 'null'],
              enum: ['1h', '1d', '3d', '7d', '14d', '30d', null]
            }
          },
          ['kind']
        )
      },
      ['workspaceId', 'edit']
    ),
    output: object({ config: configOutput, changed: flag() }, ['config', 'changed']),
    idempotent: false
  }
];

/** All MCP tools exposed by Cartapacio. */
export const MCP_TOOLS: readonly ToolDescriptor[] = toolList;

const promptResult: JsonSchema = object(
  {
    description: text(),
    messages: listOf(
      object(
        {
          role: { type: 'string', enum: ['user', 'assistant'] },
          content: object({ type: { type: 'string', enum: ['text'] }, text: text() }, [
            'type',
            'text'
          ])
        },
        ['role', 'content']
      )
    )
  },
  ['messages']
);

const language = text('Optional language name or locale; prompt text respects the user language.');

/** All MCP resources and URI templates exposed by Cartapacio. */
export const MCP_RESOURCES: readonly ResourceDescriptor[] = [
  {
    name: 'notebook',
    uriTemplate: 'cartapacio://{workspaceId}',
    description: 'Summary and metadata of one authorized Cartapacio notebook.',
    output: notebookSummary
  },
  {
    name: 'page',
    uriTemplate: 'cartapacio://{workspaceId}/{path}',
    description: 'Read-only Markdown source and metadata for a marker-valid Cartapacio page.',
    output: pageData
  }
];

/** All MCP prompts exposed by Cartapacio. */
export const MCP_PROMPTS: readonly PromptDescriptor[] = [
  {
    name: 'review_pending_tasks',
    description:
      'Review pending tasks in a notebook and suggest a prioritized next-step plan using the task tools.',
    input: object({ workspaceId, language }, ['workspaceId']),
    output: promptResult
  },
  {
    name: 'summarize_page',
    description:
      'Summarize a Cartapacio page from its Markdown source, highlighting structure, links, and follow-ups.',
    input: object({ workspaceId, path: pagePath, language }, ['workspaceId', 'path']),
    output: promptResult
  },
  {
    name: 'organize_notebook',
    description:
      'Review notebook pages, tags, and links and propose an organization plan without deleting content.',
    input: object({ workspaceId, language }, ['workspaceId']),
    output: promptResult
  },
  {
    name: 'review_productivity',
    description:
      'Review the productivity overview and propose inbox clarifications, next actions, and project follow-ups without silently changing notes.',
    input: object({ workspaceId, language }, ['workspaceId']),
    output: promptResult
  }
];

/** Look up one MCP tool descriptor by name. */
export function findTool(name: string): ToolDescriptor | undefined {
  return MCP_TOOLS.find((tool) => tool.name === name);
}

/** Look up one MCP prompt descriptor by name. */
export function findPrompt(name: string): PromptDescriptor | undefined {
  return MCP_PROMPTS.find((prompt) => prompt.name === name);
}
