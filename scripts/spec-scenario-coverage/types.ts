/**
 * Shared strict TypeScript models for the spec scenario coverage tooling.
 * Centralizes scenario identities, manifest evidence, runner report shapes,
 * diagnostics, and finalized coverage results so the CLI and library modules
 * exchange typed data without `any`.
 */

/** Exact identity of one OpenSpec scenario. */
export interface ScenarioTuple {
  spec: string;
  requirement: string;
  scenario: string;
}

/** Supported automated test runners in the coverage manifest. */
export type Runner = 'vitest' | 'playwright';

/** Automated test evidence linking a scenario to one exact test title. */
export interface TestEvidence {
  type: 'test';
  runner: Runner;
  file: string;
  title: string;
}

/** Manual verification evidence linking a scenario to a document heading. */
export interface ManualEvidence {
  type: 'manual';
  document: string;
  section: string;
}

/** Evidence entry attached to one manifest scenario. */
export type Evidence = TestEvidence | ManualEvidence;

/** Manifest scenario entry with its validated evidence links. */
export interface ManifestScenario extends ScenarioTuple {
  evidence: Evidence[];
}

/** Validated minimum-percentage and non-decreasing baseline policy. */
export interface CoveragePolicy {
  minimumPercent: number;
  minimumBasisPoints: number;
  baseline: {
    covered: number;
    total: number;
  };
}

/** Coverage manifest after validation; policy is null only when invalid. */
export interface CoverageManifest {
  policy: CoveragePolicy | null;
  scenarios: ManifestScenario[];
}

/** One normalized test result parsed from a runner report. */
export interface TestResultEntry {
  runner: Runner;
  file: string;
  title: string;
  status: string;
}

/** Structured runner report loading/parsing error. */
export interface ReportError {
  code: string;
  runner: Runner;
  path: string;
  message: string;
}

/** Normalized runner report result. */
export type RunnerReport =
  { ok: true; entries: TestResultEntry[] } | { ok: false; error: ReportError };

/** Loaded runner reports keyed by runner name. */
export type RunnerReports = Partial<Record<Runner, RunnerReport>>;

/** Diagnostic emitted by scenario extraction, manifest validation, or coverage evaluation. */
export interface CoverageDiagnostic {
  code: string;
  message: string;
  runner?: string | undefined;
  path?: string | undefined;
  file?: string | undefined;
  title?: string | undefined;
  status?: string | undefined;
  spec?: string | undefined;
  requirement?: string | undefined;
  scenario?: string | undefined;
  context?: string | undefined;
}

/** Per-spec coverage summary row. */
export interface SpecCoverageRow {
  spec: string;
  covered: number;
  total: number;
  coveragePercent: number;
}

/** Intermediate coverage calculation before policy finalization. */
export interface CoverageEvaluation {
  covered: number;
  total: number;
  coveragePercent: number;
  bySpec: SpecCoverageRow[];
  uncovered: ScenarioTuple[];
  manualOnly: ScenarioTuple[];
  diagnostics: CoverageDiagnostic[];
}

/** Policy evaluation details included in the finalized result. */
export interface PolicyEvaluation {
  thresholdPassed: boolean;
  baselinePassed: boolean;
  minimumPercent: number;
  baseline: {
    covered: number;
    total: number;
    percent: number;
  };
}

/** Final coverage result emitted by JSON and human reports. */
export interface FinalizedCoverage {
  passed: boolean;
  covered: number;
  total: number;
  coveragePercent: number;
  minimumPercent: number;
  baseline: {
    covered: number;
    total: number;
    percent: number;
  };
  thresholdPassed: boolean;
  baselinePassed: boolean;
  bySpec: SpecCoverageRow[];
  uncovered: ScenarioTuple[];
  manualOnly: ScenarioTuple[];
  diagnostics: CoverageDiagnostic[];
}

/** Scenario extraction result including diagnostics. */
export interface ScenarioExtraction {
  scenarios: ScenarioTuple[];
  errors: CoverageDiagnostic[];
}
