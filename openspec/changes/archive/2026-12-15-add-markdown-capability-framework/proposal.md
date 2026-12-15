# Proposal

## Why

Cartapacio currently hardcodes its Markdown pipeline: `src/markdown.rs` enables CommonMark plus task lists directly, `src/preview.rs` produces flat text runs, and the GTK Read view renders them without an extension seam or preferences. Adding optional capabilities such as a table of contents, LaTeX formulas, Mermaid diagrams, or page metadata requires coordinated changes to parsing, rendering, menus, persistence, and accessibility. A compile-time capability registry gives in-repository contributors one small contract to extend, automatically generated enable/disable controls, and a first built-in Table of Contents capability that proves the seam end to end. Dynamic library loading is intentionally excluded because Rust has no stable plugin ABI and the crate forbids unsafe code.

## What Changes

- Add a UI-independent `capabilities` module containing a static compile-time registry, stable capability identifiers, descriptors (label, description, default state, availability), a resolved `FeatureSet`, and declarative contribution types for parser/model additions, preview extension elements, and Read-view page extras.
- Extend the Markdown parsing and preview pipeline to accept enabled capabilities while preserving the existing strict CommonMark baseline when all capabilities are disabled, and record heading anchors in rendered previews so page extras can navigate to headings.
- Add app-wide preference persistence under `$XDG_CONFIG_HOME/cartapacio/preferences.conf` (falling back to `$HOME/.config/cartapacio/preferences.conf`) using versioned `key=value` entries, atomic writes, safe defaults, and ignored unknown capability identifiers; never write settings inside notebooks.
- Add a `Preferences` item to the Main Menu that opens a modal libadwaita preferences dialog generated from registry descriptors, with one accessible switch row per capability, descriptions, and availability reasons; toggling a capability applies immediately to the open Read view and persists the change.
- Add the first built-in capability, `toc`, disabled by default: a collapsible Contents section above the Read view body listing document headings, indented by heading level, with keyboard- and pointer-activatable entries that scroll the Read view to the corresponding heading.
- Establish graceful disabled and unsupported fallbacks so capability-controlled Markdown never changes note files and disabled features leave source syntax visible as ordinary Markdown text.
- Document the capability authoring workflow so a contributor can add a capability with one module, one registry entry, and unit tests for its UI-independent contribution.

## Capabilities

### New Capabilities

- `markdown-capabilities`: Compile-time capability registry, descriptors, preferences toggles and XDG persistence, declarative Read-view contribution contract, and fallback/validation rules for opt-in Markdown capabilities.
- `page-toc`: Toggleable Read-view table of contents generated from document headings with heading navigation, visibility rules, and keyboard and accessibility behavior.

### Modified Capabilities

- `notebook-interface`: The Main Menu adds `Preferences`, which opens the capability preferences dialog.
- `markdown-notes`: Clarifies that strict CommonMark parsing remains the baseline when no capabilities are enabled, while enabled registered capabilities may extend parsed document structures without changing the on-disk note format.
- `note-editor`: Clarifies that Read view renders enabled Read-view capability contributions alongside the strict Markdown baseline and that Edit view always shows raw Markdown source.

## Impact

- Adds core modules under `src/capabilities/` and preferences persistence in `src/preferences.rs`, exposed through `src/lib.rs`, with unit tests and rustdoc coverage.
- Extends `src/markdown.rs` and `src/preview.rs` with feature-aware entry points, heading anchors, declarative extension data, and disabled-fallback behavior while preserving existing APIs used by links, tasks, and tests.
- Adds `src/app/preferences.rs` and updates `src/app.rs`, `src/app/preview_view.rs`, and Read view construction to generate preference rows from the registry, render page extras, and re-render on toggle changes.
- Updates `README.md` for capability preferences and the contributor workflow; updates `AGENTS.md` if architecture conventions need the new module seam documented.
- Adds no new third-party dependencies; uses existing GTK4, libadwaita, and serde-free key/value persistence consistent with `src/state.rs`.
- Default configuration renders existing pages exactly as strict CommonMark plus task lists, and no notebook files or front matter are modified.

## Design Principles

### SOLID: each capability owns its behavior behind one contract

```mermaid
flowchart TD
    Registry[Capability registry] --> Descriptor[Descriptor and FeatureSet]
    Registry --> Toc[TOC capability]
    Registry --> Future[Future capabilities]
    Toc --> Extras[Page extra contribution]
    Future --> Parser[Parser/model contribution]
    Future --> Preview[Preview element contribution]
    App[GTK Read view] --> GenericExtras[Generic page-extra renderer]
    App --> GenericPreview[Generic preview element renderer]
    Extras --> GenericExtras
    Preview --> GenericPreview
```

Each capability describes its own identifier, metadata, and declarative results. The app renders standard result types, so adding a capability does not require editing unrelated UI code, and disabling it leaves the core pipeline untouched.

### DRY: one descriptor drives toggles, persistence, and metadata

```mermaid
flowchart LR
    Capability[Capability module] --> Descriptor[CapabilityDescriptor]
    Descriptor --> Registry[Static registry]
    Registry --> Preferences[Generated preference rows]
    Registry --> FeatureSet[Loaded FeatureSet]
    FeatureSet --> Parse[Parser and renderer]
    Preferences --> Store[Preference store]
    Store --> FeatureSet
    Registry --> Tests[Registry validation tests]
```

Labels, descriptions, defaults, identifiers, and availability come from a single descriptor. The preferences dialog, persistence validation, and default resolution all read the same registry instead of maintaining parallel capability lists.

### KISS: compile-time registration with no runtime loading

```mermaid
flowchart TB
    Module[New capability module] --> Entry[One registry entry]
    Entry --> Build[Compile-time static list]
    Build --> Toggle[Generated switch row]
    Build --> Render[Enabled contributions]
    Toggle --> Store[Atomic preferences file]
    Store --> Render
```

Contributors register a capability by adding a module and one static entry; no dynamic loader, plugin manifest, ABI boundary, or scripting runtime is involved. Preferences live in a small versioned key/value file matching the existing state-file approach.
