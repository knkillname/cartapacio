/**
 * Extracts exact `(spec, requirement, scenario)` identities from main
 * OpenSpec specs. Headings outside a requirement are ignored; duplicate
 * identities and unreadable spec directories are reported as diagnostics.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { ScenarioExtraction, ScenarioTuple } from './types.ts';

/** Stable tuple key used for maps and diagnostics. */
export function scenarioKey(tuple: ScenarioTuple): string {
  return JSON.stringify([tuple.spec, tuple.requirement, tuple.scenario]);
}

/** Extract all scenarios from `<specsDir>/<spec>/spec.md` in deterministic spec order. */
export function extractScenarios(specsDir: string): ScenarioExtraction {
  const scenarios: ScenarioTuple[] = [];
  const errors: ScenarioExtraction['errors'] = [];
  if (!existsSync(specsDir) || !statSync(specsDir).isDirectory()) {
    return {
      scenarios,
      errors: [{ code: 'specs-dir-missing', message: `Specs directory not found: ${specsDir}` }]
    };
  }
  const specIds = readdirSync(specsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(specsDir, entry.name, 'spec.md')))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
  for (const spec of specIds) {
    const file = join(specsDir, spec, 'spec.md');
    const lines = readFileSync(file, 'utf8').split(/\r?\n/u);
    let requirement: string | null = null;
    const seen = new Set<string>();
    for (const line of lines) {
      if (/^#{1,2}\s/u.test(line)) {
        requirement = null;
        continue;
      }
      const requirementMatch = /^### Requirement:\s+(.+?)\s*$/u.exec(line);
      if (requirementMatch?.[1] !== undefined) {
        requirement = requirementMatch[1];
        continue;
      }
      const scenarioMatch = /^#### Scenario:\s+(.+?)\s*$/u.exec(line);
      if (!scenarioMatch?.[1] || requirement === null) continue;
      const tuple: ScenarioTuple = { spec, requirement, scenario: scenarioMatch[1] };
      const key = scenarioKey(tuple);
      if (seen.has(key)) {
        errors.push({
          code: 'duplicate-scenario',
          message: `Duplicate scenario in ${spec}: ${requirement} / ${scenarioMatch[1]}`,
          ...tuple
        });
        continue;
      }
      seen.add(key);
      scenarios.push(tuple);
    }
  }
  return { scenarios, errors };
}
