# Design

## Context

Cartapacio resolves shell plugin activation from static `SHELL_PLUGINS` descriptors in the isomorphic core. `defaultRequestedPreferences()` copies each descriptor's `defaultEnabled` flag, so changing descriptor defaults affects fresh profiles, missing/malformed preference fallback, and Notebook Settings effective states without adding a parallel settings path. Stored preferences remain explicit user state, and notebook `[plugins]` overrides still win for the active notebook.

## Goals / Non-Goals

**Goals:**

- Make `tasks-explorer` default to disabled and `productivity` default to enabled with a single registry change.
- Prove the descriptor defaults and resolved default plugin sets in unit/component tests.
- Keep the Tasks plugin's header/view behavior, baseline Markdown task-list rendering, Productivity setup flow, notebook overrides, and persisted preference semantics unchanged.
- Keep specs, coverage manifest, and documentation consistent with the new defaults.

**Non-Goals:**

- Removing Tasks Explorer or deleting its code/tests.
- Automatically migrating existing user preference files that explicitly store old values.
- Creating productivity notes or layouts automatically when the plugin defaults on.
- Changing task-list Markdown parsing or MCP tool availability.

## Decisions

### Registry defaults as the single source of truth

Change `defaultEnabled` in `src/core/features/registry.ts`: `false` for `tasks-explorer`, `true` for `productivity`. Existing preference loading already seeds unknown/missing keys from `defaultRequestedPreferences()`, so no new migration or settings code is needed. Explicit stored keys and `[plugins]` overrides continue to take precedence, matching the existing persisted-preference contract.

Alternative considered: special-casing defaults in the renderer or host. Rejected because it would create divergent defaults between core resolution, Notebook Settings rows, tests, and MCP headless snapshots.

### Scenario and manifest alignment

Update the delta specs and main spec purpose, then update the scenario names linked in `openspec/coverage.yaml` (`Tasks explorer is disabled by default`, `Registered and enabled by default`, and `Productivity plugin is registered enabled`) and their evidence titles. Coverage counts stay unchanged at 966/970.

### Test strategy

Keep the existing registry/config test as the primary contract check and strengthen it to resolve default plugin sets (`journal` and `productivity` active; `tasks-explorer` and `breadcrumbs` inactive). Update the Productivity registration assertion and add a focused Notebook Settings component check that the rendered default rows show Tasks Explorer off and Productivity on. E2E fixtures that specifically exercise the Tasks view opt into `tasks-explorer` explicitly.

### Diagram

```mermaid
classDiagram
  class ShellPluginDescriptor {
    +id: string
    +defaultEnabled: boolean
    +scope: "notebook" | "global"
  }
  class PluginRegistry {
    +SHELL_PLUGINS
    +pluginDescriptorFor(id)
  }
  class RequestedPreferences {
    +values: Record<string, boolean>
  }
  class DefaultResolver {
    +defaultRequestedPreferences()
    +resolvePlugins(requested)
  }
  class NotebookSettings {
    +activePlugins
  }
  class DocumentationAndSpecs {
    +deltaSpecs
    +coverageManifest
    +userGuide
  }

  ShellPluginDescriptor --> PluginRegistry : declares defaults
  PluginRegistry --> DefaultResolver : supplies descriptor defaults
  DefaultResolver --> RequestedPreferences : seeds fresh/missing state
  DefaultResolver --> NotebookSettings : resolves active plugin set
  PluginRegistry --> DocumentationAndSpecs : documents states
  NotebookSettings --> DocumentationAndSpecs : verified behavior
```

The design follows **SOLID** by keeping the registry responsible only for descriptor metadata and default resolution responsible for state resolution; **DRY** by reusing the existing preference and override pipeline instead of duplicating defaults; and **KISS** by changing two declarative flags and aligning tests/specs/docs.

## Risks / Trade-offs

- [Existing saved preferences keep old explicit values] → Expected persistence behavior; document that defaults apply to fresh, missing, or malformed preference state, and users can change rows in Notebook Settings.
- [Existing E2E tests assume the Tasks button exists by default] → Update only fixtures that test Tasks view behavior to enable `tasks-explorer` explicitly in notebook config.
- [Enabling Productivity by default changes first-run header/main-menu surfaces] → Existing first-use setup already handles missing layouts; tests assert default descriptor/UI rows without auto-creating files.
- [Scenario renaming breaks coverage manifest links] → Update all renamed scenario entries and evidence titles together, then run the full scenario coverage gate.
