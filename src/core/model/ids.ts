/** Opaque identifier helpers shared by core tests and adapters. */

import type { WorkspaceId } from './types.js';

/** Brand a host-issued workspace identifier. */
export function asWorkspaceId(value: string): WorkspaceId {
  if (value.length === 0) throw new Error('WorkspaceId cannot be empty');
  return value as WorkspaceId;
}
