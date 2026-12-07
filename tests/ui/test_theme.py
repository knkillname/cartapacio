# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for theme, dark mode, and high-contrast previews."""

import pathlib
import shutil
import tempfile
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.settings import Appearance
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

HOME_INDEX = 3


class ThemeHarness:
    """Start an isolated application with a writable fixture copy."""

    def __init__(self) -> None:
        """Create isolated settings and a writable vault copy."""
        self.factory = MemorySettingsFactory()
        self._directory = tempfile.TemporaryDirectory()
        self.vault = pathlib.Path(self._directory.name) / "basic"
        shutil.copytree(FixtureVaults.path("basic"), self.vault)

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=self.vault),
            application_id=f"io.github.knkillname.CartapacioTheme{uuid.uuid4().hex}",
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

    def select_home(self, application: CartapacioApplication) -> CartapacioWindow:
        """Select the Home page."""
        window = self.window(application)
        selection = window.sidebar_list.get_model()
        assert isinstance(selection, Gtk.SingleSelection)
        selection.set_selected(HOME_INDEX)
        return window

    @staticmethod
    def stop(application: CartapacioApplication) -> None:
        """Destroy the window and quit."""
        window = application.get_active_window()
        if window is not None:
            window.destroy()
        application.quit()

    def close(self) -> None:
        """Remove the temporary schema and vault copy."""
        self.factory.close()
        self._directory.cleanup()


class TestTheme:
    """The chrome and preview follow the selected appearance."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = ThemeHarness()

    def teardown_method(self) -> None:
        """Reset the global colour scheme and remove the vault."""
        Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.DEFAULT)
        self._harness.close()

    def test_preview_follows_dark_mode(self) -> None:
        """The preview receives the dark class when the chrome is dark."""
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.FORCE_DARK)
            window.refresh_preview_appearance()
            assert "markdown-body dark" in window.preview_view.current_html
        finally:
            ThemeHarness.stop(application)

    def test_high_contrast_preview_classes_and_semantic_colours(self) -> None:
        """High contrast adds its class and the CSS uses semantic variables."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            html = window.preview_view.render(
                "# Title\n\n[Link](Home.md)\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n```python\nprint(1)\n```\n\n![pic](Home/pic.png)\n",
                dark=True,
                high_contrast=True,
            )
            assert "markdown-body dark high-contrast" in html
            assert "var(--bg)" in html
            assert "var(--fg)" in html
            assert "text-decoration: underline" in html
            assert "a:focus" in html
            assert "<table>" in html
            assert 'class="language-python"' in html
            assert "img { max-width" in html
            assert "overflow-x: auto" in html
        finally:
            ThemeHarness.stop(application)

    def test_preferences_appearance_keeps_preview_in_sync(self) -> None:
        """Selecting Light applies the scheme and re-renders the preview."""
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            assert window.activate_action("win.preferences", None)
            combo = window.appearance_combo
            assert isinstance(combo, Adw.ComboRow)
            combo.set_selected(1)
            assert application.settings.appearance is Appearance.LIGHT
            assert Adw.StyleManager.get_default().get_color_scheme() is Adw.ColorScheme.FORCE_LIGHT
            assert "markdown-body" in window.preview_view.current_html
            assert " dark" not in window.preview_view.current_html.split("markdown-body", 1)[1].split('"', 1)[0]
            if window.preferences_dialog is not None:
                window.preferences_dialog.close()
        finally:
            ThemeHarness.stop(application)
