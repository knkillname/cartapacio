/**
 * Discrete automatic Trash retention periods and pure age-based expiration.
 *
 * Retention is configured as one of six duration tokens; absence means off.
 * Expiration compares each entry's ISO deletion time against the selected
 * duration using the caller-supplied clock so hosts and tests stay deterministic.
 */

/** Allowed discrete retention duration tokens, shortest first. */
export const TRASH_RETENTION_TOKENS = ['1h', '1d', '3d', '7d', '14d', '30d'] as const;

/** One discrete automatic Trash retention duration token. */
export type TrashRetentionToken = (typeof TRASH_RETENTION_TOKENS)[number];

/** Default token selected when automatic emptying is enabled without a stored value. */
export const DEFAULT_TRASH_RETENTION_TOKEN: TrashRetentionToken = '30d';

/** Check interval for open workspaces: twice the shortest (1-hour) period (Nyquist bound). */
export const TRASH_RETENTION_CHECK_INTERVAL_MS = 30 * 60 * 1000;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Duration in milliseconds for every allowed retention token. */
export const TRASH_RETENTION_DURATION_MS: Readonly<Record<TrashRetentionToken, number>> = {
  '1h': HOUR_MS,
  '1d': DAY_MS,
  '3d': 3 * DAY_MS,
  '7d': 7 * DAY_MS,
  '14d': 14 * DAY_MS,
  '30d': 30 * DAY_MS
};

/** Return whether a value is one of the allowed retention tokens. */
export function isTrashRetentionToken(value: unknown): value is TrashRetentionToken {
  return typeof value === 'string' && (TRASH_RETENTION_TOKENS as readonly string[]).includes(value);
}

/** Result of parsing a raw retention configuration value. */
export interface TrashRetentionParseResult {
  /** Parsed token, or null when absent or invalid. */
  value: TrashRetentionToken | null;
  /** True when a present value did not match an allowed token. */
  invalid: boolean;
}

/** Parse a raw retention value into a token or null when absent/invalid, flagging invalid input. */
export function parseTrashRetention(value: unknown): TrashRetentionParseResult {
  if (value === undefined || value === null) return { value: null, invalid: false };
  if (isTrashRetentionToken(value)) return { value, invalid: false };
  return { value: null, invalid: true };
}

/** Minimal Trash entry shape needed to evaluate expiration. */
export interface RetentionCandidate {
  /** Documented `id` property value. */
  id: string;
  /** Documented `deletedAt` property value. */
  deletedAt: string;
}

/**
 * Return entry ids whose deletion timestamp is strictly older than the selected
 * retention duration. Missing/invalid tokens expire nothing; invalid timestamps
 * are ignored rather than guessed.
 */
export function expiredTrashEntryIds(
  entries: readonly RetentionCandidate[],
  token: TrashRetentionToken | null | undefined,
  nowMs: number
): string[] {
  if (!isTrashRetentionToken(token)) return [];
  const duration = TRASH_RETENTION_DURATION_MS[token];
  const expired: string[] = [];
  for (const entry of entries) {
    const deleted = Date.parse(entry.deletedAt);
    if (!Number.isFinite(deleted)) continue;
    if (nowMs - deleted > duration) expired.push(entry.id);
  }
  return expired;
}
