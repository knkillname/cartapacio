/** Descriptor and OpenMCP description types shared by MCP runtime and validation. */

/** JSON Schema object used by MCP tool/resource/prompt descriptors. */
export type JsonSchema = Record<string, unknown>;

/** One MCP tool advertised to clients and described in OpenMCP. */
export interface ToolDescriptor {
  /** Documented `name` property value. */
  name: string;
  /** Documented `description` property value. */
  description: string;
  /** Documented `input` property value. */
  input: JsonSchema;
  /** Documented `output` property value. */
  output: JsonSchema;
  /** Documented `readOnly` property value. */
  readOnly?: boolean;
  /** Documented `destructive` property value. */
  destructive?: boolean;
  /** Documented `idempotent` property value. */
  idempotent?: boolean;
}

/** One MCP resource kind/template advertised in discovery and OpenMCP. */
export interface ResourceDescriptor {
  /** Documented `name` property value. */
  name: string;
  /** Documented `uriTemplate` property value. */
  uriTemplate: string;
  /** Documented `description` property value. */
  description: string;
  /** Documented `output` property value. */
  output: JsonSchema;
}

/** One MCP prompt with typed arguments and deterministic prompt messages. */
export interface PromptDescriptor {
  /** Documented `name` property value. */
  name: string;
  /** Documented `description` property value. */
  description: string;
  /** Documented `input` property value. */
  input: JsonSchema;
  /** Documented `output` property value. */
  output: JsonSchema;
}

/** OpenMCP 1.0.0 description document generated from the catalog. */
export interface OpenMcpDescription {
  /** Documented `openmcp` property value. */
  openmcp: string;
  /** Documented `info` property value. */
  info: {
    /** Documented `title` property value. */
    title: string;
    /** Documented `summary` property value. */
    summary: string;
    /** Documented `description` property value. */
    description: string;
    /** Documented `license` property value. */
    license: {
      /** Documented `name` property value. */
      name: string;
      /** Documented `identifier` property value. */
      identifier: string;
    };
    /** Documented `version` property value. */
    version: string;
  };
  /** Documented `tools` property value. */
  tools: Record<
    string,
    {
      /** Documented `description` property value. */
      description: string;
      /** Documented `input` property value. */
      input: JsonSchema;
      /** Documented `output` property value. */
      output: JsonSchema;
    }
  >;
  /** Documented `resources` property value. */
  resources: Record<
    string,
    {
      /** Documented `description` property value. */
      description: string;
      /** Documented `output` property value. */
      output: JsonSchema;
      /** Documented `x-uri-template` property value. */
      'x-uri-template': string;
    }
  >;
  /** Documented `prompts` property value. */
  prompts: Record<
    string,
    {
      /** Documented `description` property value. */
      description: string;
      /** Documented `input` property value. */
      input: JsonSchema;
      /** Documented `output` property value. */
      output: JsonSchema;
    }
  >;
}
