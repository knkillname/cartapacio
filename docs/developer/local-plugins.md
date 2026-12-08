# 🔌 Local plugin authoring

:::{admonition} ⚡ TL;DR
Create one directory under `$XDG_DATA_HOME/cartapacio/plugins` with a
`plugin.yaml` manifest and a Python file exposing `PLUGIN`. Use only the
contribution hooks in `cartapacio.plugins.api`, declare every capability, and
remember that plugins run in-process without a sandbox.
:::

## 📁 Plugin folder shape

```text
$XDG_DATA_HOME/cartapacio/plugins/example/
  plugin.yaml
  plugin.py
```

The repository scans direct child directories in stable order. A missing or
malformed manifest produces a diagnostic; it never blocks the application.

## 🧾 Manifest

```yaml
id: example
name: Example
author: Your Name
version: "1.0"
api-version: 1
description: A short description
entry: plugin.py
capabilities:
  - fenced-blocks
```

| Field | Meaning |
| --- | --- |
| `id` | Lowercase letters, digits, dots, dashes, or underscores |
| `name` | Human-readable name |
| `author` | Name shown in the consent dialog |
| `version` | Plugin version string |
| `api-version` | Major plugin API version the plugin targets |
| `description` | Short explanation |
| `entry` | Module path inside the plugin directory |
| `capabilities` | Declared contribution capabilities |

## 🧩 Entry module

`plugin.py` exposes one `Plugin` object named `PLUGIN`:

```python
from cartapacio.plugins.api import (
    FencedBlock,
    Plugin,
    PluginContext,
    PluginManifest,
)


class Renderer:
    info_strings = frozenset({"example"})

    def render(self, block: FencedBlock, context: PluginContext) -> str:
        return f"<div class='example'>{block.content}</div>"


PLUGIN = Plugin(
    manifest=PluginManifest(
        plugin_id="example",
        name="Example",
        version="1.0",
        author="Your Name",
        capabilities=frozenset({"fenced-blocks"}),
    ),
    fenced_blocks=(Renderer(),),
)
```

The `plugin_id` in `PLUGIN` must match the manifest. The loader imports the
module with a private name; it does not install packages or consult entry points.

## 🏷️ Capabilities

Every non-empty contribution must have its capability in the manifest:

| Capability | Contribution attribute |
| --- | --- |
| `fenced-blocks` | `fenced_blocks` |
| `widget-fences` | `widget_fences` |
| `html-classes` | `html_classes` |
| `link-decorators` | `link_decorators` |
| `heading-decorators` | `heading_decorators` |
| `document-decorators` | `document_decorators` |
| `metadata-fields` | `metadata_fields` |
| `index-providers` | `index_providers` |
| `styles` | `styles` |
| `panels` | `panels` |

Unknown labels and missing declarations reject the plugin. The same hooks apply
to built-in and local plugins.

## 🔁 Compatibility policy

`PLUGIN_API_VERSION` is the major version implemented by this build. A plugin
whose `api-version` differs is rejected with a readable diagnostic. A breaking
API change increments the major version. Additive hooks may be introduced within
a major version only when existing plugins keep working unchanged.

The project does not promise to import plugins written for a different major
version. Authors should test against the version shipped in the application.

## 🔐 Privilege model and boundaries

Local plugins run in the Cartapacio process with application privileges. There
is no process sandbox in this tier. Plugins can read and write what the
application can. Keep that in mind when reviewing a plugin before enabling it.

Plugins use the same preview boundary as built-ins: no remote asset sources, no
parent-page scripts, and no new page syntax. The preview remains
JavaScript-disabled except inside the app-owned widget view.

:::{admonition} 🚧 Future tier
A sandboxed out-of-process runtime is planned but not part of this version.
Until then, install only plugins whose source you trust.
:::

## 🔄 Lifecycle

- A new plugin is discovered but disabled by default.
- Enabling one requires the consent dialog and writes `plugins.enabled` in the
  current vault's `cartapacio.yaml`.
- A second vault sees the installed plugin but must enable it separately.
- Disabling removes the identifier from `plugins.enabled`.
- Removing deletes the plugin directory and rebuilds the host.
- A manifest or import failure becomes a diagnostic; a render failure becomes
  the normal inline plugin warning.

## 🧪 Tests

```console
hatch test -- tests/unit/test_local_plugins.py
hatch test -- tests/ui/test_local_plugins.py
```

The unit tests cover manifest validation, API versions, capabilities, duplicate
identifiers, import isolation, install, remove, and the default per-user folder.
The UI tests cover discovery, default-off state, consent, per-vault enablement,
disable, install, remove, diagnostics, and a crashing renderer.
