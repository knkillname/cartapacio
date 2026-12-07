# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Smoke tests for the pinned GTK binding seam."""

from cartapacio.bindings import Adw, Gtk


class TestBindings:
    """Smoke tests for the pinned GI bindings."""

    def test_gtk_major_version(self) -> None:
        """GTK resolves to the pinned major version."""
        assert Gtk.get_major_version() == 4

    def test_adw_major_version(self) -> None:
        """Libadwaita resolves to the pinned major version."""
        assert Adw.get_major_version() == 1
