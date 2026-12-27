# Proposal

## Why

The note codec, strict CommonMark model, preview/link states, source decoration model, and syntax role model are prerequisites for the editor, Read view, links, tasks, search, and link rewriting. They must match the Rust behavior verified by golden fixtures.

## What Changes

- Implement pure note front-matter read/validate/serialize/tags/conflict classification with strict marker and managed-field rules.
- Implement strict CommonMark mdast parsing with baseline task lists and selectively gated table/math extensions, heading collection, link/task extraction, and offset-preserving data.
- Implement preview/link-state types, source decoration ranges, and syntax role tokenization over an explicit language allowlist.
- Add unit tests against golden fixtures and parser/rewrite edge cases.

No spec-level behavior changes (implements adapted specs).
