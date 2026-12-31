import { describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import type { StoragePath } from '../../src/core/ports/storage.js';
import { NOTE_MIME } from '../../src/core/document/index.js';
import {
  NavigationHistory,
  applyDestinationRewrites,
  classifyLink,
  destinationRewrites,
  relativeLinkPath,
  resolveLink,
  resolveRewriteTarget,
  rewriteAssetLinks,
  rewriteLinks
} from '../../src/core/links/index.js';
import { completeTask, collectPendingTasks } from '../../src/core/tasks/index.js';
import {
  collectLocationTargets,
  makeLocationTarget,
  resolveLocationInput,
  suggestLocations
} from '../../src/core/notebook/location.js';
import { scanNotebook } from '../../src/core/notebook/index.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

const NOW = '2026-12-26T00:00:00+00:00';

function note(title: string, body: string): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

class SymlinkMemory extends MemoryStorageAdapter {
  readonly symlinks = new Set<string>();
  override stat(rel: StoragePath) {
    if (rel !== null && this.symlinks.has(rel)) {
      return Promise.resolve({ kind: 'symlink' as const, size: 0, mtimeMs: 0 });
    }
    return super.stat(rel);
  }
}

describe('link classification', () => {
  it('classifies pages, pending pages, missing drafts, assets, external, and broken targets', async () => {
    const storage = new SymlinkMemory();
    storage.seedFile(asRelPath('Other.md'), note('Other', '# Other\n'));
    storage.seedFile(asRelPath('Projects/Plan.md'), note('Plan', '# Plan\n'));
    storage.seedFile(asRelPath('Projects/assets/doc.pdf'), 'pdf');
    storage.seedFile(asRelPath('Archive/Old.md'), note('Old', '# Old\n'));
    storage.seedFile(asRelPath('plain.md'), '# plain\n');
    storage.symlinks.add('link.md');

    const page = await classifyLink(storage, asRelPath('Current.md'), 'Other.md');
    expect(page).toEqual({
      presentation: { kind: 'available' },
      action: { kind: 'open-page', relativePath: 'Other.md' }
    });
    expect(await classifyLink(storage, asRelPath('Notes/A.md'), '../Other.md')).toMatchObject({
      action: { kind: 'open-page', relativePath: 'Other.md' }
    });
    expect(await classifyLink(storage, asRelPath('Current.md'), 'Projects.md')).toMatchObject({
      presentation: { kind: 'broken', reason: 'pending-page' },
      action: { kind: 'open-pending-page', contentPath: 'Projects.md' }
    });
    expect(await classifyLink(storage, asRelPath('Current.md'), 'New.md')).toMatchObject({
      presentation: { kind: 'broken', reason: 'missing-page' },
      action: { kind: 'open-missing-page', contentPath: 'New.md' }
    });
    expect(
      await classifyLink(storage, asRelPath('Current.md'), 'Projects/assets/doc.pdf')
    ).toMatchObject({
      action: { kind: 'open-asset', relativePath: 'Projects/assets/doc.pdf' }
    });
    expect(await classifyLink(storage, asRelPath('Current.md'), 'plain.md')).toMatchObject({
      action: { kind: 'open-asset', relativePath: 'plain.md' }
    });
    expect(await classifyLink(storage, asRelPath('Current.md'), 'https://example.com')).toEqual({
      presentation: { kind: 'available' },
      action: { kind: 'open-external', url: 'https://example.com' }
    });
    expect(await classifyLink(storage, asRelPath('Current.md'), 'mailto:a@b.c')).toMatchObject({
      action: { kind: 'open-external' }
    });
    expect(
      await classifyLink(storage, asRelPath('Current.md'), 'file:///etc/passwd')
    ).toMatchObject({
      presentation: { kind: 'broken', reason: 'unsupported' }
    });
    expect(await classifyLink(storage, asRelPath('Current.md'), '../../outside')).toMatchObject({
      presentation: { kind: 'broken', reason: 'escaping' }
    });
    expect(
      await classifyLink(storage, asRelPath('Current.md'), 'Archive/Old.md', [asRelPath('Archive')])
    ).toMatchObject({
      presentation: { kind: 'broken', reason: 'ignored' }
    });
    expect(await classifyLink(storage, asRelPath('Current.md'), 'link.md')).toMatchObject({
      presentation: { kind: 'broken', reason: 'symlink' }
    });
    expect(await classifyLink(storage, asRelPath('Current.md'), 'missing.pdf')).toMatchObject({
      presentation: { kind: 'broken', reason: 'missing-asset' }
    });
    expect(await resolveLink(storage, asRelPath('Current.md'), 'Other.md')).toEqual({
      ok: true,
      target: { kind: 'internal', relativePath: 'Other.md' }
    });
    expect(await resolveLink(storage, asRelPath('Current.md'), '../x.md')).toMatchObject({
      ok: false,
      error: 'escapes'
    });
  });
});

describe('link rewriting and navigation history', () => {
  it('computes relative paths and rewrites only destination bytes', () => {
    expect(relativeLinkPath(asRelPath('notes/c.md'), asRelPath('archive/b.md'))).toBe(
      '../archive/b.md'
    );
    expect(resolveRewriteTarget(asRelPath('notes/c.md'), '../archive/b.md')).toBe('archive/b.md');
    const body = '[B](b.md "Note B") and [Other](other.md) and ![Img](img.png)\n';
    const rewrites = destinationRewrites(body, asRelPath('a.md'), (_, dest) =>
      dest === 'b.md' ? 'archive/b.md' : null
    );
    expect(rewrites).toHaveLength(1);
    expect(applyDestinationRewrites(body, rewrites)).toBe(
      '[B](archive/b.md "Note B") and [Other](other.md) and ![Img](img.png)\n'
    );
  });

  it('rewrites referencing notes and moved page bundles including title/label preservation', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('a.md'), note('A', '[B](b.md "Note B") [X](other.md)\n'));
    storage.seedFile(asRelPath('b.md'), note('B', '# B\n'));
    storage.seedFile(asRelPath('other.md'), note('Other', '# Other\n'));
    storage.seedFile(
      asRelPath('projects.md'),
      note('Projects', '![Diagram](projects/diagram.svg)\n')
    );
    storage.seedFile(asRelPath('projects/diagram.svg'), '<svg/>');
    storage.seedFile(asRelPath('home.md'), note('Home', '![Logo](projects/logo.png)\n'));
    storage.seedFile(asRelPath('projects/logo.png'), 'png');

    let errors = await rewriteLinks(storage, asRelPath('b'), asRelPath('archive/b'), NOW);
    expect(errors).toEqual([]);
    // simulate rename/move files after rewrite for assertions below
    expect(await storage.readText(asRelPath('a.md'))).toContain('[B](archive/b.md "Note B")');
    expect(await storage.readText(asRelPath('a.md'))).toContain('[X](other.md)');

    errors = await rewriteLinks(storage, asRelPath('projects'), asRelPath('work'), NOW);
    expect(errors).toEqual([]);
    expect(await storage.readText(asRelPath('projects.md'))).toContain(
      '![Diagram](work/diagram.svg)'
    );
    expect(await storage.readText(asRelPath('home.md'))).toContain('![Logo](work/logo.png)');

    storage.seedFile(asRelPath('img-page.md'), note('Img', '![Pic](assets/pic.png)\n'));
    storage.seedFile(asRelPath('assets/pic.png'), 'pic');
    errors = await rewriteAssetLinks(
      storage,
      asRelPath('assets/pic.png'),
      asRelPath('assets/figure.png'),
      NOW
    );
    expect(errors).toEqual([]);
    expect(await storage.readText(asRelPath('img-page.md'))).toContain('![Pic](assets/figure.png)');

    storage.seedFile(asRelPath('ignored.md'), note('Ignored', '[Ignored](b.md)\n'));
    expect(
      await rewriteLinks(storage, asRelPath('b'), asRelPath('c'), NOW, [asRelPath('ignored.md')])
    ).toEqual([]);
    expect(await storage.readText(asRelPath('ignored.md'))).toContain('[Ignored](b.md)');
  });

  it('skips large unrelated notes and preserves encoded and angle links for candidates', async () => {
    const storage = new MemoryStorageAdapter();
    const hugePlain = `${'palabra sin enlaces '.repeat(20_000)}\n`;
    const hugeOtherLinks = `${'[Otro](otro.md) '.repeat(5_000)}\n`;
    storage.seedFile(asRelPath('Huge plain.md'), note('Huge plain', hugePlain));
    storage.seedFile(asRelPath('Huge other links.md'), note('Huge other', hugeOtherLinks));
    storage.seedFile(asRelPath('ref.md'), note('Ref', '[Target](Sancho.md) and <img src="x">\n'));
    storage.seedFile(asRelPath('Sancho.md'), note('Sancho', '# Sancho\n'));
    const errors = await rewriteLinks(storage, asRelPath('Sancho'), asRelPath('Escudero'), NOW);
    expect(errors).toEqual([]);
    expect(await storage.readText(asRelPath('Huge plain.md'))).toBe(note('Huge plain', hugePlain));
    expect(await storage.readText(asRelPath('Huge other links.md'))).toBe(
      note('Huge other', hugeOtherLinks)
    );
    expect(await storage.readText(asRelPath('ref.md'))).toContain('[Target](Escudero.md)');
  });

  it('maintains bounded back/forward history and remaps moved pages', () => {
    const history = new NavigationHistory();
    expect(history.isEmpty).toBe(true);
    history.push(asRelPath('a.md'));
    history.push(asRelPath('projects/plan.md'));
    history.push(asRelPath('c.md'));
    expect(history.canGoBack()).toBe(true);
    expect(history.back()).toBe('projects/plan.md');
    expect(history.canGoForward()).toBe(true);
    expect(history.peekBack()).toBe('a.md');
    history.push(asRelPath('d.md'));
    expect(history.canGoForward()).toBe(false);
    history.remapForPageMove(asRelPath('projects'), asRelPath('work'));
    expect(history.snapshot().entries).toContain('work/plan.md');
    history.push(asRelPath('d.md'));
    expect(history.snapshot().entries.filter((e) => e === 'd.md')).toHaveLength(1);
    for (let i = 0; i < 80; i += 1) history.push(asRelPath(`page-${i}.md`));
    expect(history.length).toBe(50);
  });
});

