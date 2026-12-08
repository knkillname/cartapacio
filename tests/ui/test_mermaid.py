# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for real Mermaid rendering in the widget host."""

import pytest

from cartapacio.plugins.api import FencedBlock, PluginContext
from cartapacio.plugins.mermaid import MermaidFenceRenderer
from tests.support.glib import wait_until
from tests.support.widgets import WidgetHarness

pytestmark = pytest.mark.ui

FLOWCHART = "flowchart LR\n  A[Start] --> B[End]"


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
