import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MCP_PROMPTS,
  MCP_RESOURCES,
  MCP_TOOLS,
  buildOpenMcpDescription,
  findTool,
  serializeOpenMcpDescription,
  validateCatalog,
  validatePromptInput,
  validateToolInput,
  validateToolOutput
} from '../../src/core/mcp/index.js';

describe('MCP shared catalog', () => {
  it('defines unique valid tools, resources, and prompts with OpenMCP-compatible schemas', () => {
    expect(validateCatalog()).toEqual([]);
    expect(MCP_TOOLS.length).toBe(29);
    expect(MCP_TOOLS.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        'list_notebooks',
        'read_page',
        'update_page',
        'delete_page',
        'complete_task',
        'add_resource',
        'delete_resource',
        'empty_trash',
        'update_notebook_config'
      ])
    );
    expect(new Set(MCP_TOOLS.map((tool) => tool.name)).size).toBe(MCP_TOOLS.length);
    expect(MCP_RESOURCES.map((resource) => resource.uriTemplate)).toEqual([
      'cartapacio://{workspaceId}',
      'cartapacio://{workspaceId}/{path}'
    ]);
    expect(MCP_PROMPTS.map((prompt) => prompt.name)).toEqual([
      'review_pending_tasks',
      'summarize_page',
      'organize_notebook',
      'review_productivity'
    ]);
    expect(findTool('missing-tool')).toBeUndefined();
  });

  it('validates tool arguments and outputs against catalog schemas', () => {
    expect(validateToolInput('read_page', { workspaceId: 'w1', path: 'Welcome' })).toBeNull();
    expect(validateToolInput('read_page', { workspaceId: 'w1' })).toContain('path');
    expect(validateToolInput('read_page', { workspaceId: 3, path: 'Welcome' })).toContain('string');
    expect(
      validateToolInput('update_page', {
        workspaceId: 'w1',
        path: 'Welcome',
        expectedHash: 'abc'
      })
    ).toBeNull();
    expect(validateToolInput('update_page', { workspaceId: 'w1', path: 'Welcome' })).toContain(
      'expectedHash'
    );
    expect(
      validateToolInput('delete_trash_entry', {
        workspaceId: 'w1',
        id: 't1',
        confirm: true
      })
    ).toBeNull();
    expect(
      validateToolInput('update_notebook_config', {
        workspaceId: 'w1',
        edit: { kind: 'set-trash-retention', retention: '7d' }
      })
    ).toBeNull();
    expect(
      validateToolInput('search_pages', { workspaceId: 'w1', query: 'x', limit: 0 })
    ).not.toBeNull();
    expect(validateToolOutput('list_notebooks', { notebooks: [] })).toBeNull();
    expect(validateToolOutput('list_notebooks', {})).toContain('notebooks');
    expect(
      validatePromptInput('summarize_page', { workspaceId: 'w1', path: 'Welcome' })
    ).toBeNull();
    expect(validatePromptInput('summarize_page', { workspaceId: 'w1' })).toContain('path');
    expect(validatePromptInput('unknown', {})).toContain('Unknown prompt');
  });

  it('generates a deterministic OpenMCP description with every descriptor', () => {
    const first = buildOpenMcpDescription();
    const second = buildOpenMcpDescription();
    expect(first).toEqual(second);
    expect(first.openmcp).toBe('1.0.0');
    expect(first.info.title).toBe('Cartapacio MCP Server');
    expect(Object.keys(first.tools).sort()).toEqual(MCP_TOOLS.map((tool) => tool.name).sort());
    expect(Object.keys(first.resources).sort()).toEqual(
      MCP_RESOURCES.map((resource) => resource.name).sort()
    );
    expect(Object.keys(first.prompts).sort()).toEqual(
      MCP_PROMPTS.map((prompt) => prompt.name).sort()
    );
    expect(serializeOpenMcpDescription()).toBe(JSON.stringify(first, null, 2) + '\n');
    expect(JSON.parse(readFileSync('openmcp.json', 'utf8'))).toEqual(first);
  });
});
