# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Render Mermaid fenced blocks in the app-owned widget host."""

from __future__ import annotations

import hashlib
import html
from importlib import resources
from typing import ClassVar

from cartapacio.plugins.api import (
    FencedBlock,
    Plugin,
    PluginContext,
    PluginManifest,
    WidgetDefinition,
)

MAX_MERMAID_BYTES = 64 * 1024
"""Maximum Mermaid source size in UTF-8 bytes."""

MERMAID_HEIGHT = 360
"""Fixed diagram pane height in pixels."""

_DIAGRAM_STYLE = """
<style>
.diagram-error {
  border: 1px solid #b3261e;
  border-radius: 6px;
  background: #fce8e6;
  color: #601410;
  padding: 0.75em 1em;
  margin: 0 0 1em;
}
.diagram-error strong { display: block; margin-bottom: 0.25em; }
.diagram-source {
  background: rgba(127, 127, 127, 0.12);
  border-radius: 6px;
  padding: 0.75em 1em;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
body.dark .diagram-error {
  border-color: #f2b8b5;
  background: #31111d;
  color: #f9dedc;
}
body.high-contrast .diagram-error {
  border-color: #ffffff;
  background: #000000;
  color: #ffffff;
}
</style>
"""

_DIAGRAM_SCRIPT = """
<script>
(function () {
  var errorBox = document.getElementById("diagram-error");
  var source = document.getElementById("diagram-source");
  var diagram = document.querySelector(".mermaid");
  function showError(message) {
    if (diagram) { diagram.hidden = true; }
    if (source) { source.hidden = false; }
    if (errorBox) {
      errorBox.hidden = false;
      errorBox.textContent = message;
    }
  }
  if (typeof mermaid === "undefined") {
    showError("The Mermaid engine is unavailable.");
    return;
  }
  var dark = document.body.classList.contains("dark");
  try {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      htmlLabels: false,
      theme: dark ? "dark" : "default"
    });
    mermaid.run({ querySelector: ".mermaid" }).catch(function (error) {
      var message = error && error.message ? error.message : String(error);
      showError("Diagram error: " + message);
    });
  } catch (error) {
    var message = error && error.message ? error.message : String(error);
    showError("Diagram error: " + message);
  }
})();
</script>
"""


class MermaidRuntime:
    """Load the bundled Mermaid engine once."""

    _script: ClassVar[str | None] = None

    @classmethod
    def script(cls) -> str:
        """Return the bundled Mermaid source."""
        if cls._script is None:
            asset = resources.files("cartapacio.resources").joinpath("mermaid.min.js")
            cls._script = asset.read_text(encoding="utf-8")
        return cls._script


class MermaidDiagram:
    """Build the trusted widget document for one diagram."""

    @staticmethod
    def html(source: str) -> str:
        """Return the diagram document with escaped source."""
        escaped = html.escape(source)
        return (
            f"{_DIAGRAM_STYLE}"
            '<div id="diagram-error" class="diagram-error" role="alert" hidden>'
            "<strong>Diagram error</strong>"
            "</div>"
            f'<pre id="diagram-source" class="diagram-source" hidden>{escaped}</pre>'
            f'<pre class="mermaid">{escaped}</pre>'
            f"{_DIAGRAM_SCRIPT}"
        )

    @staticmethod
    def error(message: str) -> str:
        """Return a small error document."""
        escaped = html.escape(message)
        return f'{_DIAGRAM_STYLE}<div class="diagram-error" role="alert"><strong>Diagram error</strong>{escaped}</div>'


class MermaidFenceRenderer:
    """Turn a `mermaid` fence into an app-owned widget."""

    info_strings = frozenset({"mermaid"})

    def render(
        self,
        block: FencedBlock,
        context: PluginContext,
    ) -> WidgetDefinition | None:
        """Return a diagram widget or a readable error widget."""
        del context
        source = block.content.strip()
        if not source:
            return self._error("mermaid-empty", "The diagram is empty.")
        if len(source.encode("utf-8")) > MAX_MERMAID_BYTES:
            return self._error(
                "mermaid-too-large",
                f"The diagram exceeds {MAX_MERMAID_BYTES} bytes.",
            )
        digest = hashlib.sha256(source.encode("utf-8")).hexdigest()[:16]
        return WidgetDefinition(
            widget_id=f"mermaid-{digest}",
            title="Mermaid diagram",
            html=MermaidDiagram.html(source),
            height=MERMAID_HEIGHT,
            user_scripts=(MermaidRuntime.script(),),
        )

    @staticmethod
    def _error(widget_id: str, message: str) -> WidgetDefinition:
        return WidgetDefinition(
            widget_id=widget_id,
            title="Mermaid diagram",
            html=MermaidDiagram.error(message),
            height=120,
        )


class MermaidPlugin:
    """Factory for the built-in Mermaid plugin."""

    @classmethod
    def create(cls) -> Plugin:
        """Return the plugin manifest and contribution."""
        return Plugin(
            manifest=PluginManifest(
                plugin_id="mermaid",
                name="Mermaid diagrams",
                version="1.0",
                description="Render Mermaid diagrams in the isolated widget host.",
                capabilities=frozenset({"preview", "widget"}),
            ),
            widget_fences=(MermaidFenceRenderer(),),
        )
