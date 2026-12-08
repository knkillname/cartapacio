# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the app-owned rich-widget runtime."""

import time

import pytest

from cartapacio.bindings import Gio, Gtk, WebKit
from cartapacio.preview.widgets import WidgetContent, WidgetHost, WidgetPane
from tests.support.glib import pump, wait_until

pytestmark = pytest.mark.ui


class WidgetHarness:
    """Host one widget pane in a real GTK window."""

    def __init__(self, content: WidgetContent) -> None:
        """Build the window and pane."""
        self.window = Gtk.Window()
        self.pane = WidgetPane(content)
        self.window.set_child(self.pane)
        self.window.present()

    def close(self) -> None:
        """Destroy the window."""
        self.window.destroy()

    def evaluate(self, script: str) -> str:
        """Run a script in the widget and return its string result."""
        results: list[str] = []

        def finished(
            webview: WebKit.WebView,
            result: Gio.AsyncResult,
            _user_data: object,
        ) -> None:
            del webview
            try:
                results.append(self.pane.webview.evaluate_javascript_finish(result).to_string())
            except Exception as error:  # noqa: BLE001
                results.append(f"error: {error}")

        self.pane.webview.evaluate_javascript(
            script,
            -1,
            None,
            None,
            None,
            finished,
            None,
        )
        deadline = time.monotonic() + 5.0
        while not results and time.monotonic() < deadline:
            pump()
            time.sleep(0.01)
        return results[0] if results else ""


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
        """The larger-view action creates a dialog for the same content."""
        harness = WidgetHarness(WidgetContent("demo", "Demo", "<p>x</p>"))
        try:
            dialog = harness.pane.open_larger()
            assert harness.pane.last_dialog is dialog
            assert dialog.get_title() == "Demo"
            dialog.close()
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
