/**
 * Application use cases orchestrate pure core modules against platform ports.
 * Concrete use cases are added by subsequent changes; this module owns the
 * shared result/error helpers they build on.
 */

import type { CoreError, CoreErrorCode, CoreResult } from '../model/types.js';
import { err, ok } from '../model/types.js';

/** Create a failed application result with optional path/detail. */
export function failure<T = never>(
  code: CoreErrorCode,
  message: string,
  extra?: {
    /** Documented `path` property value. */
    path?: string;
    /** Documented `detail` property value. */
    detail?: string;
  }
): CoreResult<T> {
  const error: CoreError = { code, message };
  if (extra?.path !== undefined) error.path = extra.path;
  if (extra?.detail !== undefined) error.detail = extra.detail;
  return err<T>(error);
}

/** Create a successful application result. */
export function success<T>(value: T): CoreResult<T> {
  return ok(value);
}
