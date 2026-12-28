/**
 * Resolves manifest evidence against normalized runner reports, computes
 * scenario coverage over every main-spec scenario, and evaluates exact
 * minimum-percentage and non-decreasing baseline policies.
 */

import { scenarioKey } from './scenarios.mjs';

function roundPercent(ratio) {
  return Math.round(ratio * 10000) / 100;
}

function percentOf(covered, total) {
  return total === 0 ? 0 : roundPercent(covered / total);
}

function tupleOutput(tuple) {
  return { spec: tuple.spec, requirement: tuple.requirement, scenario: tuple.scenario };
}

function sortTuples(tuples) {
  return [...tuples].sort((left, right) => {
    const a = `${left.spec}\u0000${left.requirement}\u0000${left.scenario}`;
    const b = `${right.spec}\u0000${right.requirement}\u0000${right.scenario}`;
    return a.localeCompare(b);
  });
}

/** Evaluate minimum and ratchet policies using exact integer comparisons. */
export function evaluatePolicy(result, policy) {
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
export function evaluateCoverage({ scenarios, manifest, reports }) {
  const diagnostics = [];
  const passing = new Set();
  const manualEvidence = new Set();
  const neededRunners = new Set();
  const availableRunners = new Set();

  for (const entry of manifest.scenarios) {
    for (const evidence of entry.evidence) {
      if (evidence.type === 'manual') manualEvidence.add(scenarioKey(entry));
      else neededRunners.add(evidence.runner);
    }
  }
  for (const runner of [...neededRunners].sort((a, b) => a.localeCompare(b))) {
    const report = reports[runner];
    if (!report || !report.ok) {
      const error = report?.error;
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
      const entries = reports[evidence.runner].entries;
      const matches = entries.filter(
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
      } else if (matches[0].status !== 'passed') {
        diagnostics.push({
          code: 'link-not-passed',
          runner: evidence.runner,
          file: evidence.file,
          title: evidence.title,
          status: matches[0].status,
          spec: entry.spec,
          requirement: entry.requirement,
          scenario: entry.scenario,
          message: `Linked ${evidence.runner} test did not pass (${matches[0].status}): ${evidence.file} :: ${evidence.title}`
        });
      } else {
        passing.add(key);
      }
    }
  }

  if (scenarios.length === 0) {
    diagnostics.push({ code: 'no-scenarios', message: 'No scenarios found in main specs' });
  }

  const bySpecMap = new Map();
  for (const tuple of scenarios) {
    if (!bySpecMap.has(tuple.spec))
      bySpecMap.set(tuple.spec, { spec: tuple.spec, covered: 0, total: 0 });
    const row = bySpecMap.get(tuple.spec);
    row.total += 1;
    if (passing.has(scenarioKey(tuple))) row.covered += 1;
  }
  const bySpec = [...bySpecMap.values()]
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
export function finalizeCoverage(coverage, policy) {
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
export function formatHumanReport(result) {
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
