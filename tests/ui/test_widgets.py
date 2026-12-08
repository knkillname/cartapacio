# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the app-owned rich-widget runtime."""

import pytest

from cartapacio.preview.widgets import WidgetContent, WidgetHost
from tests.support.glib import wait_until
from tests.support.widgets import WidgetHarness

pytestmark = pytest.mark.ui


class TestWidgetPane:
    """Widgets run in an isolated view with a fixed pane."""

    def test_widget_script_runs_in_the_widget_view(self) -> None:
        """A trusted widget can change its own DOM."""
        content = WidgetContent(
            "demo",
            "Demo",
            '<div id="out">before</div><script>document.getElementById("out").textContent="after";</script>',
        )
        harness = WidgetHarness(content)
        try:
            assert wait_until(
                lambda: harness.evaluate('document.getElementById("out").textContent') == "after",
            )
        finally:
            harness.close()

    def test_app_owned_user_scripts_are_injected(self) -> None:
        """A widget can call a global supplied by an app-owned user script."""
        content = WidgetContent(
            "demo",
            "Demo",
            "<p>ready</p>",
            user_scripts=("window.__cartapacioInjected = 42;",),
        )
        harness = WidgetHarness(content)
        try:
            assert wait_until(
                lambda: harness.evaluate("window.__cartapacioInjected") == "42",
            )
        finally:
            harness.close()

    def test_widget_settings_are_hardened(self) -> None:
        """The widget view disables storage, webgl, webrtc, and media."""
        harness = WidgetHarness(WidgetContent("demo", "Demo", "<p>x</p>"))
        try:
            settings = harness.pane.webview.get_settings()
            assert settings.get_enable_javascript()
            assert not settings.get_enable_html5_database()
            assert not settings.get_enable_html5_local_storage()
            assert not settings.get_enable_webgl()
            assert not settings.get_enable_webrtc()
            assert not settings.get_enable_media()
            assert harness.pane.webview.get_size_request()[1] == 320
        finally:
            harness.close()

    def test_fallback_replaces_a_broken_widget(self) -> None:
        """A failure shows a readable fallback instead of a blank frame."""
        harness = WidgetHarness(WidgetContent("demo", "Demo", "<p>x</p>"))
        try:
            harness.pane.show_fallback("The widget could not be loaded.")
            assert harness.pane.showing_fallback
        finally:
            harness.close()

    def test_larger_view_opens(self) -> None:
        """The larger-view action creates a resizable window for the content."""
        harness = WidgetHarness(WidgetContent("demo", "Demo", "<p>x</p>"))
        try:
            window = harness.pane.open_larger()
            assert harness.pane.last_dialog is window
            assert window.get_title() == "Demo"
            assert window.get_resizable()
            window.close()
        finally:
            harness.close()

    def test_interactive_view_supports_zoom(self) -> None:
        """The expanded view exposes the zoom and fit script."""
        content = WidgetContent(
            "demo",
            "Demo",
            '<svg viewBox="0 0 100 100" width="100" height="100"><rect width="100" height="100"/></svg>',
        )
        harness = WidgetHarness(content, interactive=True)
        try:
            assert wait_until(
                lambda: harness.evaluate(
                    'document.querySelector("#diagram-canvas svg") ? "yes" : "no"',
                )
                == "yes",
            )
            harness.evaluate("window.__cartapacioZoom(2)")
            width = float(
                harness.evaluate(
                    'document.querySelector("#diagram-canvas svg").getAttribute("width")',
                ),
            )
            assert width > 100
            transform = harness.evaluate(
                'document.getElementById("diagram-canvas").style.transform',
            )
            assert "translate(" in transform
            assert "scale(" not in transform
        finally:
            harness.close()

    def test_host_shows_and_clears_panes(self) -> None:
        """The host stacks widgets and removes them on clear."""
        host = WidgetHost()
        content = WidgetContent("demo", "Demo", "<p>x</p>")
        host.show_widgets((content,))
        assert len(host.panes) == 1
        assert host.get_visible()
        host.clear()
        assert host.panes == ()
        assert not host.get_visible()
