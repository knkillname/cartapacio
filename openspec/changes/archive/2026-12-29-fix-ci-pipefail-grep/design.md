# Design

## Context

`grep -q` exits immediately on first match. When it is upstream of a large producer (`tar -tzf`, `rpm -qpl`, `unzip -l`, `dpkg-deb --contents`) inside a `set -o pipefail` shell, the producer receives SIGPIPE and exits non-zero even though the match succeeded. Linux CI failed on `tar -tzf ... | grep -qx`, and release validation had the same latent pattern.

## Decisions

- Keep fixed-string matching with `grep -F`/`grep -Fx` (or `grep -E` for the md5sums anchored regex) but read the entire producer stream by omitting `-q` and redirecting stdout to `/dev/null`.
- Apply to all package/archive validation pipes in both verify and release workflows.
- Remove the `set -euo pipefail` → `set -eu` workaround in the release validation test so CI scripts are exercised exactly as written.

```mermaid
flowchart LR
  Producer[tar / rpm / unzip / dpkg-deb] -->|full stream| Grep[grep -F / -Fx > /dev/null]
  Grep -->|exit 0/1| Gate[pipefail-safe validation]
  Mode[No grep -q early exit] -.-> Grep
```

KISS: use ordinary grep without early exit and redirect output; DRY: same safe pattern across both workflows and tested through the real script.

## Risks / Trade-offs

- [Reading full package listings is slightly slower] → Listings are modest and correctness under pipefail matters more; validation remains sub-second relative to package build.
- [Patterns previously relying on regex must stay correct] → Fixed strings use `-F`, md5sums keeps `-E`; failed-match behavior still exits non-zero.
