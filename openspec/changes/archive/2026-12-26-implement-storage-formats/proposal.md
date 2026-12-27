# Proposal

## Why

App preferences, window/recent state, recovery snapshots, and persistent trash have versioned on-disk formats from the Linux reference implementation. The core must serialize/parse/migrate them purely so platform storage adapters can keep XDG compatibility on Linux and portable roots elsewhere.

## What Changes

- Implement pure percent-encoded path/byte codec with stable FNV-1a snapshot keys.
- Implement version-2 preferences parsing/serialization with version-1 migration and theme aliases, and version-2 state parsing/serialization with version-1 migration, recent limit, and path pruning helpers.
- Implement recovery snapshot v1 encoding/decoding and trash metadata v1 encoding/decoding/restore planning.
- Add tests against committed golden fixtures.

No spec-level behavior changes.
