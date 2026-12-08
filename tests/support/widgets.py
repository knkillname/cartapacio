# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Host one widget pane in a real GTK window for UI tests."""

from __future__ import annotations

import time

from cartapacio.bindings import Gio, Gtk, WebKit
from cartapacio.preview.widgets import WidgetContent, WidgetPane
from tests.support.glib import pump


class WidgetHarness:
    """Host one widget pane and evaluate scripts in it."""

    def __init__(
        self,
        content: WidgetContent,
        *,
        dark: bool = False,
        high_contrast: bool = False,
        interactive: bool = False,
    ) -> None:
        """Build the window and pane."""
        self.window = Gtk.Window()
        self.pane = WidgetPane(
            content,
            dark=dark,
            high_contrast=high_contrast,
            interactive=interactive,
        )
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
