/** Deterministic OpenMCP 1.0.0 description generation from the shared MCP catalog. */

import { MCP_PROMPTS, MCP_RESOURCES, MCP_TOOLS } from './catalog.js';
import type { OpenMcpDescription } from './types.js';

/** OpenMCP specification version implemented by the generated description. */
export const OPENMCP_SPEC_VERSION = '1.0.0';

/** Cartapacio server version advertised in the OpenMCP info object. */
export const OPENMCP_SERVER_VERSION = '1.0.0';

/** Build the deterministic OpenMCP Description document for Cartapacio MCP. */
export function buildOpenMcpDescription(
  version: string = OPENMCP_SERVER_VERSION
): OpenMcpDescription {
  return {
    openmcp: OPENMCP_SPEC_VERSION,
    info: {
      title: 'Cartapacio MCP Server',
      summary: 'Local-first Markdown notebook access over stdio MCP.',
      description:
        'Authorized-root CRUD, search, tasks, metadata, resources, Trash, journal, and configuration tools for Cartapacio notebooks. Local stdio only; no HTTP loopback server or network access.',
      license: { name: 'MIT', identifier: 'MIT' },
      version
    },
    tools: Object.fromEntries(
      MCP_TOOLS.map((tool) => [
        tool.name,
        { description: tool.description, input: tool.input, output: tool.output }
      ])
    ),
    resources: Object.fromEntries(
      MCP_RESOURCES.map((resource) => [
        resource.name,
        {
          description: `${resource.description} URI template: ${resource.uriTemplate}`,
          output: resource.output,
          'x-uri-template': resource.uriTemplate
        }
      ])
    ),
    prompts: Object.fromEntries(
      MCP_PROMPTS.map((prompt) => [
        prompt.name,
        { description: prompt.description, input: prompt.input, output: prompt.output }
      ])
    )
  };
}

/** Serialize the OpenMCP description as stable formatted JSON with trailing newline. */
export function serializeOpenMcpDescription(version: string = OPENMCP_SERVER_VERSION): string {
  return `${JSON.stringify(buildOpenMcpDescription(version), null, 2)}\n`;
}
