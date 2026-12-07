# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the preferences dialog."""

import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw
from cartapacio.cli import CommandOptions
from cartapacio.infrastructure.filesystem_page_repository import (
    FileSystemPageRepository,
)
from cartapacio.settings import Appearance
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui


class PreferencesHarness:
    """Start an isolated application over the basic fixture vault."""

    def __init__(self) -> None:
        """Create isolated settings."""
        self.factory = MemorySettingsFactory()

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=FixtureVaults.path("basic")),
            application_id=f"io.github.knkillname.CartapacioPrefs{uuid.uuid4().hex}",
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


class TestPreferences:
    """Preferences opens, applies appearance, and reports the vault."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = PreferencesHarness()

    def teardown_method(self) -> None:
        """Reset appearance and remove the schema."""
        Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.DEFAULT)
        self._harness.close()

    def test_ctrl_comma_is_registered(self) -> None:
        """Ctrl+, opens preferences."""
        application = self._harness.start()
        try:
            assert application.get_accels_for_action("win.preferences") == [
                "<Control>comma",
            ]
        finally:
            PreferencesHarness.stop(application)

    def test_preferences_opens(self) -> None:
        """The action presents an Adw.PreferencesDialog."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.preferences", None)
            dialog = window.preferences_dialog
            assert isinstance(dialog, Adw.PreferencesDialog)
            dialog.close()
        finally:
            PreferencesHarness.stop(application)

    def test_appearance_applies_and_persists(self) -> None:
        """Selecting Dark persists it and applies the colour scheme."""
        application = self._harness.start()
        try:
            settings = application.settings
            window = self._harness.window(application)
            window.activate_action("win.preferences", None)
            combo = window.appearance_combo
            assert isinstance(combo, Adw.ComboRow)
            assert combo.get_selected() == 0
            combo.set_selected(2)
            assert settings.appearance is Appearance.DARK
            assert Adw.StyleManager.get_default().get_color_scheme() is Adw.ColorScheme.FORCE_DARK
            assert window.preferences_dialog is not None
            window.preferences_dialog.close()
        finally:
            PreferencesHarness.stop(application)

    def test_wiki_folder_row(self) -> None:
        """The dialog reports the current Wiki Folder."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            window.activate_action("win.preferences", None)
            row = window.wiki_path_row
            assert isinstance(row, Adw.ActionRow)
            assert row.get_subtitle() == str(FixtureVaults.path("basic").resolve())
            assert window.lookup_action("open-folder") is not None
            assert window.preferences_dialog is not None
            window.preferences_dialog.close()
        finally:
            PreferencesHarness.stop(application)

    def test_invalid_files_row(self) -> None:
        """The dialog reports the scanned ignored and colliding files."""
        tree = FileSystemPageRepository(FixtureVaults.path("basic")).scan()
        count = len(tree.ignored) + len(tree.collisions)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            window.activate_action("win.preferences", None)
            row = window.invalid_row
            assert isinstance(row, Adw.ActionRow)
            subtitle = row.get_subtitle() or ""
            if count:
                assert f"{count}" in subtitle
            else:
                assert subtitle == "No invalid files"
            assert window.preferences_dialog is not None
            window.preferences_dialog.close()
        finally:
            PreferencesHarness.stop(application)
