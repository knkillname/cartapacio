#!/usr/bin/env node
/** Entrypoint for the local stdio-only Cartapacio MCP server. */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { serializeOpenMcpDescription } from '../core/mcp/omd.js';
import { CLI_HELP, CLI_VERSION, parseCliArgs } from './cli.js';
import { formatDshInitSummary, runDshInit } from './dsh-init.js';
import { createMcpServer } from './server.js';
import { McpRuntime } from './runtime.js';

function writeStderr(message: string): void {
  process.stderr.write(`${message}\n`);
}

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(CLI_HELP);
    return;
  }
  if (options.version) {
    process.stdout.write(CLI_VERSION);
    return;
  }
  if (options.printOpenMcp) {
    process.stdout.write(serializeOpenMcpDescription());
    return;
  }
  if (options.initClient !== null) {
    const summary = runDshInit({ client: options.initClient, notebooks: options.notebooks });
    process.stdout.write(formatDshInitSummary(summary));
    return;
  }
  if (options.notebooks.length === 0) {
    throw new Error('At least one --notebook <path> argument is required');
  }
  const runtime = new McpRuntime();
  try {
    await runtime.start(options.notebooks);
  } catch (error) {
    runtime.close();
    throw error;
  }
  const server = createMcpServer(runtime);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  const priorOnError = transport.onerror;
  transport.onerror = (error: Error) => {
    priorOnError?.(error);
    if (error instanceof SyntaxError || error.name === 'ZodError') {
      void transport
        .send({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' }
        } as never)
        .catch(() => undefined);
    }
  };
  let closing = false;
  const close = (): void => {
    if (closing) return;
    closing = true;
    runtime.close();
    void server.close().finally(() => {
      process.exitCode = 0;
    });
  };
  process.stdin.once('end', close);
  process.stdin.once('close', close);
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
}

void main().catch((error: unknown) => {
  writeStderr(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
