# Tasks

## 1. Read view, links, images, and history

- [x] 1.1 Implement MarkdownNode/ReadView rendering with task markers, syntax roles, safe images via asset protocol, link presentation/activation wiring, non-italic emphasis, and read typography styles; add component tests.
- [x] 1.2 Extend notebook store with link classification/activation, history Back/Forward + shortcuts, draft opening from links, and service last-page touch; add store tests and update CSP for asset protocol.

## 2. Documentation update

- [x] 2.1 Record Read view/links/history implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Simplify Markdown rendering/link helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
