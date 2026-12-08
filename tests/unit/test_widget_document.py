# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the widget document contract."""

import pytest

from cartapacio.preview.widgets import WidgetContent, WidgetDocument

pytestmark = pytest.mark.unit


class TestWidgetDocument:
    """The widget document is isolated and themed."""

    def test_includes_a_strict_widget_csp(self) -> None:
        """The widget policy blocks network, frames, objects, and forms."""
        document = WidgetDocument.render(WidgetContent("demo", "Demo", "<p>x</p>"))
        assert "default-src 'none'" in document
        assert "script-src 'unsafe-inline'" in document
        assert "connect-src 'none'" in document
        assert "frame-src 'none'" in document
        assert "object-src 'none'" in document
        assert "form-action 'none'" in document
        assert "https://" not in document

    def test_includes_theme_classes(self) -> None:
        """Dark and high-contrast themes become body classes."""
        document = WidgetDocument.render(
            WidgetContent("demo", "Demo", "<p>x</p>"),
            dark=True,
            high_contrast=True,
        )
        assert 'class="rich-widget dark high-contrast"' in document
        assert "--bg: #000000" in document

    def test_escapes_the_title_but_keeps_trusted_html(self) -> None:
        """The title cannot inject markup and app HTML stays intact."""
        document = WidgetDocument.render(
            WidgetContent("demo", "<Demo>", '<div id="out">ok</div>'),
        )
        assert "&lt;Demo&gt;" in document
        assert '<div id="out">ok</div>' in document

    def test_exposes_a_render_marker(self) -> None:
        """The document identifies the widget and appearance being rendered."""
        document = WidgetDocument.render(
            WidgetContent("demo", "Demo", "<p>x</p>"),
            dark=True,
            high_contrast=False,
        )
        assert 'name="cartapacio-widget-marker"' in document
        assert 'content="demo:1:0"' in document

    def test_clamps_the_pane_height(self) -> None:
        """A widget cannot request an unbounded pane."""
        assert WidgetContent("demo", "Demo", "", height=1).pane_height == 120
        assert WidgetContent("demo", "Demo", "", height=9999).pane_height == 640
        assert WidgetContent("demo", "Demo", "", height=300).pane_height == 300

    def test_default_document_has_no_viewer_chrome(self) -> None:
        """A normal pane document does not include the interactive viewer."""
        document = WidgetDocument.render(WidgetContent("demo", "Demo", "<p>x</p>"))
        assert 'id="diagram-viewport"' not in document
        assert "__cartapacioZoom" not in document

    def test_interactive_document_wraps_the_viewer(self) -> None:
        """The expanded document adds the viewport, canvas, and zoom script."""
        document = WidgetDocument.render(
            WidgetContent("demo", "Demo", '<pre class="mermaid"></pre>'),
            interactive=True,
        )
        assert 'class="rich-widget interactive"' in document
        assert 'id="diagram-viewport"' in document
        assert 'id="diagram-canvas"' in document
        assert "__cartapacioZoom" in document
