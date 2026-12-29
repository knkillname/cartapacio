/**
 * Resolves manifest evidence against normalized runner reports, computes
 * scenario coverage over every main-spec scenario, and evaluates exact
 * minimum-percentage and non-decreasing baseline policies.
 */

import { scenarioKey } from './scenarios.ts';
import type {
  CoverageDiagnostic,
  CoverageEvaluation,
  CoverageManifest,
  CoveragePolicy,
  FinalizedCoverage,
  ManifestScenario,
  PolicyEvaluation,
  Runner,
  RunnerReports,
  ScenarioTuple,
  SpecCoverageRow,
  TestResultEntry
} from './types.ts';

function roundPercent(ratio: number): number {
  return Math.round(ratio * 10000) / 100;
}

function percentOf(covered: number, total: number): number {
  return total === 0 ? 0 : roundPercent(covered / total);
}

function tupleOutput(tuple: ScenarioTuple): ScenarioTuple {
  return { spec: tuple.spec, requirement: tuple.requirement, scenario: tuple.scenario };
}

function sortTuples(tuples: readonly ScenarioTuple[]): ScenarioTuple[] {
  return [...tuples].sort((left, right) => {
    const a = `${left.spec}\u0000${left.requirement}\u0000${left.scenario}`;
    const b = `${right.spec}\u0000${right.requirement}\u0000${right.scenario}`;
    return a.localeCompare(b);
  });
}

/** Evaluate minimum and ratchet policies using exact integer comparisons. */
export function evaluatePolicy(
  result: Pick<CoverageEvaluation, 'covered' | 'total'>,
  policy: CoveragePolicy
): PolicyEvaluation {
  const thresholdPassed =
    result.total > 0 && result.covered * 10000 >= policy.minimumBasisPoints * result.total;
  const baselinePassed =
    result.total > 0 &&
    result.covered * policy.baseline.total >= policy.baseline.covered * result.total;
  return {
    thresholdPassed,
    baselinePassed,
    minimumPercent: policy.minimumPercent,
    baseline: {
      covered: policy.baseline.covered,
      total: policy.baseline.total,
      percent: percentOf(policy.baseline.covered, policy.baseline.total)
    }
  };
}

/**
 * Calculate coverage for all supplied scenarios using manifest evidence and
 * normalized runner reports. `reports[runner]` is either `{ ok: true, entries }`
 * or `{ ok: false, error }`.
 */
export function evaluateCoverage({
  scenarios,
  manifest,
  reports
}: {
  scenarios: readonly ScenarioTuple[];
  manifest: Pick<CoverageManifest, 'scenarios'>;
  reports: RunnerReports;
}): CoverageEvaluation {
  const diagnostics: CoverageDiagnostic[] = [];
  const passing = new Set<string>();
  const manualEvidence = new Set<string>();
  const neededRunners = new Set<Runner>();
  const availableRunners = new Set<Runner>();

  for (const entry of manifest.scenarios) {
    for (const evidence of entry.evidence) {
      if (evidence.type === 'manual') manualEvidence.add(scenarioKey(entry));
      else neededRunners.add(evidence.runner);
    }
  }
  for (const runner of [...neededRunners].sort((a, b) => a.localeCompare(b))) {
    const report = reports[runner];
    if (!report || !report.ok) {
      const error = report && !report.ok ? report.error : undefined;
      diagnostics.push({
        code: error?.code ?? 'missing-runner-report',
        runner,
        path: error?.path,
        message: error?.message ?? `${runner} report is required for scenario coverage`
      });
      continue;
    }
    availableRunners.add(runner);
  }

  for (const entry of manifest.scenarios) {
    const key = scenarioKey(entry);
    for (const evidence of entry.evidence) {
      if (evidence.type !== 'test' || !availableRunners.has(evidence.runner)) continue;
      const report = reports[evidence.runner];
      if (!report?.ok) continue;
      const matches: TestResultEntry[] = report.entries.filter(
        (result) => result.file === evidence.file && result.title === evidence.title
      );
      if (matches.length === 0) {
        diagnostics.push({
          code: 'link-unmatched',
          runner: evidence.runner,
          file: evidence.file,
          title: evidence.title,
          spec: entry.spec,
          requirement: entry.requirement,
          scenario: entry.scenario,
          message: `No ${evidence.runner} test found for ${evidence.file} :: ${evidence.title}`
        });
      } else if (matches.length > 1) {
        diagnostics.push({
          code: 'link-ambiguous',
          runner: evidence.runner,
          file: evidence.file,
          title: evidence.title,
          spec: entry.spec,
          requirement: entry.requirement,
          scenario: entry.scenario,
          message: `Multiple ${evidence.runner} tests match ${evidence.file} :: ${evidence.title}`
        });
      } else if (matches[0]?.status !== 'passed') {
        diagnostics.push({
          code: 'link-not-passed',
          runner: evidence.runner,
          file: evidence.file,
          title: evidence.title,
          status: matches[0]?.status,
          spec: entry.spec,
          requirement: entry.requirement,
          scenario: entry.scenario,
          message: `Linked ${evidence.runner} test did not pass (${matches[0]?.status}): ${evidence.file} :: ${evidence.title}`
        });
      } else {
        passing.add(key);
      }
    }
  }

  if (scenarios.length === 0) {
    diagnostics.push({ code: 'no-scenarios', message: 'No scenarios found in main specs' });
  }

  const bySpecMap = new Map<string, { spec: string; covered: number; total: number }>();
  for (const tuple of scenarios) {
    let row = bySpecMap.get(tuple.spec);
    if (!row) {
      row = { spec: tuple.spec, covered: 0, total: 0 };
      bySpecMap.set(tuple.spec, row);
    }
    row.total += 1;
    if (passing.has(scenarioKey(tuple))) row.covered += 1;
  }
  const bySpec: SpecCoverageRow[] = [...bySpecMap.values()]
    .sort((a, b) => a.spec.localeCompare(b.spec))
    .map((row) => ({ ...row, coveragePercent: percentOf(row.covered, row.total) }));
  const covered = bySpec.reduce((sum, row) => sum + row.covered, 0);
  const total = bySpec.reduce((sum, row) => sum + row.total, 0);
  const uncovered = sortTuples(scenarios.filter((tuple) => !passing.has(scenarioKey(tuple))));
  const manualOnly = sortTuples(
    scenarios.filter(
      (tuple) => manualEvidence.has(scenarioKey(tuple)) && !passing.has(scenarioKey(tuple))
    )
  );

  return {
    covered,
    total,
    coveragePercent: percentOf(covered, total),
    bySpec,
    uncovered,
    manualOnly,
    diagnostics
  };
}

