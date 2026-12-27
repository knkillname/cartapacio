# Tasks

## 1. Note codec

- [x] 1.1 Implement `src/core/document/note.ts` with front-matter splitting, marker/managed validation, tags, serialization, draft creation, header inspection, and baseline conflict classification.
- [x] 1.2 Add note codec tests using golden fixtures (`home.md`, `rich-yaml.md`, malformed/plain notes) and empty-title/tags/conflict edge cases.

## 2. Markdown, preview, source, and syntax models

- [x] 2.1 Implement strict CommonMark parsing with selective task/table/math gating, heading/link/task extraction, and link-state/preview types.
- [x] 2.2 Implement source decoration ranges and syntax role tokenization with language allowlist and byte-preserving spans.
- [x] 2.3 Add unit tests for strict CommonMark, CamelCase/bare URL plain text, gated tables/math, code-not-math, headings/tasks, source ranges, and syntax text preservation.

## 3. Documentation update

- [x] 3.1 Record the implemented core document model in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs links.

## 4. Refactor

- [x] 4.1 Remove duplicated AST traversal helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
