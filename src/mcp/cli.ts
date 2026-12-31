/** CLI argument parsing for the cartapacio-mcp stdio server. */

import { OPENMCP_SERVER_VERSION } from '../core/mcp/index.js';
import { McpError } from './errors.js';

/** Parsed command-line options for the MCP server. */
export interface CliOptions {
  notebooks: string[];
  help: boolean;
  version: boolean;
  printOpenMcp: boolean;
  initClient: string | null;
}

const SUPPORTED_INIT_CLIENTS = ['dsh'] as const;

function parseInitClient(value: string): string {
  const client = value.trim();
  if (client === '') throw new McpError('invalid-arguments', '--init requires a client name');
  if (!(SUPPORTED_INIT_CLIENTS as readonly string[]).includes(client)) {
    throw new McpError(
      'invalid-arguments',
      `Unsupported --init client: ${client} (supported: ${SUPPORTED_INIT_CLIENTS.join(', ')})`
    );
  }
  return client;
}

/** Parse server CLI options; throws McpError for invalid options. */
export function parseCliArgs(argv: readonly string[]): CliOptions {
  const options: CliOptions = {
    notebooks: [],
    help: false,
    version: false,
    printOpenMcp: false,
    initClient: null
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? '';
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--version' || arg === '-v') options.version = true;
    else if (arg === '--print-openmcp') options.printOpenMcp = true;
    else if (arg === '--init' || arg.startsWith('--init=')) {
      if (options.initClient !== null) {
        throw new McpError('invalid-arguments', '--init may only be specified once');
      }
      let value: string | undefined;
      if (arg === '--init') {
        value = argv[index + 1];
        if (value === undefined || value.startsWith('-')) {
          throw new McpError('invalid-arguments', '--init requires a client name');
        }
        index += 1;
      } else {
        value = arg.slice('--init='.length);
      }
      options.initClient = parseInitClient(value);
    } else if (arg === '--notebook') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('-')) {
        throw new McpError('invalid-arguments', '--notebook requires a path');
      }
      options.notebooks.push(value);
      index += 1;
    } else if (arg.startsWith('--notebook=')) {
      const value = arg.slice('--notebook='.length);
      if (value.trim() === '') {
        throw new McpError('invalid-arguments', '--notebook requires a path');
      }
      options.notebooks.push(value);
    } else {
      throw new McpError('invalid-arguments', `Unknown option: ${arg}`);
    }
  }
  if (options.initClient !== null && (options.help || options.version || options.printOpenMcp)) {
    throw new McpError(
      'invalid-arguments',
      '--init dsh cannot be combined with --help, --version, or --print-openmcp'
    );
  }
  return options;
}

/** Help text printed for --help (never written in normal MCP server mode). */
export const CLI_HELP = `Usage: cartapacio-mcp --notebook <path> [--notebook <path>...]
       cartapacio-mcp --init dsh --notebook <path> [--notebook <path>...]
       cartapacio-mcp --print-openmcp
       cartapacio-mcp --version

Local stdio-only MCP server for explicitly authorized Cartapacio notebook folders and .zip files.
--init dsh configures existing native and Flatpak DeepSeek Harness profiles and exits.
Requires Node.js 22 or newer. Protocol messages use stdin/stdout; diagnostics use stderr.
`;

/** Version text printed for --version. */
export const CLI_VERSION = `cartapacio-mcp ${OPENMCP_SERVER_VERSION}\n`;