/** Combine coverage, diagnostics, and policy into the final result object. */
export function finalizeCoverage(
  coverage: CoverageEvaluation,
  policy: CoveragePolicy
): FinalizedCoverage {
  const policyResult = evaluatePolicy(coverage, policy);
  const diagnostics = coverage.diagnostics;
  return {
    passed: diagnostics.length === 0 && policyResult.thresholdPassed && policyResult.baselinePassed,
    covered: coverage.covered,
    total: coverage.total,
    coveragePercent: coverage.coveragePercent,
    minimumPercent: policyResult.minimumPercent,
    baseline: policyResult.baseline,
    thresholdPassed: policyResult.thresholdPassed,
    baselinePassed: policyResult.baselinePassed,
    bySpec: coverage.bySpec,
    uncovered: coverage.uncovered.map(tupleOutput),
    manualOnly: coverage.manualOnly.map(tupleOutput),
    diagnostics
  };
}

/** Build deterministic human-readable coverage output. */
export function formatHumanReport(result: FinalizedCoverage): string {
  const lines = [
    `Scenario coverage: ${result.covered}/${result.total} (${result.coveragePercent.toFixed(2)}%)`,
    `Minimum: ${result.minimumPercent.toFixed(2)}% ${result.thresholdPassed ? 'PASS' : 'FAIL'}`,
    `Baseline: ${result.baseline.percent.toFixed(2)}% ${result.baselinePassed ? 'PASS' : 'FAIL'}`,
    `Manual-only: ${result.manualOnly.length}`,
    `Uncovered: ${result.uncovered.length}`,
    'By spec:'
  ];
  for (const row of result.bySpec) {
    lines.push(`  ${row.spec} ${row.covered}/${row.total} (${row.coveragePercent.toFixed(2)}%)`);
  }
  if (result.diagnostics.length > 0) {
    lines.push('Diagnostics:');
    for (const item of result.diagnostics) lines.push(`  [${item.code}] ${item.message}`);
  }
  if (result.uncovered.length > 0) {
    lines.push('Uncovered scenarios:');
    for (const tuple of result.uncovered) {
      lines.push(`  ${tuple.spec} / ${tuple.requirement} / ${tuple.scenario}`);
    }
  }
  lines.push(result.passed ? 'Scenario coverage PASS' : 'Scenario coverage FAIL');
  return `${lines.join('\n')}\n`;
}

/** Re-export shared manifest scenario type for consumers of coverage helpers. */
export type { ManifestScenario };
