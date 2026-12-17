---
mime: application/x-cartapacio-note
title: API Documentation
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-17T12:00:00+00:00
tags:
  - documentation
  - development
---

# API Documentation

Cartapacio documents its Rust code with rustdoc comments in the source files. Build private-item API documentation and open it in a browser with:

```bash
cargo doc --no-deps --document-private-items --open
```

Run the warning-free documentation check—catching broken intra-doc links and rustdoc warnings—as part of verification:

```bash
RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items
```

Documentation examples in core modules run as doctests through `cargo test` (or `cargo test --doc` to run only doctests).

See also: [Verification](verification.md) and [OpenSpec Workflow](openspec-workflow.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
