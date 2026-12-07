# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Primary Cartapacio window."""

from cartapacio.bindings import Adw, Gio


class CartapacioWindow(Adw.ApplicationWindow):
    """Primary application window with the welcome placeholder."""

    def __init__(self, application: Adw.Application) -> None:
        """Build the window layout and actions."""
        super().__init__(application=application, title="Cartapacio")
        self.set_default_size(1100, 720)

        self._header_bar = Adw.HeaderBar()
        self._status_page = Adw.StatusPage(
            icon_name="folder-open-symbolic",
            title="Cartapacio",
            description="Open a Wiki Folder to begin",
        )

        view = Adw.ToolbarView()
        view.add_top_bar(self._header_bar)
        view.set_content(self._status_page)
        self.set_content(view)

        close_action = Gio.SimpleAction.new("close", None)
        close_action.connect("activate", self._on_close)
        self.add_action(close_action)

    @property
    def header_bar(self) -> Adw.HeaderBar:
        """Return the window header bar."""
        return self._header_bar

    @property
    def status_page(self) -> Adw.StatusPage:
        """Return the welcome placeholder."""
        return self._status_page

    def _on_close(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Close the window."""
        del action, parameter
        self.close()
