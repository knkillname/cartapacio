import { describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { findPage, scanNotebook } from '../../src/core/notebook/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-26T00:00:00+00:00';

function note(title: string): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n# ${title}\n`;
}

describe('workspace folder discovery with nested ignored folders', () => {
  it('excludes a nested ignored folder and its descendants while keeping sibling pages', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('Projects.md'), note('Projects'));
    storage.seedFile(asRelPath('Projects/Plan.md'), note('Plan'));
    storage.seedFile(asRelPath('Projects/Other.md'), note('Other'));
    storage.seedFile(asRelPath('Projects/Drafts/Hidden.md'), note('Hidden'));
    storage.seedFile(asRelPath('Projects/Drafts/Sub/Deep.md'), note('Deep'));
    const pages = await scanNotebook(storage, [asRelPath('Projects/Drafts')]);

    const projects = findPage(pages, asRelPath('Projects'));
    expect(projects).not.toBeNull();
    expect(projects?.hasContentFile).toBe(true);
    expect(projects?.subpages.map((page) => page.name)).toEqual(['Other', 'Plan']);
    expect(findPage(projects?.subpages ?? [], asRelPath('Projects/Drafts'))).toBeNull();
    expect(findPage(projects?.subpages ?? [], asRelPath('Projects/Drafts/Sub'))).toBeNull();
    const projectNames = new Set(projects?.subpages.map((page) => page.name));
    expect(projectNames.has('Drafts')).toBe(false);
    expect(await storage.readText(asRelPath('Projects/Drafts/Hidden.md'))).toContain('Hidden');
  });
});
