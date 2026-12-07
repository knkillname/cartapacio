# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Primary Cartapacio window."""

from cartapacio.bindings import Adw, Gio
from cartapacio.settings import CartapacioSettings


class CartapacioWindow(Adw.ApplicationWindow):
    """Primary application window with the welcome placeholder."""

    def __init__(
        self,
        application: Adw.Application,
        settings: CartapacioSettings,
    ) -> None:
        """Build the window layout, actions, and stored state."""
        super().__init__(application=application, title="Cartapacio")
        self._settings = settings
        self.set_default_size(settings.width, settings.height)
        if settings.maximized:
            self.maximize()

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
        self.connect("close-request", self._on_close_request)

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

    def _on_close_request(self, window: Adw.ApplicationWindow) -> bool:
        """Store the window geometry and allow the close to proceed."""
        del window
        maximized = self.is_maximized()
        width, height = self.get_default_size()
        if not maximized:
            current_width, current_height = self.get_width(), self.get_height()
            if current_width > 0 and current_height > 0:
                width, height = current_width, current_height
        self._settings.set_window_state(width, height, maximized=maximized)
        return False
