# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Cartapacio application object."""

import typing

from cartapacio import __about__
from cartapacio.bindings import Adw, Gio
from cartapacio.cli import CommandOptions
from cartapacio.settings import Appearance, CartapacioSettings
from cartapacio.window import CartapacioWindow


class CartapacioApplication(Adw.Application):
    """Application that owns the primary Cartapacio window."""

    APPLICATION_ID = __about__.APPLICATION_ID

    APPEARANCE_SCHEMES: typing.ClassVar[dict[Appearance, Adw.ColorScheme]] = {
        Appearance.FOLLOW_SYSTEM: Adw.ColorScheme.DEFAULT,
        Appearance.LIGHT: Adw.ColorScheme.FORCE_LIGHT,
        Appearance.DARK: Adw.ColorScheme.FORCE_DARK,
    }

    def __init__(
        self,
        options: CommandOptions,
        application_id: str | None = None,
        settings: CartapacioSettings | None = None,
    ) -> None:
        """Initialize the application with parsed options."""
        super().__init__(
            application_id=application_id or self.APPLICATION_ID,
            flags=Gio.ApplicationFlags.DEFAULT_FLAGS,
        )
        self.options = options
        self._settings = settings

    @property
    def settings(self) -> CartapacioSettings:
        """Return the settings handle, opening it on first use."""
        if self._settings is None:
            self._settings = CartapacioSettings()
        return self._settings

    @typing.override
    def do_startup(self) -> None:
        """Register application actions and apply the appearance preference."""
        Adw.Application.do_startup(self)
        Adw.StyleManager.get_default().set_color_scheme(self.APPEARANCE_SCHEMES[self.settings.appearance])
        quit_action = Gio.SimpleAction.new("quit", None)
        quit_action.connect("activate", self._on_quit)
        self.add_action(quit_action)
        self.set_accels_for_action("app.quit", ["<Control>q"])
        self.set_accels_for_action("win.close", ["<Control>w"])

    @typing.override
    def do_activate(self) -> None:
        """Remember the selected vault and present the primary window."""
        if self.options.vault is not None:
            self.settings.last_vault = str(self.options.vault)
        window = self.get_active_window()
        if window is None:
            window = CartapacioWindow(self, self.settings, self.options.vault)
        window.present()

    def _on_quit(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Quit the application."""
        del action, parameter
        self.quit()
