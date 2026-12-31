import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MCP_PROMPTS, MCP_RESOURCES, MCP_TOOLS } from '../src/core/mcp/index.js';

const ROOT = process.cwd();
const HANDBOOK = readFileSync(join(ROOT, 'docs', 'user-guide', 'mcp.md'), 'utf8');
const OPENMCP = JSON.parse(readFileSync(join(ROOT, 'openmcp.json'), 'utf8')) as {
  tools: Record<string, unknown>;
  resources: Record<string, unknown>;
  prompts: Record<string, unknown>;
};

describe('MCP handbook and DeepSeek Harness onboarding documentation', () => {
  it('documents the one-command setup and copy-paste DeepSeek Harness prompt', () => {
    expect(HANDBOOK).toContain('cartapacio-mcp --init dsh --notebook /path/to/Notebook');
    expect(HANDBOOK).toContain('cartapacio-mcp --init dsh');
    expect(HANDBOOK.toLowerCase()).toContain('one prompt for deepseek harness');
    expect(HANDBOOK).toContain("Connect Cartapacio's local MCP server");
    expect(HANDBOOK).toContain('`mcp-server-cartapacio`');
    expect(HANDBOOK).toContain('@deepseek-ai/dsh-mcp-manager/server');
    expect(HANDBOOK).toContain('serverName: cartapacio');
    expect(HANDBOOK).toContain('cordis.patch.yml');
    expect(HANDBOOK).toContain('com.deepseek.harness');
    expect(HANDBOOK).toContain('Restart DeepSeek Harness');
    expect(HANDBOOK).toContain('mcp__cartapacio__list_notebooks');
    expect(HANDBOOK).toContain('stdin/stdout only');
    expect(HANDBOOK).toContain('contentHash');
    expect(HANDBOOK).toContain('confirm: true');
  });

  it('matches advertised tools, resources, and prompts to the shared catalog and OpenMCP description', () => {
    const catalogTools = MCP_TOOLS.map((tool) => tool.name);
    expect(Object.keys(OPENMCP.tools).sort()).toEqual([...catalogTools].sort());
    expect(Object.keys(OPENMCP.resources).sort()).toEqual(
      MCP_RESOURCES.map((resource) => resource.name).sort()
    );
    expect(Object.keys(OPENMCP.prompts).sort()).toEqual(
      MCP_PROMPTS.map((prompt) => prompt.name).sort()
    );
    for (const name of catalogTools) {
      expect(HANDBOOK, `tool ${name}`).toContain(`\`${name}\``);
    }
    for (const name of MCP_PROMPTS.map((prompt) => prompt.name)) {
      expect(HANDBOOK, `prompt ${name}`).toContain(`\`${name}\``);
    }
    expect(HANDBOOK).toContain('cartapacio://{workspaceId}');
    expect(HANDBOOK).toContain('cartapacio://{workspaceId}/{path}');
    const referencedNames = [...HANDBOOK.matchAll(/mcp__cartapacio__([a-z0-9_]+)/gu)].map(
      (match) => match[1] ?? ''
    );
    expect(referencedNames.length).toBeGreaterThan(0);
    for (const name of referencedNames) {
      expect(catalogTools, `model-facing tool ${name}`).toContain(name);
    }
  });
});
