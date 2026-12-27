# Proposal

## Why

The isomorphic core needs shared foundational types, validated notebook-relative paths, explicit platform port interfaces, and an adapter contract test harness before any domain module or host adapter can be implemented consistently.

## What Changes

- Add `src/core/model` with branded `RelPath`/`WorkspaceId`, DTOs, error/problem unions, capability flags, baselines, and path helpers with no Node/Electron/DOM imports.
- Add `src/core/ports` interfaces for storage, watcher, appearance, opener, dialogs, jobs, and platform paths.
- Add application-layer scaffold and a reusable adapter contract test harness with an in-memory test storage adapter.
- Export the public core API from `src/core/index.ts`.

No spec-level behavior changes.
