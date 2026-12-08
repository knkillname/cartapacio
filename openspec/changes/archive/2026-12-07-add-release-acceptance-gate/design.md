# Design

## Context

See `proposal.md`. Changes 37–43 already added keyboard, adaptive, theme,
writing, icon, identity, packaging, end-to-end, and performance coverage. Change
44 audits those results, records the remaining manual checks, and signs off the
release build.

## Decisions

### 1. One checklist with evidence

`docs/release-checklist.md` follows the masterplan's HIG gate and the design
brief. Every item is checked with a command, a test name, or a waiver reason.
The checklist records the date, signer, version, package checksum, full-suite
result, audit subset, performance measurements, and validation commands.

### 2. Explicit waivers instead of silent gaps

Screen-reader and on-screen-keyboard passes need hardware and a human tester
that are not available here. They are explicitly waived with the automated
accessible-name/focus coverage cited as partial evidence. No item is left
unchecked without a reason.

### 3. Release notes with a security model

`docs/release-notes-0.1.0.md` lists the feature set, installation command,
preview security model, and known limitations. The security section states that
JavaScript is disabled, the CSP blocks remote resources, raw HTML is rendered
without script execution, and newer-schema pages are read-only.

### 4. Documentation contract tests

`tests/unit/test_release_docs.py` asserts that both documents exist, name the
current version, contain the required sections, and leave no open `- [ ]`
checklist item. It also asserts that the security terms remain present so a
future edit cannot quietly drop them.

## Risks / Trade-offs

- **Manual checks** → Screen reader and OSK are waived with reasons; all other
  checks are automated or command-verified.
- **Checklist drift** → Documentation tests fail if a new open item or missing
  section is introduced.
- **Package checksum** → The checksum is recorded for the signed-off binary;
  rebuilding changes it and requires a new sign-off entry.
