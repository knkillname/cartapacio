# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for visible per-vault settings."""

import pathlib
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw
from cartapacio.cli import CommandOptions
from cartapacio.settings import Appearance
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.ui


class VaultSettingsHarness:
    """Start an isolated application over a disposable settings vault."""

    def __init__(self) -> None:
        """Create a disposable vault and isolated settings."""
        self.builder = VaultBuilder()
        self.builder.add_page("Home", "Welcome.")
        self.factory = MemorySettingsFactory()

    @property
    def root(self) -> pathlib.Path:
        """Return the disposable vault root."""
        return self.builder.root

    def write_settings(self, text: str) -> None:
        """Write the vault settings file."""
        (self.root / "cartapacio.yaml").write_text(text, encoding="utf-8")

    def start(
        self,
        appearance: Appearance = Appearance.FOLLOW_SYSTEM,
    ) -> CartapacioApplication:
        """Register and activate the application."""
        settings = self.factory.create()
        settings.appearance = appearance
        application = CartapacioApplication(
            CommandOptions(vault=self.root),
            application_id=f"io.github.knkillname.CartapacioVault{uuid.uuid4().hex}",
            settings=settings,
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
        """Remove the temporary vault and schema."""
        self.builder.close()
        self.factory.close()


class TestVaultSettings:
    """Vault overrides apply without blocking the vault."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = VaultSettingsHarness()

    def teardown_method(self) -> None:
        """Reset appearance and remove temporary state."""
        Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.DEFAULT)
        self._harness.close()

    def test_vault_override_wins_over_app_default(self) -> None:
        """A dark vault override applies over a light app default."""
        self._harness.write_settings("schema-version: 1\nappearance: dark\n")
        application = self._harness.start(Appearance.LIGHT)
        try:
            window = self._harness.window(application)
            assert window.effective_appearance is Appearance.DARK
            assert window.vault_settings is not None
            assert window.vault_settings.appearance is Appearance.DARK
            assert Adw.StyleManager.get_default().get_dark()
        finally:
            VaultSettingsHarness.stop(application)

    def test_invalid_file_opens_with_a_warning(self) -> None:
        """A malformed file still opens the vault and reports a warning."""
        self._harness.write_settings("appearance: [\n")
        application = self._harness.start(Appearance.LIGHT)
        try:
            window = self._harness.window(application)
            assert window.effective_appearance is Appearance.LIGHT
            assert window.vault_settings_warnings
            assert window.last_toast is not None
            assert "Wiki Folder settings" in window.last_toast
            assert window.open_key("Home")
        finally:
            VaultSettingsHarness.stop(application)

    def test_appearance_preference_keeps_the_vault_override(self) -> None:
        """Changing the app default does not override the vault file."""
        self._harness.write_settings("schema-version: 1\nappearance: light\n")
        application = self._harness.start(Appearance.DARK)
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.preferences", None)
            combo = window.appearance_combo
            assert isinstance(combo, Adw.ComboRow)
            combo.set_selected(0)
            assert application.settings.appearance is Appearance.FOLLOW_SYSTEM
            assert window.effective_appearance is Appearance.LIGHT
            assert Adw.StyleManager.get_default().get_color_scheme() is Adw.ColorScheme.FORCE_LIGHT
            if window.preferences_dialog is not None:
                window.preferences_dialog.close()
        finally:
            VaultSettingsHarness.stop(application)

    def test_resizing_does_not_rewrite_the_file(self) -> None:
        """High-churn window state stays out of the vault file."""
        self._harness.write_settings("schema-version: 1\nappearance: dark\n")
        path = self._harness.root / "cartapacio.yaml"
        before = path.read_text(encoding="utf-8")
        application = self._harness.start(Appearance.LIGHT)
        try:
            window = self._harness.window(application)
            window.set_default_size(1200, 900)
            assert path.read_text(encoding="utf-8") == before
        finally:
            VaultSettingsHarness.stop(application)
