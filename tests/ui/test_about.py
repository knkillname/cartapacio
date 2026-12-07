# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for About and keyboard shortcuts."""

import uuid

import pytest

from cartapacio import __about__
from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui


class AboutHarness:
    """Start an isolated application over the basic fixture vault."""

    def __init__(self) -> None:
        """Create isolated settings."""
        self.factory = MemorySettingsFactory()

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=FixtureVaults.path("basic")),
            application_id=f"io.github.knkillname.CartapacioAbout{uuid.uuid4().hex}",
            settings=self.factory.create(),
        )
        application.register(None)
        application.activate()
        return application

    @staticmethod
    def window(application: CartapacioApplication) -> CartapacioWindow:
        """Return the active window."""
        window = application.get_active_window()
        assert isinstance(window, CartapacioWindow)
        return window

    @staticmethod
    def stop(application: CartapacioApplication) -> None:
        """Destroy the window and quit."""
        window = application.get_active_window()
        if window is not None:
            window.destroy()
        application.quit()

    def close(self) -> None:
        """Remove the temporary schema."""
        self.factory.close()


class TestAbout:
    """About shows accurate identity and license metadata."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = AboutHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_about_opens_with_identity(self) -> None:
        """The About dialog reports name, version, license, and links."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.about", None)
            dialog = window.about_dialog
            assert isinstance(dialog, Adw.AboutDialog)
            assert dialog.get_application_name() == "Cartapacio"
            assert dialog.get_version() == __about__.__version__
            assert dialog.get_license_type() is Gtk.License.MIT_X11
            assert dialog.get_website() == "https://github.com/knkillname/cartapacio"
            assert dialog.get_issue_url() == "https://github.com/knkillname/cartapacio/issues"
            assert "Mario Abarca" in dialog.get_developers()
            dialog.close()
        finally:
            AboutHarness.stop(application)

    def test_help_action_exists(self) -> None:
        """The primary menu's Help action is registered."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.lookup_action("help") is not None
        finally:
            AboutHarness.stop(application)


class TestShortcuts:
    """The shortcuts dialog mirrors the application accelerators."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = AboutHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_ctrl_question_is_registered(self) -> None:
        """Ctrl+? opens the shortcuts dialog."""
        application = self._harness.start()
        try:
            assert application.get_accels_for_action("win.shortcuts") == [
                "<Control>question",
            ]
        finally:
            AboutHarness.stop(application)

    def test_shortcuts_dialog_lists_actions(self) -> None:
        """The dialog lists the actual shortcuts by category."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.shortcuts", None)
            assert isinstance(window.shortcuts_dialog, Adw.ShortcutsDialog)
            titles = [item.get_title() for item in window.shortcuts_items]
            accelerators = [item.get_accelerator() for item in window.shortcuts_items]
            assert "Preferences" in titles
            assert "Back" in titles
            assert "Bold" in titles
            assert "Search" in titles
            assert "<Control>f" in accelerators
            assert "F9" in accelerators
            window.shortcuts_dialog.close()
        finally:
            AboutHarness.stop(application)
