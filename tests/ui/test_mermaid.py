# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for real Mermaid rendering in the widget host."""

import base64
import re

import pytest

from cartapacio.bindings import Gtk
from cartapacio.plugins.api import FencedBlock, PluginContext
from cartapacio.plugins.mermaid import MermaidFenceRenderer
from cartapacio.preview.view import PreviewLink, PreviewView
from tests.support.glib import wait_until
from tests.support.widgets import WidgetHarness

pytestmark = pytest.mark.ui

FLOWCHART = "flowchart LR\n  A[Start] --> B[End]"


def inline_svg(document: str) -> str:
    """Decode the inline diagram image from a preview document."""
    match = re.search(r"data:image/svg\+xml;base64,([^\"]+)", document)
    assert match is not None
    return base64.b64decode(match.group(1)).decode("utf-8")


class TestMermaidWidget:
    """The bundled engine renders inside the isolated widget view."""

    def test_flowchart_becomes_svg(self) -> None:
        """A valid flowchart produces an SVG in the widget."""
        widget = MermaidFenceRenderer().render(
            FencedBlock(info="mermaid", content=FLOWCHART),
            PluginContext(),
        )
        assert widget is not None
        harness = WidgetHarness(widget)
        try:
            assert wait_until(
                lambda: harness.evaluate(
                    'document.querySelector("svg") ? "yes" : "no"',
                )
                == "yes",
                timeout=20.0,
            )
        finally:
            harness.close()

    def test_invalid_diagram_shows_source_and_error(self) -> None:
        """Invalid syntax shows the source and a readable error."""
        widget = MermaidFenceRenderer().render(
            FencedBlock(info="mermaid", content="flowchart LR\n  A["),
            PluginContext(),
        )
        assert widget is not None
        harness = WidgetHarness(widget)
        try:
            assert wait_until(
                lambda: harness.evaluate(
                    'document.getElementById("diagram-error").hidden ? "hidden" : "shown"',
                )
                == "shown",
                timeout=20.0,
            )
            source = harness.evaluate(
                'document.getElementById("diagram-source").textContent',
            )
            assert "flowchart LR" in source
        finally:
            harness.close()

    def test_dark_theme_reaches_the_document(self) -> None:
        """A dark widget document exposes the dark class to the diagram script."""
        widget = MermaidFenceRenderer().render(
            FencedBlock(info="mermaid", content=FLOWCHART),
            PluginContext(),
        )
        assert widget is not None
        harness = WidgetHarness(widget, dark=True)
        try:
            assert wait_until(
                lambda: harness.evaluate(
                    'document.body.classList.contains("dark") ? "yes" : "no"',
                )
                == "yes",
            )
        finally:
            harness.close()


class TestInlineDiagram:
    """A diagram is rendered inline and expands into the live widget view."""

    def test_diagram_is_inlined_with_an_expand_action(self) -> None:
        """The page shows an inert SVG image and an Expand link."""
        window = Gtk.Window()
        preview = PreviewView(lambda _uri: None, lambda _uri: None)
        window.set_child(preview)
        window.present()
        try:
            preview.show_page(f"```mermaid\n{FLOWCHART}\n```\n", "about:blank")
            assert 'class="diagram-inline"' in preview.current_html
            assert "data:image/svg+xml;base64," in preview.current_html
            assert 'class="diagram-inline-expand"' in preview.current_html
            assert ">Expand<" in preview.current_html
            assert "<script" not in preview.current_html
            match = re.search(r'data-widget-id="([^"]+)"', preview.current_html)
            assert match is not None
            result = preview.handle_uri(f"cartapacio-widget:{match.group(1)}")
            assert result is PreviewLink.WIDGET
            dialog = preview.last_widget_dialog
            assert dialog is not None
            assert dialog.get_title() == "Mermaid diagram"
            assert dialog.get_resizable()
            dialog.close()
        finally:
            window.destroy()

    def test_each_diagram_inlines_its_own_svg(self) -> None:
        """A new page does not reuse the previous diagram image."""
        window = Gtk.Window()
        preview = PreviewView(lambda _uri: None, lambda _uri: None)
        window.set_child(preview)
        window.present()
        try:
            preview.show_page(
                "```mermaid\nflowchart LR\n  First[FirstDiagram] --> End[End]\n```\n",
                "about:blank",
            )
            first = inline_svg(preview.current_html)
            assert "FirstDiagram" in first
            preview.show_page(
                "```mermaid\nflowchart LR\n  Second[SecondDiagram] --> End[End]\n```\n",
                "about:blank",
            )
            second = inline_svg(preview.current_html)
            assert "SecondDiagram" in second
            assert "FirstDiagram" not in second
        finally:
            window.destroy()

    def test_unknown_widget_id_opens_nothing(self) -> None:
        """A stale expand link does not create a dialog."""
        window = Gtk.Window()
        preview = PreviewView(lambda _uri: None, lambda _uri: None)
        window.set_child(preview)
        window.present()
        try:
            assert preview.open_widget("missing-widget") is None
            assert preview.last_widget_dialog is None
        finally:
            window.destroy()
