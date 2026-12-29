import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTE_MIME } from '../../src/core/document/index.js';
import { WorkspaceRegistry } from '../../src/electron/main/ipc/router.js';
import { NodePlatformPaths } from '../../src/electron/main/adapters/platform-paths.js';
import { InlineJobRunner } from '../../src/electron/main/jobs/inline-runner.js';
import { NotebookService } from '../../src/electron/main/notebook/service.js';

const NOW = '2026-12-26T00:00:00+00:00';
const temps: string[] = [];
function tempDir(label = 'caps-resources'): string {
  const dir = mkdtempSync(join(tmpdir(), `cartapacio-${label}-`));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function note(title: string, body = `# ${title}\n`): string {
  return `---\nmime: ${NOTE_MIME}\ntitle: ${title}\ncreated: ${NOW}\nupdated: ${NOW}\n---\n${body}`;
}

function makeService(base: string): NotebookService {
  const paths = new NodePlatformPaths({
    platform: 'linux',
    env: {
      XDG_CONFIG_HOME: join(base, 'xdg-config'),
      XDG_STATE_HOME: join(base, 'xdg-state'),
      XDG_DATA_HOME: join(base, 'xdg-data'),
      XDG_CACHE_HOME: join(base, 'xdg-cache')
    },
    home: base
  });
  return new NotebookService({
    registry: new WorkspaceRegistry(),
    paths,
    jobRunner: new InlineJobRunner()
  });
}

describe('resource rename failure scenarios', () => {
  it.skipIf(process.platform === 'win32')(
    'preserves the original asset and Markdown references when moving a renamed resource fails',
    async () => {
      const base = tempDir();
      const root = join(base, 'Notebook');
      mkdirSync(join(root, 'X'), { recursive: true });
      const noteText = note('X', '# X\n\n![Diagram](X/diagram.svg)\n\n[Asset](X/diagram.svg)\n');
      writeFileSync(join(root, 'X.md'), noteText);
      writeFileSync(join(root, 'X', 'diagram.svg'), '<svg>original</svg>');
      const service = makeService(base);
      await service.init();
      const opened = await service.openNotebookPath(root, 'open');
      const ws = service.requireWorkspace(opened.snapshot.workspaceId);

      chmodSync(join(root, 'X'), 0o555);
      try {
        await expect(
          service.renameResource(ws, 'X', 'diagram.svg', 'figure.svg')
        ).rejects.toBeTruthy();
      } finally {
        chmodSync(join(root, 'X'), 0o755);
      }

      expect(existsSync(join(root, 'X', 'diagram.svg'))).toBe(true);
      expect(existsSync(join(root, 'X', 'figure.svg'))).toBe(false);
      expect(readFileSync(join(root, 'X', 'diagram.svg'), 'utf8')).toBe('<svg>original</svg>');
      expect(readFileSync(join(root, 'X.md'), 'utf8')).toBe(noteText);
      const resources = await service.listResources(ws, 'X');
      expect(resources.map((entry) => String(entry.relativePath))).toEqual(['diagram.svg']);
    }
  );
});
