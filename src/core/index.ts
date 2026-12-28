/**
 * Cartapacio isomorphic core public entrypoint.
 *
 * The core contains pure, UI-independent domain logic with no imports from
 * Node.js, Electron, or Vue. Platform hosts implement the exported ports.
 */

/** Semantic version of the core module exported for smoke tests and docs. */
export const CORE_VERSION = '1.0.0';

export * from './application/index.js';
export * from './config/index.js';
export * from './document/index.js';
export * from './features/index.js';
export * from './links/index.js';
export * from './i18n/index.js';
export * from './model/index.js';
export * from './notebook/index.js';
export * from './productivity/index.js';
export * from './tasks/index.js';
export * from './ports/index.js';
export * from './search/index.js';
export * from './storage/index.js';
export * from './theme/index.js';
export * from './mcp/index.js';
