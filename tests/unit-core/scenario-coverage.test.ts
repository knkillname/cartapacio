import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { nodeTsArgs } from '../helpers/tsx.js';

const ROOT = process.cwd();
const CLI = resolve(ROOT, 'scripts/coverage/check-spec-coverage.ts');
const temps: string[] = [];

function tempRepo(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cartapacio-scenario-coverage-')));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function writeFile(root: string, rel: string, contents: string): void {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

function specFile(...requirements: { name: string; scenarios: string[] }[]): string {
  const blocks = requirements.map(
    (requirement) =>
      `### Requirement: ${requirement.name}\nMust happen.\n\n${requirement.scenarios
        .map((scenario) => `#### Scenario: ${scenario}\n- **WHEN** condition\n- **THEN** outcome`)
        .join('\n\n')}`
  );
  return `# Spec\n\n## Purpose\nTesting fixture.\n\n## Requirements\n\n${blocks.join('\n\n')}\n`;
}

function baseSpecs(root: string): void {
  writeFile(
    root,
    'openspec/specs/alpha/spec.md',
    specFile(
      { name: 'Req One', scenarios: ['Scenario One', 'Scenario Two'] },
      { name: 'Req Two', scenarios: ['Scenario Three'] }
    )
  );
  writeFile(
    root,
    'openspec/specs/beta/spec.md',
    specFile({ name: 'Req One', scenarios: ['Scenario Four', 'Scenario Five'] })
  );
}

function runCli(root: string, args: string[] = []) {
  return spawnSync(process.execPath, nodeTsArgs(CLI, args), {
    cwd: root,
    encoding: 'utf8'
  });
}

function writeBaseTests(root: string): void {
  writeFile(root, 'tests/a.test.ts', '// fixture\n');
  writeFile(root, 'tests/e2e.spec.ts', '// fixture\n');
  writeFile(root, 'docs/manual.md', '# Manual\n\n## Manual Section\n\n- [ ] Check it\n');
}

function vitestReport(root: string, results: { file?: string; title: string; status: string }[]) {
  const byFile = new Map<string, { fullName: string; title: string; status: string }[]>();
  for (const result of results) {
    const file = result.file ?? 'tests/a.test.ts';
    const list = byFile.get(file) ?? [];
    list.push({ fullName: result.title, title: result.title, status: result.status });
    byFile.set(file, list);
  }
  writeFile(
    root,
    'out/test-results/vitest.json',
    JSON.stringify({
      testResults: [...byFile.entries()].map(([file, assertions]) => ({
        name: join(root, file),
        assertionResults: assertions
      }))
    })
  );
}

function playwrightReport(root: string, title: string, status: 'passed' | 'failed' | 'skipped') {
  writeFile(
    root,
    'out/test-results/playwright.json',
    JSON.stringify({
      suites: [
        {
          title: 'Root',
          file: 'tests/e2e.spec.ts',
          suites: [
            {
              title: 'Suite',
              specs: [
                {
                  title,
                  file: 'tests/e2e.spec.ts',
                  tests: [
                    {
                      status: status === 'passed' ? 'expected' : status,
                      results: [{ status }]
                    }
                  ]
                }
              ]
            }
          ]
        }
      ]
    })
  );
}

const fullManifest = `policy:
  minimumPercent: 40
  baseline:
    covered: 2
    total: 5
scenarios:
  - spec: alpha
    requirement: Req One
    scenario: Scenario One
    evidence:
      - type: test
        runner: vitest
        file: tests/a.test.ts
        title: Suite > covers one
      - type: test
        runner: vitest
        file: tests/a.test.ts
        title: Suite > covers one too
  - spec: alpha
    requirement: Req One
    scenario: Scenario Two
    evidence:
      - type: test
        runner: vitest
        file: tests/a.test.ts
        title: Suite > covers one
  - spec: beta
    requirement: Req One
    scenario: Scenario Four
    evidence:
      - type: test
        runner: playwright
        file: tests/e2e.spec.ts
        title: E2E covers four
  - spec: alpha
    requirement: Req Two
    scenario: Scenario Three
    evidence:
      - type: manual
        document: docs/manual.md
        section: Manual Section
`;

function fullRepo(): string {
  const root = tempRepo();
  baseSpecs(root);
  writeBaseTests(root);
  writeFile(root, 'openspec/coverage.yaml', fullManifest);
  vitestReport(root, [
    { title: 'Suite > covers one', status: 'passed' },
    { title: 'Suite > covers one too', status: 'passed' }
  ]);
  playwrightReport(root, 'E2E covers four', 'passed');
  return root;
}

function jsonResult(root: string, args: string[] = []) {
  const result = runCli(root, [...args, '--json']);
  return { ...result, data: result.stdout ? JSON.parse(result.stdout) : null };
}

describe('scenario catalog and manifest validation', () => {
  it('validates links-only against exact scenario tuples and ignores headings outside requirements', () => {
    const root = tempRepo();
    baseSpecs(root);
    writeBaseTests(root);
    writeFile(
      root,
      'openspec/coverage.yaml',
      `policy:
  minimumPercent: 10
  baseline:
    covered: 0
    total: 1
scenarios:
  - spec: alpha
    requirement: Req One
    scenario: Scenario One
    evidence:
      - type: test
        runner: vitest
        file: tests/a.test.ts
        title: test one
`
    );
    const result = runCli(root, ['--links-only', '--json']);
    expect(result.status).toBe(0);
    const data = JSON.parse(result.stdout);
    expect(data).toEqual({
      linksValid: true,
      scenarios: 5,
      manifestScenarios: 1,
      diagnostics: []
    });
    const human = runCli(root, ['--links-only']);
    expect(human.status).toBe(0);
    expect(human.stdout).toContain('Scenario links OK');

    const ignored = tempRepo();
    writeFile(
      ignored,
      'openspec/specs/only/spec.md',
      '# Spec\n\n#### Scenario: Outside\n- **WHEN** x\n- **THEN** y\n\n## Requirements\n\n### Requirement: R\nText\n\n#### Scenario: Inside\n- **WHEN** x\n- **THEN** y\n'
    );
    writeBaseTests(ignored);
    writeFile(
      ignored,
      'openspec/coverage.yaml',
      `policy:
  minimumPercent: 10
  baseline:
    covered: 0
    total: 1
scenarios:
  - spec: only
    requirement: R
    scenario: Inside
    evidence:
      - type: test
        runner: vitest
        file: tests/a.test.ts
        title: inside
`
    );
    const inside = runCli(ignored, ['--links-only', '--json']);
    expect(inside.status).toBe(0);
    expect(JSON.parse(inside.stdout).scenarios).toBe(1);

    const duplicateSpec = tempRepo();
    writeFile(
      duplicateSpec,
      'openspec/specs/dup/spec.md',
      specFile({ name: 'R', scenarios: ['Same', 'Same'] })
    );
    writeFile(
      duplicateSpec,
      'openspec/coverage.yaml',
      `policy:
  minimumPercent: 10
  baseline:
    covered: 0
    total: 1
scenarios: []
`
    );
    const dupResult = runCli(duplicateSpec, ['--links-only', '--json']);
    expect(dupResult.status).not.toBe(0);
    expect(JSON.parse(dupResult.stdout).diagnostics[0].code).toBe('duplicate-scenario');
  });

  it('rejects unknown/duplicate scenario refs, malformed YAML, bad paths, and missing manual sections', () => {
    const cases: { name: string; manifest: string; code: string; text: string }[] = [
      {
        name: 'unknown scenario',
        manifest: fullManifest.replace('scenario: Scenario One', 'scenario: Missing Scenario'),
        code: 'scenario-unknown',
        text: 'Missing Scenario'
      },
      {
        name: 'duplicate entry',
        manifest: `${fullManifest}  - spec: alpha\n    requirement: Req One\n    scenario: Scenario One\n    evidence:\n      - type: test\n        runner: vitest\n        file: tests/a.test.ts\n        title: test one\n`,
        code: 'scenario-duplicate',
        text: 'alpha / Req One / Scenario One'
      },
      {
        name: 'malformed yaml',
        manifest: 'policy: [\n',
        code: 'manifest-parse',
        text: 'Manifest YAML error'
      },
      {
        name: 'unknown runner',
        manifest: fullManifest.replace('runner: vitest', 'runner: jest'),
        code: 'evidence-runner-invalid',
        text: 'runner must be vitest or playwright'
      },
      {
        name: 'unknown evidence type',
        manifest: fullManifest.replace('type: manual', 'type: video'),
        code: 'evidence-type-invalid',
        text: 'type must be test or manual'
      },
      {
        name: 'missing evidence file',
        manifest: fullManifest.replace('file: tests/e2e.spec.ts', 'file: tests/missing.spec.ts'),
        code: 'evidence-file-missing',
        text: 'tests/missing.spec.ts'
      },
      {
        name: 'invalid evidence path',
        manifest: fullManifest.replace('file: tests/e2e.spec.ts', 'file: ../outside.ts'),
        code: 'evidence-path-invalid',
        text: 'evidence.file'
      },
      {
        name: 'missing manual section',
        manifest: fullManifest.replace('section: Manual Section', 'section: Missing Section'),
        code: 'evidence-manual-missing',
        text: 'Missing Section'
      }
    ];
    for (const entry of cases) {
      const root = fullRepo();
      writeFile(root, 'openspec/coverage.yaml', entry.manifest);
      const result = runCli(root, ['--links-only', '--json']);
      expect(result.status, entry.name).not.toBe(0);
      const data = JSON.parse(result.stdout);
      expect(
        data.diagnostics.some(
          (diagnostic: { code: string; message: string }) =>
            diagnostic.code === entry.code && diagnostic.message.includes(entry.text)
        ),
        entry.name
      ).toBe(true);
    }
  });

  it('validates policy edge cases and reports actionable fields', () => {
    const policies: [string, string, string][] = [
      ['zero', '0', 'policy.minimumPercent'],
      ['negative', '-1', 'policy.minimumPercent'],
      ['over 100', '100.01', 'policy.minimumPercent'],
      ['too many decimals', '51.234', 'policy.minimumPercent'],
      ['non-number', '"50"', 'policy.minimumPercent'],
      [
        'total zero',
        'minimumPercent: 10\n  baseline:\n    covered: 0\n    total: 0',
        'policy.baseline'
      ],
      [
        'covered greater',
        'minimumPercent: 10\n  baseline:\n    covered: 2\n    total: 1',
        'policy.baseline'
      ],
      [
        'non-integer',
        'minimumPercent: 10\n  baseline:\n    covered: 0.5\n    total: 1',
        'policy.baseline'
      ]
    ];
    for (const [name, input, expected] of policies) {
      const root = fullRepo();
      let manifest;
      if (input.includes('minimumPercent:')) {
        manifest = `policy:\n  ${input}\nscenarios: []\n`;
      } else {
        manifest = `policy:\n  minimumPercent: ${input}\n  baseline:\n    covered: 0\n    total: 1\nscenarios: []\n`;
      }
      writeFile(root, 'openspec/coverage.yaml', manifest);
      const result = runCli(root, ['--links-only', '--json']);
      expect(result.status, name).not.toBe(0);
      const diagnostics = JSON.parse(result.stdout).diagnostics;
      expect(
        diagnostics.some(
          (item: { code: string; message: string }) =>
            item.message.includes(expected) ||
            (item.code.startsWith('policy-') && item.message.includes('policy'))
        ),
        name
      ).toBe(true);
    }
    const missing = tempRepo();
    baseSpecs(missing);
    writeBaseTests(missing);
    writeFile(missing, 'openspec/coverage.yaml', 'scenarios: []\n');
    const missingResult = runCli(missing, ['--links-only']);
    expect(missingResult.status).not.toBe(0);
    expect(missingResult.stderr).toContain('policy');
  });
});

describe('scenario coverage calculation and policy', () => {
  it('resolves Vitest and Playwright evidence, counts many-to-many once, and separates manual-only', () => {
    const root = fullRepo();
    const result = runCli(root, ['--json']);
    expect(result.status).toBe(0);
    const data = JSON.parse(result.stdout);
    expect(data).toMatchObject({
      passed: true,
      covered: 3,
      total: 5,
      coveragePercent: 60,
      minimumPercent: 40,
      thresholdPassed: true,
      baselinePassed: true,
      baseline: { covered: 2, total: 5, percent: 40 }
    });
    expect(data.bySpec).toEqual([
      { spec: 'alpha', covered: 2, total: 3, coveragePercent: 66.67 },
      { spec: 'beta', covered: 1, total: 2, coveragePercent: 50 }
    ]);
    expect(data.manualOnly).toEqual([
      { spec: 'alpha', requirement: 'Req Two', scenario: 'Scenario Three' }
    ]);
    expect(data.uncovered).toEqual([
      { spec: 'alpha', requirement: 'Req Two', scenario: 'Scenario Three' },
      { spec: 'beta', requirement: 'Req One', scenario: 'Scenario Five' }
    ]);
    expect(data.diagnostics).toEqual([]);
    const human = runCli(root);
    expect(human.status).toBe(0);
    expect(human.stdout).toContain('Scenario coverage: 3/5 (60.00%)');
    expect(human.stdout).toContain('alpha 2/3 (66.67%)');
    expect(human.stdout).toContain('Manual-only: 1');
    expect(human.stdout).toContain('Scenario coverage PASS');
  });

  it('fails on failed, skipped, unmatched, ambiguous, and missing test evidence', () => {
    const failed = fullRepo();
    vitestReport(failed, [
      { title: 'Suite > covers one', status: 'failed' },
      { title: 'Suite > covers one too', status: 'passed' }
    ]);
    const failedResult = jsonResult(failed);
    expect(failedResult.status).not.toBe(0);
    expect(failedResult.data.passed).toBe(false);
    expect(failedResult.data.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'link-not-passed', title: 'Suite > covers one' })
      ])
    );

    const skipped = fullRepo();
    vitestReport(skipped, [
      { title: 'Suite > covers one', status: 'skipped' },
      { title: 'Suite > covers one too', status: 'passed' }
    ]);
    const skippedResult = jsonResult(skipped);
    expect(skippedResult.status).not.toBe(0);
    expect(skippedResult.data.diagnostics[0]).toMatchObject({ code: 'link-not-passed' });

    const missingTitle = fullRepo();
    vitestReport(missingTitle, [
      { title: 'Renamed test', status: 'passed' },
      { title: 'Suite > covers one too', status: 'passed' }
    ]);
    const missingTitleResult = jsonResult(missingTitle);
    expect(missingTitleResult.status).not.toBe(0);
    expect(missingTitleResult.data.diagnostics).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'link-unmatched' })])
    );

    const ambiguous = fullRepo();
    vitestReport(ambiguous, [
      { title: 'Suite > covers one', status: 'passed' },
      { title: 'Suite > covers one', status: 'passed' },
      { title: 'Suite > covers one too', status: 'passed' }
    ]);
    const ambiguousResult = jsonResult(ambiguous);
    expect(ambiguousResult.status).not.toBe(0);
    expect(ambiguousResult.data.diagnostics).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'link-ambiguous' })])
    );

    const missingReport = fullRepo();
    rmSync(join(missingReport, 'out/test-results/vitest.json'));
    const missingReportResult = jsonResult(missingReport);
    expect(missingReportResult.status).not.toBe(0);
    expect(missingReportResult.data.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'missing-runner-report', runner: 'vitest' })
      ])
    );

    const malformedReport = fullRepo();
    writeFile(malformedReport, 'out/test-results/playwright.json', '{bad');
    const malformedResult = jsonResult(malformedReport);
    expect(malformedResult.status).not.toBe(0);
    expect(malformedResult.data.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'malformed-runner-report', runner: 'playwright' })
      ])
    );

    const playwrightFailed = fullRepo();
    playwrightReport(playwrightFailed, 'E2E covers four', 'failed');
    const playwrightResult = jsonResult(playwrightFailed);
    expect(playwrightResult.status).not.toBe(0);
    expect(playwrightResult.data.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'link-not-passed', runner: 'playwright' })
      ])
    );
  });

  it('enforces exact minimum threshold and ratchet regressions', () => {
    const exact = fullRepo();
    writeFile(
      exact,
      'openspec/coverage.yaml',
      fullManifest.replace('minimumPercent: 40', 'minimumPercent: 60.00')
    );
    expect(runCli(exact, ['--json']).status).toBe(0);

    const below = fullRepo();
    writeFile(
      below,
      'openspec/coverage.yaml',
      fullManifest.replace('minimumPercent: 40', 'minimumPercent: 60.01')
    );
    const belowResult = jsonResult(below);
    expect(belowResult.status).not.toBe(0);
    expect(belowResult.data).toMatchObject({ passed: false, thresholdPassed: false });

    const ratchet = fullRepo();
    writeFile(
      ratchet,
      'openspec/coverage.yaml',
      fullManifest.replace('covered: 2\n    total: 5', 'covered: 4\n    total: 5')
    );
    const ratchetResult = jsonResult(ratchet);
    expect(ratchetResult.status).not.toBe(0);
    expect(ratchetResult.data).toMatchObject({
      passed: false,
      thresholdPassed: true,
      baselinePassed: false
    });
  });

  it('updates only baseline metadata atomically and refuses regressions or below-minimum updates', () => {
    const root = fullRepo();
    writeFile(
      root,
      'openspec/coverage.yaml',
      `# keep this comment\n${fullManifest.replace('covered: 2\n    total: 5', 'covered: 0\n    total: 5')}`
    );
    const updated = jsonResult(root, ['--update-baseline']);
    expect(updated.status).toBe(0);
    expect(updated.data.baselineUpdated).toBe(true);
    const text = readFileSync(join(root, 'openspec/coverage.yaml'), 'utf8');
    expect(text).toContain('# keep this comment');
    expect(text).toMatch(/baseline:\n\s+covered: 3\n\s+total: 5/);
    expect(text).toContain('Scenario One');
    expect(runCli(root, ['--json']).status).toBe(0);

    const regression = fullRepo();
    const regressionManifest = fullManifest.replace(
      'covered: 2\n    total: 5',
      'covered: 4\n    total: 5'
    );
    writeFile(regression, 'openspec/coverage.yaml', regressionManifest);
    const refused = jsonResult(regression, ['--update-baseline']);
    expect(refused.status).not.toBe(0);
    expect(readFileSync(join(regression, 'openspec/coverage.yaml'), 'utf8')).toBe(
      regressionManifest
    );

    const belowMin = fullRepo();
    const belowManifest = fullManifest.replace('minimumPercent: 40', 'minimumPercent: 61');
    writeFile(belowMin, 'openspec/coverage.yaml', belowManifest);
    const minRefused = jsonResult(belowMin, ['--update-baseline']);
    expect(minRefused.status).not.toBe(0);
    expect(readFileSync(join(belowMin, 'openspec/coverage.yaml'), 'utf8')).toBe(belowManifest);
  });

  it('wires link-only verification and full CI coverage gates', () => {
    const verifyScript = readFileSync(join(ROOT, 'scripts/verify/verify.sh'), 'utf8');
    expect(verifyScript.indexOf('openspec validate --all --strict')).toBeLessThan(
      verifyScript.indexOf(
        'node --import "$TSX_LOADER" scripts/coverage/check-spec-coverage.ts --links-only'
      )
    );
    const packageJson = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(packageJson.scripts['check:scenarios']).toBe(
      'node --import tsx scripts/coverage/check-spec-coverage.ts'
    );
    expect(packageJson.scripts['check:scenarios:links']).toBe(
      'node --import tsx scripts/coverage/check-spec-coverage.ts --links-only'
    );
    expect(packageJson.scripts['update:scenario-baseline']).toBe(
      'node --import tsx scripts/coverage/check-spec-coverage.ts --update-baseline'
    );
    const workflow = readFileSync(join(ROOT, '.github/workflows/verify.yml'), 'utf8');
    expect(workflow.indexOf('npm run test:e2e')).toBeLessThan(
      workflow.indexOf('npm run check:scenarios')
    );
  });

  it('accepts explicit Vitest and Playwright report paths', () => {
    const root = fullRepo();
    const vitest = readFileSync(join(root, 'out/test-results/vitest.json'), 'utf8');
    const playwright = readFileSync(join(root, 'out/test-results/playwright.json'), 'utf8');
    writeFile(root, 'reports/vitest.json', vitest);
    writeFile(root, 'reports/playwright.json', playwright);
    rmSync(join(root, 'out/test-results'), { recursive: true, force: true });
    const result = jsonResult(root, [
      '--vitest-report',
      'reports/vitest.json',
      '--playwright-report',
      'reports/playwright.json'
    ]);
    expect(result.status).toBe(0);
    expect(result.data).toMatchObject({ passed: true, covered: 3, total: 5, diagnostics: [] });
  });

  it('handles help/usage errors and empty scenario catalogs', () => {
    const root = tempRepo();
    const help = runCli(root, ['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('--links-only');
    expect(runCli(root, ['--unknown']).status).toBe(2);
    expect(runCli(root, ['--manifest']).status).toBe(2);
    expect(runCli(root, ['--links-only', '--update-baseline']).status).toBe(2);

    const empty = tempRepo();
    mkdirSync(join(empty, 'openspec/specs'), { recursive: true });
    writeFile(
      empty,
      'openspec/coverage.yaml',
      `policy:\n  minimumPercent: 10\n  baseline:\n    covered: 0\n    total: 1\nscenarios: []\n`
    );
    const result = jsonResult(empty);
    expect(result.status).not.toBe(0);
    expect(result.data.diagnostics).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'no-scenarios' })])
    );
  });
});
