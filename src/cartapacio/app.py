# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Cartapacio application object."""

import typing

from cartapacio.bindings import Adw, Gio
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow


class CartapacioApplication(Adw.Application):
    """Application that owns the primary Cartapacio window."""

    APPLICATION_ID = "io.github.knkillname.Cartapacio"

    def __init__(
        self,
        options: CommandOptions,
        application_id: str | None = None,
    ) -> None:
        """Initialize the application with parsed options."""
        super().__init__(
            application_id=application_id or self.APPLICATION_ID,
            flags=Gio.ApplicationFlags.DEFAULT_FLAGS,
        )
        self.options = options

    @typing.override
    def do_startup(self) -> None:
        """Register application actions and accelerators."""
        Adw.Application.do_startup(self)
        quit_action = Gio.SimpleAction.new("quit", None)
        quit_action.connect("activate", self._on_quit)
        self.add_action(quit_action)
        self.set_accels_for_action("app.quit", ["<Control>q"])
        self.set_accels_for_action("win.close", ["<Control>w"])

    @typing.override
    def do_activate(self) -> None:
        """Present the primary window."""
        window = self.get_active_window()
        if window is None:
            window = CartapacioWindow(self)
        window.present()

    def _on_quit(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Quit the application."""
        del action, parameter
        self.quit()
