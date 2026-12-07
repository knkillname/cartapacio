# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Smoke tests for the native GNOME platform libraries."""

import gi

gi.require_version("GtkSource", "5")
gi.require_version("WebKit", "6.0")
gi.require_version("Spelling", "1")

from gi.repository import GtkSource, Spelling, WebKit  # noqa: E402


class TestPlatform:
    """Verify the native GtkSourceView, WebKitGTK, and libspelling stack."""

    def test_gtksource_namespace(self) -> None:
        """GtkSourceView resolves to the pinned 5 namespace."""
        assert gi.get_required_version("GtkSource") == "5"
        assert GtkSource.get_major_version() == 5
        assert hasattr(GtkSource, "View")
        assert hasattr(GtkSource, "Buffer")

    def test_webkit_namespace(self) -> None:
        """WebKitGTK resolves to the GTK 4 namespace, not WebKit2."""
        assert gi.get_required_version("WebKit") == "6.0"
        assert WebKit.get_major_version() == 2
        assert hasattr(WebKit, "WebView")

    def test_spelling_namespace(self) -> None:
        """Libspelling resolves to version 1 and exposes its checker."""
        assert gi.get_required_version("Spelling") == "1"
        assert hasattr(Spelling, "Checker")
