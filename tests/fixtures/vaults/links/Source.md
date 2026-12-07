---
content-type: text/vnd.cartapacio.page+markdown
schema-version: 1
created: "2026-01-01T00:00:00Z"
---

# Source

Inline links: [Target](Target.md), [Fragment](Target.md#section),
[Titled](Target.md "Target title"), and [External](https://example.com).

Image: ![Picture](assets/pic.png)

Reference links: [Reference][target] and [Collapsed][].

[target]: Target.md "Target title"
[collapsed]: Nested/Child.md

Raw HTML: <a href="Target.md">Raw link</a> and
<img src="assets/pic.png" alt="Raw image">.

Broken link: [Missing](Missing.md).

Code span: `[Hidden](Hidden.md)`.

```text
[Fenced](Hidden.md)
```
