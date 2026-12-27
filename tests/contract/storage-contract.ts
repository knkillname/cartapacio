import { describe, expect, it } from 'vitest';
import type { StorageAdapter } from '../../src/core/ports/storage.js';
import { asRelPath } from '../../src/core/model/paths.js';

/** Shared conformance suite for every StorageAdapter implementation. */
export function runStorageContract(
  name: string,
  makeAdapter: () => Promise<StorageAdapter> | StorageAdapter
): void {
  describe(`StorageAdapter contract: ${name}`, () => {
    it('writes, reads, lists, and returns baseline hashes', async () => {
      const adapter = await makeAdapter();
      const path = asRelPath('Projects/Plan.md');
      await adapter.mkdir(asRelPath('Projects'), { recursive: true });
      const result = await adapter.writeExclusive(path, new TextEncoder().encode('hello'), {
        createParents: true
      });
      expect(result.hash).toHaveLength(64);
      expect(await adapter.readText(path)).toBe('hello');
      expect(await adapter.stat(path)).toMatchObject({ kind: 'file', size: 5 });
      expect((await adapter.listDir(asRelPath('Projects'))).map((e) => e.name)).toContain(
        'Plan.md'
      );
      expect(await adapter.baseline(path)).toMatchObject({
        exists: true,
        size: 5,
        hash: result.hash
      });
    });

    it('rejects exclusive overwrite and stale baseline conflicts', async () => {
      const adapter = await makeAdapter();
      const path = asRelPath('a.md');
      const first = await adapter.writeExclusive(path, new TextEncoder().encode('one'));
      await expect(adapter.writeExclusive(path, new TextEncoder().encode('two'))).rejects.toThrow();
      await expect(
        adapter.writeAtomic(path, new TextEncoder().encode('two'), {
          expected: { hash: '0'.repeat(64), size: 3, mtimeMs: 1, exists: true }
        })
      ).rejects.toThrow();
      const current = await adapter.baseline(path);
      const second = await adapter.writeAtomic(path, new TextEncoder().encode('two'), {
        expected: { hash: first.hash, size: current.size, mtimeMs: current.mtimeMs, exists: true }
      });
      expect(second.hash).not.toBe(first.hash);
      expect(await adapter.readText(path)).toBe('two');
    });

    it('renames, copies, and removes files', async () => {
      const adapter = await makeAdapter();
      const from = asRelPath('from.md');
      const to = asRelPath('to.md');
      const copy = asRelPath('copy.md');
      await adapter.writeExclusive(from, new TextEncoder().encode('data'));
      await adapter.rename(from, to);
      expect(await adapter.stat(from)).toBeNull();
      expect(await adapter.readText(to)).toBe('data');
      await adapter.copyFile(to, copy);
      expect(await adapter.readText(copy)).toBe('data');
      await adapter.remove(copy);
      expect(await adapter.stat(copy)).toBeNull();
      await adapter.removeTree(to);
    });

    it('honors read maxBytes limits', async () => {
      const adapter = await makeAdapter();
      const path = asRelPath('big.txt');
      await adapter.writeExclusive(path, new TextEncoder().encode('abcdef'));
      expect(await adapter.readText(path, { maxBytes: 3 })).toBe('abc');
    });
  });
}
