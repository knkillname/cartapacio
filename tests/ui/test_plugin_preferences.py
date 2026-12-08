# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for per-vault plugin preferences."""

import pathlib
import uuid

import pytest
import yaml

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw
from cartapacio.cli import CommandOptions
from cartapacio.plugins.api import FencedBlock, Plugin, PluginContext, PluginManifest
from cartapacio.plugins.builtin import BuiltInPlugins
from cartapacio.settings import Appearance
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.ui


class AlphaRenderer:
    """Render an alpha fence."""

    info_strings = frozenset({"alpha"})

    def render(self, block: FencedBlock, context: PluginContext) -> str:
        """Return a marked block."""
        del context
        return f'<div class="alpha">{block.content}</div>'


class PluginPreferencesHarness:
    """Start an isolated application over a disposable plugin vault."""

    def __init__(self) -> None:
        """Create a disposable vault and isolated settings."""
        self.builder = VaultBuilder()
        self.builder.add_page("Home", "```alpha\nhello\n```\n")
        self.factory = MemorySettingsFactory()

    @property
    def root(self) -> pathlib.Path:
        """Return the disposable vault root."""
        return self.builder.root

    def write_settings(self, text: str) -> None:
        """Write the vault settings file."""
        (self.root / "cartapacio.yaml").write_text(text, encoding="utf-8")

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        settings = self.factory.create()
        settings.appearance = Appearance.LIGHT
        application = CartapacioApplication(
            CommandOptions(vault=self.root),
            application_id=f"io.github.knkillname.CartapacioPlugins{uuid.uuid4().hex}",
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

    @staticmethod
    def plugin(
        plugin_id: str,
        *,
        renderer: AlphaRenderer | None = None,
        api_version: int = 1,
        capabilities: frozenset[str] = frozenset({"preview"}),
    ) -> Plugin:
        """Build a test plugin."""
        return Plugin(
            manifest=PluginManifest(
                plugin_id=plugin_id,
                name=plugin_id.title(),
                version="1.2",
                api_version=api_version,
                description=f"{plugin_id} test plugin",
                capabilities=capabilities,
            ),
            fenced_blocks=() if renderer is None else (renderer,),
        )


class TestPluginPreferences:
    """Plugin switches are per vault, immediate, and diagnosable."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = PluginPreferencesHarness()

    def teardown_method(self) -> None:
        """Reset appearance and remove temporary state."""
        Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.DEFAULT)
        self._harness.close()

    def install(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """Install two built-in plugins for the test."""
        alpha = self._harness.plugin("alpha", renderer=AlphaRenderer())
        beta = self._harness.plugin("beta")
        monkeypatch.setattr(BuiltInPlugins, "_PLUGINS", (alpha, beta))

    def test_dialog_lists_plugin_metadata(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """The dialog lists every built-in with version, API, and state."""
        self.install(monkeypatch)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.wiki-settings", None)
            assert isinstance(window.vault_settings_dialog, Adw.PreferencesDialog)
            assert set(window.plugin_switch_rows) == {"alpha", "beta"}
            subtitle = window.plugin_switch_rows["alpha"].get_subtitle() or ""
            assert "Version 1.2" in subtitle
            assert "API 1" in subtitle
            assert "Capabilities: preview" in subtitle
            if window.vault_settings_dialog is not None:
                window.vault_settings_dialog.close()
        finally:
            PluginPreferencesHarness.stop(application)

    def test_toggle_persists_and_refreshes(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """Turning a plugin off writes the file and updates the preview."""
        self.install(monkeypatch)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Home")
            assert '<div class="alpha">hello\n</div>' in window.preview_view.current_html
            window.activate_action("win.wiki-settings", None)
            window.plugin_switch_rows["alpha"].set_active(False)
            data = yaml.safe_load(
                (self._harness.root / "cartapacio.yaml").read_text(encoding="utf-8"),
            )
            assert data["plugins"]["disabled"] == ["alpha"]
            assert "alpha" not in {plugin.manifest.plugin_id for plugin in window.preview_view.plugin_host.plugins}
            assert '<div class="alpha">' not in window.preview_view.current_html
            assert 'class="language-alpha"' in window.preview_view.current_html
            if window.vault_settings_dialog is not None:
                window.vault_settings_dialog.close()
        finally:
            PluginPreferencesHarness.stop(application)

    def test_diagnostics_show_failures(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A rejected plugin appears in the diagnostics view."""
        broken = self._harness.plugin("broken", api_version=99)
        monkeypatch.setattr(BuiltInPlugins, "_PLUGINS", (broken,))
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            window.activate_action("win.wiki-settings", None)
            row = window.plugin_diagnostics_row
            assert row is not None
            assert "1 plugin error" in (row.get_subtitle() or "")
            button = window.plugin_diagnostics_button
            assert button is not None
            button.emit("clicked")
            dialog = window.plugin_diagnostics_dialog
            assert isinstance(dialog, Adw.AlertDialog)
            assert "broken" in dialog.get_body()
            assert "requires plugin API 99" in dialog.get_body()
            dialog.close()
            if window.vault_settings_dialog is not None:
                window.vault_settings_dialog.close()
        finally:
            PluginPreferencesHarness.stop(application)

    def test_invalid_plugins_section_warns_and_opens(
        self,
    ) -> None:
        """A malformed plugins section still opens the vault."""
        self._harness.write_settings("schema-version: 1\nplugins: [alpha]\n")
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.vault_settings is not None
            assert window.vault_settings.disabled_plugins == frozenset()
            assert window.last_toast is not None
            assert "Wiki Folder settings" in window.last_toast
            assert window.open_key("Home")
        finally:
            PluginPreferencesHarness.stop(application)

    def test_empty_diagnostics_message(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A clean host reports that there are no plugin errors."""
        self.install(monkeypatch)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            window.activate_action("win.wiki-settings", None)
            row = window.plugin_diagnostics_row
            assert row is not None
            assert row.get_subtitle() == "No plugin errors were reported."
            if window.vault_settings_dialog is not None:
                window.vault_settings_dialog.close()
        finally:
            PluginPreferencesHarness.stop(application)
