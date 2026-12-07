# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the primary application window."""

import pathlib
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gio
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory

WARNING_MARKERS = (
    "Gtk-CRITICAL",
    "Gtk-WARNING",
    "Adw-CRITICAL",
    "Adw-WARNING",
    "GLib-CRITICAL",
    "GLib-WARNING",
    "GLib-GIO-CRITICAL",
    "GLib-GIO-WARNING",
)


@pytest.mark.ui
class TestApplication:
    """Application and primary-window behavior."""

    _factory: MemorySettingsFactory

    def setup_method(self) -> None:
        """Create isolated settings for the test."""
        self._factory = MemorySettingsFactory()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._factory.close()

    def test_window_properties(self) -> None:
        """Activation presents the styled primary window."""
        application = self._start()
        try:
            window = application.get_active_window()
            assert isinstance(window, CartapacioWindow)
            assert window.get_title() == "Cartapacio"
            assert window.get_default_size() == (1100, 720)
            assert window.get_resizable()
            assert isinstance(window.header_bar, Adw.HeaderBar)
            assert window.status_page.get_title() == "Cartapacio"
            assert window.status_page.get_description() == "Open a Wiki Folder to begin"
            application.activate()
            assert application.get_active_window() is window
        finally:
            self._stop(application)

    def test_activation_emits_no_gtk_warnings(
        self,
        capfd: pytest.CaptureFixture[str],
    ) -> None:
        """Activation emits no GTK, Adw, or GLib warnings."""
        application = self._start()
        try:
            assert application.get_active_window() is not None
        finally:
            self._stop(application)
        errors = capfd.readouterr().err
        unexpected = [marker for marker in WARNING_MARKERS if marker in errors]
        assert unexpected == [], f"unexpected warnings {unexpected}:\n{errors}"

    def test_actions_and_accelerators(self) -> None:
        """Close and quit actions exist with their shortcuts."""
        application = self._start()
        try:
            window = application.get_active_window()
            assert isinstance(window, CartapacioWindow)
            assert window.lookup_action("close") is not None
            assert application.lookup_action("quit") is not None
            assert application.get_accels_for_action("win.close") == ["<Control>w"]
            assert application.get_accels_for_action("app.quit") == ["<Control>q"]
        finally:
            self._stop(application)

    def test_close_action_closes_window(self) -> None:
        """Activating the close action removes the primary window."""
        application = self._start()
        try:
            window = application.get_active_window()
            assert window is not None
            assert window.activate_action("win.close", None)
            assert application.get_active_window() is None
        finally:
            application.quit()

    def test_quit_action_is_activatable(self) -> None:
        """Activating the quit action runs the quit handler."""
        application = self._start()
        try:
            action = application.lookup_action("quit")
            assert isinstance(action, Gio.SimpleAction)
            action.activate(None)
        finally:
            self._stop(application)

    def test_options_keep_the_welcome_placeholder(self) -> None:
        """Vault and debug options do not change the placeholder."""
        options = CommandOptions(vault=pathlib.Path("/tmp/wiki"), debug=True)
        application = self._start(options)
        try:
            window = application.get_active_window()
            assert isinstance(window, CartapacioWindow)
            assert window.status_page.get_title() == "Cartapacio"
            assert application.options is options
            assert application.settings.last_vault == "/tmp/wiki"
        finally:
            self._stop(application)

    def test_launch_without_vault_keeps_default(self) -> None:
        """Launching without a vault leaves the stored path empty."""
        application = self._start()
        try:
            window = application.get_active_window()
            assert isinstance(window, CartapacioWindow)
            assert application.settings.last_vault == ""
        finally:
            self._stop(application)

    def _start(self, options: CommandOptions | None = None) -> CartapacioApplication:
        """Register and activate an isolated application instance."""
        application = CartapacioApplication(
            options if options is not None else CommandOptions(),
            application_id=f"io.github.knkillname.CartapacioTest{uuid.uuid4().hex}",
            settings=self._factory.create(),
        )
        application.register(None)
        application.activate()
        return application

    @staticmethod
    def _stop(application: CartapacioApplication) -> None:
        """Destroy any window and quit the application."""
        window = application.get_active_window()
        if window is not None:
            window.destroy()
        application.quit()
