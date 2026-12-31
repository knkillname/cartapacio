import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const failures = vi.hoisted(() => ({ renameSync: false, linkSync: false }));

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    renameSync: (...args: Parameters<typeof actual.renameSync>) => {
      if (failures.renameSync) throw new Error('simulated rename failure');
      return actual.renameSync(...args);
    },
    linkSync: (...args: Parameters<typeof actual.linkSync>) => {
      if (failures.linkSync) throw new Error('simulated link failure');
      return actual.linkSync(...args);
    }
  };
});

import { asRelPath } from '../../src/core/model/index.js';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { NodeStorageAdapter } from '../../src/electron/main/adapters/node-storage.js';
import { AsyncStorageIoExecutor } from '../../src/electron/main/adapters/storage-io-executor.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];

function tempDir(label = 'atomic-note'): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  failures.renameSync = false;
  failures.linkSync = false;
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body: string): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe('durable atomic note replacement failures', () => {
  it('leaves the original note unchanged and removes temporary files when replacement fails', async () => {
    const root = tempDir();
    class RenameFailExecutor extends AsyncStorageIoExecutor {
      override rename(from: string, to: string): Promise<void> {
        if (failures.renameSync) return Promise.reject(new Error('simulated rename failure'));
        return super.rename(from, to);
      }
    }
    const storage = new NodeStorageAdapter(root, { executor: new RenameFailExecutor() });
    const target = asRelPath('Page.md');
    const original = note('Page', '# Page\n\nOriginal body.\n');
    await storage.writeAtomic(target, encode(original), { preserveMode: true });
    const baselineBefore = await storage.baseline(target);

    failures.renameSync = true;
    await expect(
      storage.writeAtomic(target, encode(note('Page', '# Page\n\nChanged body.\n')), {
        expected: baselineBefore,
        preserveMode: true
      })
    ).rejects.toThrow('simulated rename failure');
    failures.renameSync = false;

    expect(readFileSync(join(root, 'Page.md'), 'utf8')).toBe(original);
    expect((await storage.baseline(target)).hash).toBe(baselineBefore.hash);
    expect(readdirSync(root)).toEqual(['Page.md']);
  });

  it('cleans created parent directories when a first save fails', async () => {
    const root = tempDir('first-save');
    const storage = new NodeStorageAdapter(root);
    failures.linkSync = true;
    await expect(
      storage.writeExclusive(
        asRelPath('Projects/Plan.md'),
        encode(note('Plan', '# Plan\n\nDraft.\n')),
        { createParents: true }
      )
    ).rejects.toThrow('simulated link failure');
    failures.linkSync = false;
    expect(existsSync(join(root, 'Projects/Plan.md'))).toBe(false);
    expect(existsSync(join(root, 'Projects'))).toBe(false);
    expect(readdirSync(root)).toEqual([]);
  });
});
