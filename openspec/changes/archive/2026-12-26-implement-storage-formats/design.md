# Design

## Context

Linux Electron must preserve exact XDG locations/formats for existing users. Non-Linux hosts map the same formats into platform roots. File I/O and atomic writes remain adapter responsibilities; core owns byte/text formats.

## Decisions

- Percent-encode bytes outside `[A-Za-z0-9/._~-]`, uppercase hex; decode rejects truncated/non-hex escapes.
- Preferences serialize `version=2`, `color-theme`, then sorted feature keys; malformed files fall back to defaults; v1 migration maps `idle-classic` → `idle-new` and `colorblind-safe`/missing theme → `automatic`.
- State v2 stores last notebook, width/height (320..16384), maximized, `toc_open`, repeated `recent=root|lastPage`; limit 8 newest first; v1 seeds one recent entry.
- Recovery snapshots use two seeded FNV-1a 64-bit hashes of `root\0relative`, textual header + exact title/body bytes. Trash metadata uses ordered `key=percentEncoded` lines plus repeated `dir=`/`file=` lines and exact payload bytes.

## Diagram

```mermaid
classDiagram
    class Codec {
      +encodeBytes()
      +decodeBytes()
      +fnv1a64()
    }
    class PreferencesFormat {
      +parsePreferences()
      +serializePreferences()
    }
    class StateFormat {
      +parseState()
      +serializeState()
    }
    class RecoveryFormat {
      +serializeSnapshot()
      +parseSnapshot()
    }
    class TrashFormat {
      +serializeTrashMeta()
      +parseTrashMeta()
    }
    PreferencesFormat --> Codec
    StateFormat --> Codec
    RecoveryFormat --> Codec
    TrashFormat --> Codec
```

All storage formats share one pure codec and immutable parsers, keeping platform adapters thin and testable (DRY/SRP/KISS).

## Risks

- Non-UTF-8 Unix filenames: Node adapter must encode raw Buffer bytes into the codec rather than lossy JS strings; documented for OS-18.
- Timestamp validation allows RFC 3339 offsets; strict enough for managed formats.
