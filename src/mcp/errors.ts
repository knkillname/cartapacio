/** Structured errors returned through MCP tool/resource/prompt responses. */

/** Error with a stable machine-readable MCP error code. */
export class McpError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly data?: unknown
  ) {
    super(message);
    this.name = 'McpError';
  }
}
