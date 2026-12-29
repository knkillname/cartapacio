/** MCP stdio server wiring the shared catalog to the headless Cartapacio runtime. */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema
} from '@modelcontextprotocol/sdk/types.js';
import {
  MCP_RESOURCES,
  MCP_TOOLS,
  OPENMCP_SERVER_VERSION,
  findTool,
  validateToolInput,
  validateToolOutput
} from '../core/mcp/index.js';
import { McpError } from './errors.js';
import { getPromptResult, listPromptEntries } from './prompts.js';
import type { McpRuntime } from './runtime.js';

function errorMessage(error: unknown): string {
  if (error instanceof McpError) return `${error.code}: ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}

function optionalText(value: unknown): { title?: string } {
  return typeof value === 'string' ? { title: value } : {};
}

async function dispatchTool(runtime: McpRuntime, name: string, rawArgs: unknown): Promise<unknown> {
  const args = (rawArgs ?? {}) as Record<string, unknown>;
  switch (name) {
    case 'list_notebooks':
      return runtime.listNotebooks();
    case 'refresh_notebook':
      return runtime.refreshNotebook(String(args.workspaceId));
    case 'list_pages':
      return runtime.listPages(String(args.workspaceId));
    case 'read_page':
      return runtime.readPage(String(args.workspaceId), String(args.path));
    case 'search_pages':
      return runtime.searchPages(
        String(args.workspaceId),
        String(args.query),
        typeof args.limit === 'number' ? args.limit : 50
      );
    case 'classify_link':
      return runtime.classifyLink(
        String(args.workspaceId),
        String(args.path),
        Array.isArray(args.destinations) ? args.destinations.map(String) : []
      );
    case 'create_page':
      return runtime.createPage(String(args.workspaceId), {
        title: String(args.title),
        ...(typeof args.parentPath === 'string' || args.parentPath === null
          ? { parentPath: args.parentPath as string | null }
          : {}),
        ...(typeof args.body === 'string' ? { body: args.body } : {})
      });
    case 'update_page':
      return runtime.updatePage(String(args.workspaceId), {
        path: String(args.path),
        expectedHash: String(args.expectedHash),
        ...(typeof args.title === 'string' ? { title: args.title } : {}),
        ...(typeof args.body === 'string' ? { body: args.body } : {})
      });
    case 'rename_page':
      return runtime.renamePage(String(args.workspaceId), String(args.path), String(args.newTitle));
    case 'move_page':
      return runtime.movePage(
        String(args.workspaceId),
        String(args.path),
        typeof args.newParentPath === 'string' ? args.newParentPath : null
      );
    case 'delete_page':
      return runtime.deletePage(String(args.workspaceId), String(args.path));
    case 'get_page_properties':
      return runtime.getPageProperties(String(args.workspaceId), String(args.path));
    case 'set_page_tags':
      return runtime.setPageTags(
        String(args.workspaceId),
        String(args.path),
        Array.isArray(args.tags) ? args.tags.map(String) : []
      );
    case 'list_pending_tasks':
      return runtime.listPendingTasks(String(args.workspaceId));
    case 'complete_task':
      return runtime.completeTask(
        String(args.workspaceId),
        String(args.notePath),
        Number(args.markerStart),
        Number(args.markerEnd)
      );
    case 'open_journal':
      return runtime.openJournal(
        String(args.workspaceId),
        Number(args.year),
        Number(args.month),
        Number(args.day)
      );
    case 'journal_calendar':
      return runtime.journalCalendar(
        String(args.workspaceId),
        Number(args.year),
        Number(args.month)
      );
    case 'get_productivity_overview':
      return runtime.getProductivityOverview(String(args.workspaceId));
    case 'capture_productivity_item':
      return runtime.captureProductivityItem(String(args.workspaceId), String(args.text));
    case 'list_resources':
      return runtime.listResources(String(args.workspaceId), String(args.path));
    case 'add_resource':
      return runtime.addResource(String(args.workspaceId), {
        path: String(args.path),
        name: String(args.name),
        ...optionalText(args.title),
        ...(typeof args.text === 'string' ? { text: args.text } : {}),
        ...(typeof args.base64 === 'string' ? { base64: args.base64 } : {})
      });
    case 'rename_resource':
      return runtime.renameResource(
        String(args.workspaceId),
        String(args.path),
        String(args.relativePath),
        String(args.newName)
      );
    case 'delete_resource':
      return runtime.deleteResource(
        String(args.workspaceId),
        String(args.path),
        String(args.relativePath)
      );
    case 'list_trash':
      return runtime.listTrash(String(args.workspaceId));
    case 'restore_trash_entry':
      return runtime.restoreTrashEntry(String(args.workspaceId), String(args.id));
    case 'delete_trash_entry':
      return runtime.deleteTrashEntry(
        String(args.workspaceId),
        String(args.id),
        args.confirm === true
      );
    case 'empty_trash':
      return runtime.emptyTrash(String(args.workspaceId), args.confirm === true);
    case 'get_notebook_config':
      return runtime.getNotebookConfig(String(args.workspaceId));
    case 'update_notebook_config':
      return runtime.updateNotebookConfig(String(args.workspaceId), args.edit);
    default:
      throw new McpError('unknown-tool', `Unknown tool: ${name}`);
  }
}

/** Create the protocol server bound to the given runtime; transport is connected by the CLI. */
export function createMcpServer(runtime: McpRuntime): Server {
  const server = new Server(
    { name: 'cartapacio-mcp', version: OPENMCP_SERVER_VERSION },
    {
      capabilities: { tools: {}, resources: {}, prompts: {} },
      instructions:
        'Use the authorized Cartapacio notebook tools/resources. Destructive Trash operations require confirm: true; page updates require the content hash returned by read_page.'
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: MCP_TOOLS.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.input as { type: 'object'; [key: string]: unknown },
      ...(tool.output
        ? { outputSchema: tool.output as { type: 'object'; [key: string]: unknown } }
        : {}),
      annotations: {
        ...(tool.readOnly !== undefined ? { readOnlyHint: tool.readOnly } : {}),
        ...(tool.destructive !== undefined ? { destructiveHint: tool.destructive } : {}),
        ...(tool.idempotent !== undefined ? { idempotentHint: tool.idempotent } : {})
      }
    }))
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const name = request.params.name;
    const args = request.params.arguments ?? {};
    try {
      if (!findTool(name)) throw new McpError('unknown-tool', `Unknown tool: ${name}`);
      const issue = validateToolInput(name, args);
      if (issue) throw new McpError('invalid-arguments', issue);
      const result = await dispatchTool(runtime, name, args);
      const outputIssue = validateToolOutput(name, result);
      if (outputIssue) throw new McpError('internal-error', `Invalid tool output: ${outputIssue}`);
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result) }],
        structuredContent: result as Record<string, unknown>
      };
    } catch (error) {
      return {
        isError: true,
        content: [{ type: 'text' as const, text: JSON.stringify({ error: errorMessage(error) }) }]
      };
    }
  });

  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: await runtime.listResourceEntries()
  }));

  server.setRequestHandler(ListResourceTemplatesRequestSchema, async () => ({
    resourceTemplates: MCP_RESOURCES.map((resource) => ({
      uriTemplate: resource.uriTemplate,
      name: resource.name,
      description: resource.description,
      mimeType: 'application/json'
    }))
  }));

  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    try {
      const content = await runtime.readResourceUri(request.params.uri);
      return { contents: [content] };
    } catch (error) {
      throw new Error(errorMessage(error), { cause: error });
    }
  });

  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: listPromptEntries()
  }));

  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    try {
      const args = request.params.arguments ?? {};
      if (
        request.params.name === 'review_productivity' &&
        typeof args.workspaceId === 'string' &&
        args.workspaceId.trim() !== '' &&
        !runtime
          .listNotebooks()
          .notebooks.some((notebook) => notebook.workspaceId === args.workspaceId)
      ) {
        throw new McpError('unauthorized-workspace', 'Workspace is not authorized or not open');
      }
      return getPromptResult(request.params.name, args);
    } catch (error) {
      throw new Error(errorMessage(error), { cause: error });
    }
  });

  return server;
}
