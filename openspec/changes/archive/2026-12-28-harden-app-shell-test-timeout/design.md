# Design

## Context

`tests/docs-scenarios-app-shell.test.ts` builds a Debian stage around the current Node executable and invokes `scripts/build-deb.sh`, which runs `dpkg-shlibdeps -O ... --ignore-missing-info`. On the hosted Ubuntu 26.04 runner this integration test exceeded Vitest's default 30-second timeout while other heavy suites were running in parallel.

## Goals / Non-Goals

**Goals:**

- Prevent transient CI timeout failures for the slow dependency-inspection integration test while preserving its assertions.
- Keep the local test run fast and deterministic.

**Non-Goals:**

- Changing packaging behavior, dependency computation, or production scripts.
- Changing global Vitest timeouts or unrelated tests.

## Decisions

- Pass an explicit `120000` millisecond timeout as the third argument to the `it(...)` call for the `dpkg-shlibdeps` scenario.
- Leave the default Vitest `testTimeout` unchanged so unrelated tests still fail promptly.

```mermaid
flowchart LR
  Test["app-shell shlibdeps test"] -->|"explicit 120s timeout"| BuildDeb["build-deb.sh"]
  BuildDeb --> Shlibs["dpkg-shlibdeps"]
```

This follows **KISS** by adjusting only the slow test's timeout and **SOLID** by keeping the test focused on the existing packaging contract.

## Risks / Trade-offs

- [A genuinely hung packaging step would take longer to fail] -> The timeout applies only to this integration test, and CI still reports a bounded failure.