describe('task core and location autocomplete', () => {
  it('collects pending tasks, skips malformed notes, and completes exact markers', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(
      asRelPath('Plan.md'),
      note('Plan', '- [ ] Buy milk\n- [x] Done\n- [ ] Send letter\n')
    );
    storage.seedFile(
      asRelPath('Code.md'),
      note('Code', '```\n- [ ] not a task\n```\n- [ ] Real\n')
    );
    storage.seedFile(asRelPath('Bad.md'), '# not a note\n');
    const pages = await scanNotebook(storage);
    const collected = await collectPendingTasks(storage, pages);
    expect(collected.skippedNotes).toEqual([]);
    expect(collected.tasks.map((task) => task.text)).toEqual(['Real', 'Buy milk', 'Send letter']);
    expect(collected.tasks.find((task) => task.text === 'Buy milk')).toMatchObject({
      noteRelativePath: 'Plan.md',
      noteTitle: 'Plan'
    });
    const task = collected.tasks.find((item) => item.text === 'Buy milk')!;
    await completeTask(
      storage,
      task.noteRelativePath,
      task.markerStart,
      task.markerEnd,
      '2026-12-27T00:00:00+00:00'
    );
    const updated = await storage.readText(task.noteRelativePath);
    expect(updated).toContain('- [x] Buy milk');
    expect(updated).toContain('updated: 2026-12-27T00:00:00+00:00');
    await expect(
      completeTask(storage, task.noteRelativePath, task.markerStart, task.markerEnd, NOW)
    ).rejects.toThrow();
    await expect(
      collectPendingTasks(
        storage,
        [{ name: 'Plan', basePath: asRelPath('Plan'), hasContentFile: true, subpages: [] }],
        { shouldCancel: () => true }
      )
    ).rejects.toThrow('cancelled');
  });

  it('collects and ranks location targets including pending pages', async () => {
    const storage = new MemoryStorageAdapter();
    storage.seedFile(asRelPath('Plan.md'), note('Plan', '# Plan'));
    storage.seedFile(asRelPath('Plan-Notes.md'), note('Plan Notes', '# Plan Notes'));
    storage.seedFile(asRelPath('Roadmap.md'), note('Roadmap', '# Roadmap'));
    storage.seedFile(asRelPath('Café.md'), note('Café', '# Café'));
    storage.seedFile(asRelPath('Projects/Plan.md'), note('Launch Plan', '# Launch'));
    const pages = await scanNotebook(storage);
    const targets = await collectLocationTargets(storage, pages);
    expect(targets.some((t) => t.title === 'Plan' && t.contentPath === 'Projects/Plan.md')).toBe(
      true
    );
    expect(targets.some((t) => t.title === 'Projects' && t.pending)).toBe(true);
    expect(
      suggestLocations(targets, 'PLAN', 10)
        .map((t) => t.title)
        .slice(0, 3)
    ).toEqual(['Plan', 'Plan', 'Plan Notes']);
    expect(suggestLocations(targets, 'notes plan', 10)[0]?.title).toBe('Plan Notes');
    expect(suggestLocations(targets, 'cafe', 10).some((t) => t.title === 'Café')).toBe(true);
    expect(suggestLocations(targets, '', 2)).toHaveLength(2);
    expect(resolveLocationInput(targets, 'projects/plan')?.title).toBe('Plan');
    expect(resolveLocationInput(targets, 'cafe')?.title).toBe('Café');
    const custom = [makeLocationTarget('a/b', 'Target', false)];
    expect(resolveLocationInput(custom, 'a/b')?.basePath).toBe('a/b');
    expect(resolveLocationInput(custom, '')).toBeNull();
  });
});
