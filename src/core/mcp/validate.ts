/** Pure JSON Schema validation for MCP tool/prompt/resource payloads. */

import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv';
import { MCP_PROMPTS, MCP_TOOLS, findPrompt, findTool } from './catalog.js';
import type { JsonSchema } from './types.js';

const ajv = new Ajv({ allErrors: true, strict: false, validateFormats: false });
const cache = new Map<string, ValidateFunction>();

/** Documented `formatIssues`. */
function formatIssues(errors: ErrorObject[] | null | undefined): string[] {
  return (errors ?? []).map((error) => {
    const location = error.instancePath === '' ? '/' : error.instancePath;
    return `${location} ${error.message ?? 'is invalid'}`;
  });
}

/** Validate one value against a JSON Schema object using Ajv. */
export function validateSchema(schema: JsonSchema, value: unknown): string[] {
  let validate = cache.get(JSON.stringify(schema));
  if (!validate) {
    validate = ajv.compile(schema);
    cache.set(JSON.stringify(schema), validate);
  }
  if (validate(value)) return [];
  return formatIssues(validate.errors);
}

/** Validate tool arguments against the shared catalog; returns null when valid. */
export function validateToolInput(name: string, args: unknown): string | null {
  const tool = findTool(name);
  if (!tool) return `Unknown tool: ${name}`;
  const issues = validateSchema(tool.input, args);
  return issues.length === 0 ? null : issues.join('; ');
}

/** Validate a tool result against its catalog output schema; returns null when valid. */
export function validateToolOutput(name: string, result: unknown): string | null {
  const tool = findTool(name);
  if (!tool) return `Unknown tool: ${name}`;
  const issues = validateSchema(tool.output, result);
  return issues.length === 0 ? null : issues.join('; ');
}

/** Validate prompt arguments against the shared catalog; returns null when valid. */
export function validatePromptInput(name: string, args: unknown): string | null {
  const prompt = findPrompt(name);
  if (!prompt) return `Unknown prompt: ${name}`;
  const issues = validateSchema(prompt.input, args);
  return issues.length === 0 ? null : issues.join('; ');
}

/** Validate every catalog descriptor and cross-reference used by the server. */
export function validateCatalog(): string[] {
  const issues: string[] = [];
  const names = new Set<string>();
  for (const tool of MCP_TOOLS) {
    if (names.has(tool.name)) issues.push(`Duplicate tool: ${tool.name}`);
    names.add(tool.name);
    for (const [label, schema] of [
      ['input', tool.input],
      ['output', tool.output]
    ] as const) {
      try {
        ajv.compile(schema);
      } catch (error) {
        issues.push(
          `${tool.name} ${label} schema: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
  }
  for (const prompt of MCP_PROMPTS) {
    if (names.has(prompt.name)) issues.push(`Duplicate prompt/tool name: ${prompt.name}`);
    names.add(prompt.name);
    for (const [label, schema] of [
      ['input', prompt.input],
      ['output', prompt.output]
    ] as const) {
      try {
        ajv.compile(schema);
      } catch (error) {
        issues.push(
          `${prompt.name} ${label} schema: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
  }
  return issues;
}
