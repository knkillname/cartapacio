# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""GTK bindings with pinned library versions."""

import gi

gi.require_version("Adw", "1")
gi.require_version("Gdk", "4.0")
gi.require_version("Gtk", "4.0")
gi.require_version("GtkSource", "5")
gi.require_version("WebKit", "6.0")

from gi.repository import Adw, Gdk, Gio, Gtk, GtkSource, WebKit  # noqa: E402

__all__ = ["Adw", "Gdk", "Gio", "Gtk", "GtkSource", "WebKit"]
