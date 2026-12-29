/** Optional grouped-commit helper for storage adapters that stage mutations. */

import type { StorageAdapter } from '../../../core/ports/storage.js';

interface TransactionalStorage extends StorageAdapter {
  runTransaction?<T>(fn: () => Promise<T> | T): Promise<T>;
}

/** Run work inside one adapter transaction when supported, otherwise directly. */
export function withStorageTransaction<T>(
  storage: StorageAdapter,
  fn: () => Promise<T> | T
): Promise<T> {
  const transactional = storage as TransactionalStorage;
  if (typeof transactional.runTransaction === 'function') return transactional.runTransaction(fn);
  return Promise.resolve().then(fn);
}
