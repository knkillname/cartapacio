# Design

## Context

On `windows-2025`, `choco install gettext` deployed `msgfmt.exe` to `C:\Program Files\gettext-iconv\` and updated PATH for future shells. The release workflow's subsequent PowerShell step checked `Get-Command msgfmt.exe` and then only recursed under `C:\ProgramData\chocolatey`, so it failed before catalog validation. The Verify workflow already handles the installer layout with explicit Program Files fallback roots.

## Decisions

- Copy the same discovery order from `verify.yml` into `release.yml`: existing PATH, `C:\Program Files\gettext-iconv`, `C:\Program Files (x86)\gettext-iconv`, then Chocolatey. Add the resolved directory to `GITHUB_PATH` for later steps.
- Add a static workflow contract assertion so the release job cannot regress to the narrow Chocolatey-only search.
- Keep the changelog free of this internal CI fix; it is not a user-facing change relative to `v0.3.0`.

```mermaid
flowchart LR
  Choco[choco install gettext] --> Lookup{msgfmt on PATH?}
  Lookup -->|yes| PathAdd[Add directory to GITHUB_PATH]
  Lookup -->|no| Roots[gettext-iconv Program Files + Chocolatey]
  Roots --> PathAdd
  PathAdd --> Check[Validate translation catalogs]
```

KISS: reuse the working Verify logic instead of introducing a shared action or script for two workflow steps. DRY: one documented search order across both workflows, enforced by tests.

## Risks / Trade-offs

- [Workflow logic is duplicated between verify and release YAML] → The contract tests cover both workflows; a future shared composite action can remove duplication if more jobs need it.
