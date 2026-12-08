# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit and preview tests for the Mermaid plugin."""

import pytest

from cartapacio.plugins.api import FencedBlock, PluginContext
from cartapacio.plugins.builtin import BuiltInPlugins
from cartapacio.plugins.mermaid import (
    MERMAID_HEIGHT,
    MermaidFenceRenderer,
    MermaidPlugin,
    MermaidRuntime,
)
from cartapacio.preview.renderer import PreviewRenderer

pytestmark = pytest.mark.unit

FLOWCHART = "flowchart LR\n  A[Start] --> B[End]"
SEQUENCE = "sequenceDiagram\n  Alice->>Bob: Hello"


class TestMermaidRenderer:
    """The fence renderer produces trusted widget definitions."""

    def test_renders_a_flowchart_widget(self) -> None:
        """A diagram becomes a fixed-height widget with the engine."""
        widget = MermaidFenceRenderer().render(
            FencedBlock(info="mermaid", content=FLOWCHART),
            PluginContext(),
        )
        assert widget is not None
        assert widget.title == "Mermaid diagram"
        assert widget.height == MERMAID_HEIGHT
        assert widget.user_scripts
        assert 'securityLevel: "strict"' in widget.html
        assert "htmlLabels: false" in widget.html
        assert "flowchart LR" in widget.html

    def test_renders_a_sequence_diagram(self) -> None:
        """Sequence sources are accepted without a second syntax."""
        widget = MermaidFenceRenderer().render(
            FencedBlock(info="mermaid", content=SEQUENCE),
            PluginContext(),
        )
        assert widget is not None
        assert "sequenceDiagram" in widget.html

    def test_escapes_diagram_source(self) -> None:
        """HTML-looking labels stay text."""
        widget = MermaidFenceRenderer().render(
            FencedBlock(info="mermaid", content='flowchart LR\n A["<b>"] --> B'),
            PluginContext(),
        )
        assert widget is not None
        assert "&lt;b&gt;" in widget.html
        assert "<b>" not in widget.html

    def test_empty_source_is_a_readable_error(self) -> None:
        """An empty diagram returns an error widget."""
        widget = MermaidFenceRenderer().render(
            FencedBlock(info="mermaid", content="   "),
            PluginContext(),
        )
        assert widget is not None
        assert "diagram-error" in widget.html
        assert "empty" in widget.html

    def test_oversized_source_is_a_readable_error(self) -> None:
        """A huge diagram returns an error widget."""
        widget = MermaidFenceRenderer().render(
            FencedBlock(info="mermaid", content="x" * 70_000),
            PluginContext(),
        )
        assert widget is not None
        assert "diagram-error" in widget.html
        assert "exceeds" in widget.html


class TestMermaidRuntime:
    """The bundled engine is present and cached."""

    def test_bundled_engine_loads(self) -> None:
        """The packaged asset contains the Mermaid runtime."""
        script = MermaidRuntime.script()
        assert len(script) > 1_000_000
        assert "mermaid" in script.casefold()

    def test_engine_is_cached(self) -> None:
        """Repeated widgets share the same loaded source."""
        assert MermaidRuntime.script() is MermaidRuntime.script()


class TestMermaidPlugin:
    """The plugin is registered and integrated with the preview pipeline."""

    def test_manifest(self) -> None:
        """The factory exposes the Mermaid plugin identity."""
        plugin = MermaidPlugin.create()
        assert plugin.manifest.plugin_id == "mermaid"
        assert plugin.widget_fences

    def test_built_in_registry_includes_mermaid(self) -> None:
        """The plugin is enabled by default."""
        assert "mermaid" in {plugin.manifest.plugin_id for plugin in BuiltInPlugins.plugins()}

    def test_preview_collects_a_widget(self) -> None:
        """A mermaid fence becomes a placeholder and a widget."""
        document = PreviewRenderer(BuiltInPlugins.host()).render_document(
            f"```mermaid\n{FLOWCHART}\n```\n",
        )
        assert 'class="widget-placeholder"' in document.html
        assert len(document.widgets) == 1
        widget_id = document.widgets[0].widget_id
        assert widget_id.startswith("mermaid-")
        assert f'href="cartapacio-widget:{widget_id}"' in document.html
        assert "Open diagram" in document.html
        assert len(document.widgets[0].user_scripts) == 1

    def test_preview_keeps_other_fences_as_code(self) -> None:
        """Other fences still render as code."""
        document = PreviewRenderer(BuiltInPlugins.host()).render_document(
            "```python\nprint(1)\n```\n",
        )
        assert 'class="language-python"' in document.html
        assert document.widgets == ()
