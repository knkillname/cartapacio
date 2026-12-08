# Tasks

## 1. Release documents

- [x] 1.1 Add `docs/release-checklist.md` with the full HIG/release gate,
  evidence, waivers, package checksum, and sign-off.
- [x] 1.2 Add `docs/release-notes-0.1.0.md` with features, installation,
  security model, and known limitations.
- [x] 1.3 Link the documents from the README.

## 2. Verification

- [x] 2.1 Run the accessibility, adaptive, theme, menu, writing, identity, and
  metadata audit subset.
- [x] 2.2 Run `hatch check`, `hatch test --cover`, `hatch run ci`, and
  `hatch run perf`.
- [x] 2.3 Rebuild and validate the `.deb`; record its checksum.
- [x] 2.4 Add `tests/unit/test_release_docs.py` for version, sections, security
  terms, and no open checklist items.

## Workflow follow-up

- [x] Archive the change.
