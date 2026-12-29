import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FIXTURES = join(process.cwd(), 'tests', 'fixtures');

describe('golden compatibility fixtures', () => {
  it('contains representative note, config, storage, recovery, and trash fixtures', () => {
    for (const path of [
      'notes/home.md',
      'notes/note-format.md',
      'notes/rich-yaml.md',
      'notes/malformed.md',
      'notes/plain.md',
      'config/commented.toml',
      'config/docs.toml',
      'storage/preferences-v2.conf',
      'storage/preferences-v1.conf',
      'storage/state-v2.conf',
      'storage/state-v1.conf',
      'storage/recovery-v1.snapshot',
      'storage/trash-entry/meta.conf',
      'storage/trash-entry/payload/Projects/Plan.md',
      'storage/trash-entry/payload/Projects/Plan/asset.txt',
      'archive/standard-tool.zip'
    ]) {
      expect(existsSync(join(FIXTURES, path)), path).toBe(true);
    }
    expect(readFileSync(join(FIXTURES, 'notes/home.md'), 'utf8')).toContain(
      'mime: application/x-cartapacio-note'
    );
    expect(readFileSync(join(FIXTURES, 'storage/preferences-v2.conf'), 'utf8')).toContain(
      'version=2'
    );
  });
});
