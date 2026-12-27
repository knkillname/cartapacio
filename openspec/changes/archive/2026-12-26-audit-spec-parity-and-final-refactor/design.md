# Design

## Context

All OS-01..OS-43 changes are archived. The final audit walks 29 adapted specs and 863 scenarios, invokes real Electron packaging/installer flows in a dry run, runs the Electron app end-to-end, and checks remaining release-readiness requirements. The dry run exposed that release main-process chunks imported npm packages not copied into `resources/app`, and that Debian packages lacked `md5sums`/computed shlib dependencies.

## Decisions

- `electron.vite.config.ts` sets `build.externalizeDeps: false` and externalizes only Electron/Node built-ins for main; a packaging test builds and scans `out/main` import declarations to prevent bare npm imports from leaking into packaged resources.
- `scripts/build-deb.sh` adds `md5sums` over installed `etc`/`usr` files, computes `dpkg-shlibdeps` dependencies from the real ELF Electron launcher with declared runtime package merge (fixture stub binaries fall back safely), and requires `LICENSE` plus shipped locale directories before writing output. Packaging tests cover md5sum verification, arm64 metadata, and missing-input rejection.
- Parity page rows are machine-checked against each `openspec/specs/*/spec.md` requirement/scenario counts and referenced evidence file existence, ensuring the checklist cannot silently omit or misstate a spec; manual/platform gaps are recorded explicitly.
- Playwright config runs `tests/e2e/app.spec.ts` against a temporary fixture app/notebook with isolated XDG/HOME state, verifying sandboxed startup, rendered notebook page/table, Read/Edit controls, Preferences dialog, and absence of Node globals. `test:e2e` builds first; CI uses `xvfb-run -a`.
- Devcontainer/CI install Electron runtime libraries (including GTK3/ATK/cairo/cups/dbus/etc), install both `opencode` and `openspec`, expose `DISPLAY`/`WAYLAND_DISPLAY`/`XDG_RUNTIME_DIR` mounts, and request software rendering.
- Release checklist records actual local dry-run evidence and limitations instead of claiming host-only checks completed.

## Diagram

```mermaid
classDiagram
    class SpecParityAudit {
      +coverageRows()
      +manualLimitations()
      +validateCounts()
    }
    class PackagingHardening {
      +bundleMainRuntime()
      +generateMd5sums()
      +computeShlibsDepends()
    }
    class ElectronE2E {
      +launchFixture()
      +verifyShell()
      +verifyEditing()
    }
    SpecParityAudit --> PackagingHardening : explains fixes
    SpecParityAudit --> ElectronE2E : evidence
```

The audit matrix is the single parity source; packaging and E2E changes are focused fixes with regression tests; manual limitations stay explicit (SRP/DRY/KISS).

## Risks

- Bundling main dependencies could change worker/module resolution; release tests scan built imports and the real packaged binary launches under Xvfb against a fixture notebook.
- `dpkg-shlibdeps` can fail on stub fixture binaries or missing dpkg tooling; the script detects ELF binaries/command availability and falls back to declared runtime packages while real dry runs verify computed dependencies.
- Playwright actionability can stall on hidden/backgrounded Electron windows under Xvfb; E2E uses force activation for deterministic headless interaction while asserting visible DOM state/roles.
