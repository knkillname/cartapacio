/** Descriptor and OpenMCP description types shared by MCP runtime and validation. */

/** JSON Schema object used by MCP tool/resource/prompt descriptors. */
export type JsonSchema = Record<string, unknown>;

/** One MCP tool advertised to clients and described in OpenMCP. */
export interface ToolDescriptor {
  name: string;
  description: string;
  input: JsonSchema;
  output: JsonSchema;
  readOnly?: boolean;
  destructive?: boolean;
  idempotent?: boolean;
}

/** One MCP resource kind/template advertised in discovery and OpenMCP. */
export interface ResourceDescriptor {
  name: string;
  uriTemplate: string;
  description: string;
  output: JsonSchema;
}

/** One MCP prompt with typed arguments and deterministic prompt messages. */
export interface PromptDescriptor {
  name: string;
  description: string;
  input: JsonSchema;
  output: JsonSchema;
}

/** OpenMCP 1.0.0 description document generated from the catalog. */
export interface OpenMcpDescription {
  openmcp: string;
  info: {
    title: string;
    summary: string;
    description: string;
    license: { name: string; identifier: string };
    version: string;
  };
  tools: Record<string, { description: string; input: JsonSchema; output: JsonSchema }>;
  resources: Record<string, { description: string; output: JsonSchema; 'x-uri-template': string }>;
  prompts: Record<string, { description: string; input: JsonSchema; output: JsonSchema }>;
}
