# Proposal

## Why

Link classification/activation, navigation history, byte-preserving link/images rewrites on page move/rename and asset rename, task extraction/completion, and location autocomplete are core notebook behaviors that must run identically across hosts.

## What Changes

- Implement unified link classification (available page/asset/external vs broken pending/missing/ignored/escaping/symlink/unsupported) with actions and presentation states, resolution helpers, and Back/Forward history with path remapping.
- Implement relative path computation and byte-preserving destination rewriting across notes for page/descendant/bundle moves and asset renames, preserving labels/titles and collecting per-note failures without aborting.
- Implement task extraction/aggregation/completion through atomic note saves and location target collection/suggestion/resolution using shared accent/case-tolerant normalization.
- Add unit tests covering classification, rewrites, tasks, history, and location ranking.

No spec-level behavior changes.
