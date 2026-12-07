---
content-type: text/vnd.cartapacio.page+markdown
schema-version: 1
created: "2026-01-01T00:00:00Z"
---

# Source

Inline links: [Target](Renamed.md), [Fragment](Renamed.md#section),
[Titled](Renamed.md "Target title"), and [External](https://example.com).

Image: ![Picture](assets/new.png)

Reference links: [Reference][target] and [Collapsed][].

[target]: Renamed.md "Target title"
[collapsed]: Nested/Child.md

Raw HTML: <a href="Target.md">Raw link</a> and
<img src="assets/pic.png" alt="Raw image">.

Broken link: [Missing](Missing.md).

Code span: `[Hidden](Hidden.md)`.

```text
[Fenced](Hidden.md)
```
