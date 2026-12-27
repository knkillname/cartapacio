import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const SPECS = join(ROOT, 'openspec', 'specs');
const PARITY_PAGE = join(ROOT, 'docs', 'development', 'spec-parity.md');

/** Count requirements and scenarios declared in one adapted spec. */
function counts(file: string): { requirements: number; scenarios: number } {
  const text = readFileSync(file, 'utf8');
  return {
    requirements: (text.match(/^### Requirement: .+$/gm) ?? []).length,
    scenarios: (text.match(/^#### Scenario: .+$/gm) ?? []).length
  };
}

describe('spec parity checklist', () => {
  const specIds = readdirSync(SPECS)
    .filter((entry) => existsSync(join(SPECS, entry, 'spec.md')))
    .sort();
  const parity = readFileSync(PARITY_PAGE, 'utf8');

  it('accounts for every adapted spec requirement and scenario with matching counts', () => {
    expect(specIds.length).toBe(30);
    let totalRequirements = 0;
    let totalScenarios = 0;
    for (const id of specIds) {
      const actual = counts(join(SPECS, id, 'spec.md'));
      totalRequirements += actual.requirements;
      totalScenarios += actual.scenarios;
      const row = new RegExp(
        `^\\| \`${id}\` \\| (\\d+) \\| (\\d+) \\| (.+) \\| (.+) \\|$`,
        'm'
      ).exec(parity);
      expect(row, `missing parity row for ${id}`).not.toBeNull();
      expect(Number(row?.[1]), `${id} requirements`).toBe(actual.requirements);
      expect(Number(row?.[2]), `${id} scenarios`).toBe(actual.scenarios);
      expect(row?.[3]?.length ?? 0, `${id} automated evidence`).toBeGreaterThan(0);
      expect(row?.[4]?.length ?? 0, `${id} manual/limitation evidence`).toBeGreaterThan(0);
    }
    expect(parity).toContain(
      `${specIds.length} specifications, ${totalRequirements} requirements, and ${totalScenarios} scenarios`
    );
  });

  it('references only existing automated evidence files and records platform limitations', () => {
    const paths = new Set(
      [...parity.matchAll(/`((?:tests|scripts)\/[^`]+)`/g)].map((match) => match[1] ?? '')
    );
    expect(paths.size).toBeGreaterThan(20);
    for (const path of paths) {
      expect(existsSync(join(ROOT, path)), path).toBe(true);
    }
    for (const heading of [
      '## Specification coverage',
      '## Audit notes and fixes',
      '## Manual and platform limitations',
      '## Result'
    ]) {
      expect(parity).toContain(heading);
    }
    for (const topic of [
      'Ubuntu 26.04 GNOME host UI',
      'Locale host data',
      'macOS development target',
      'Browser and Android adapters',
      'Hosted CI and package installation',
      'Devcontainer and CI image rebuild',
      'MCP parity audit'
    ]) {
      expect(parity).toContain(topic);
    }
  });
});
