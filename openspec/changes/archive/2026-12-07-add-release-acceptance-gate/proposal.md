# Proposal

## Why

Change 44 is the final release gate. The release needs one place that records
the HIG, accessibility, adaptive, feedback, dialog, menu, writing, icon, and
packaging checks, states every waiver with a reason, and points to the verified
`.deb`. Without that record the release is only assumed to be complete.

## What Changes

- Add a release acceptance checklist covering the HIG gate from the masterplan.
- Add release notes for version `0.1.0`, including the preview/WebKit security
  model and known limitations.
- Record the audited test commands, measured performance, package checksum,
  and explicit waivers.
- Add documentation tests that keep the checklist, release notes, version, and
  security language aligned.
- Link the release documents from the README.

## Capabilities

### New Capabilities

- `release-readiness`: The checked, waived, and documented evidence required to
  sign off a Cartapacio release.

### Modified Capabilities

None.

## Impact

- `docs/release-checklist.md`: the acceptance gate and sign-off.
- `docs/release-notes-0.1.0.md`: release notes, security model, limitations.
- `tests/unit/test_release_docs.py`: documentation contract tests.
- `README.md`: release documentation links.
- `dist/cartapacio_0.1.0_all.deb`: the build under sign-off.
