# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for per-user local plugin installation and consent."""

import os
import pathlib
import tempfile
import uuid

import pytest
import yaml

from cartapacio.app import CartapacioApplication
from cartapacio.cli import CommandOptions
from cartapacio.plugins.local import LocalPluginError
from cartapacio.settings import Appearance
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.ui

PLUGIN_SOURCE = """
from cartapacio.plugins.api import FencedBlock, Plugin, PluginContext, PluginManifest


class Renderer:
    info_strings = frozenset({{"alpha"}})

    def render(self, block: FencedBlock, context: PluginContext) -> str:
        del context
        return f'<div class="alpha">{{block.content}}</div>'


PLUGIN = Plugin(
    manifest=PluginManifest(
        plugin_id="{plugin_id}",
        name="{name}",
        version="1.0",
        author="Tester",
        capabilities=frozenset({{"fenced-blocks"}}),
    ),
    fenced_blocks=(Renderer(),),
)
"""

CRASHING_SOURCE = """
from cartapacio.plugins.api import FencedBlock, Plugin, PluginContext, PluginManifest


class Renderer:
    info_strings = frozenset({{"alpha"}})

    def render(self, block: FencedBlock, context: PluginContext) -> str:
        del block, context
        raise RuntimeError("boom")


PLUGIN = Plugin(
    manifest=PluginManifest(
        plugin_id="{plugin_id}",
        name="Crash",
        version="1.0",
        author="Tester",
        capabilities=frozenset({{"fenced-blocks"}}),
    ),
    fenced_blocks=(Renderer(),),
)
"""


class LocalPlugins:
    """Write local plugin directories for UI tests."""

    @staticmethod
    def write(
        root: pathlib.Path,
        *,
        plugin_id: str = "example",
        name: str = "Example",
        api_version: int = 1,
        source: str = PLUGIN_SOURCE,
    ) -> pathlib.Path:
        """Write one plugin and return its directory."""
        path = root / plugin_id
        path.mkdir(parents=True)
        manifest = {
            "id": plugin_id,
            "name": name,
            "author": "Tester",
            "version": "1.0",
            "api-version": api_version,
            "description": "A test plugin",
            "entry": "plugin.py",
            "capabilities": ["fenced-blocks"],
        }
        (path / "plugin.yaml").write_text(yaml.safe_dump(manifest), encoding="utf-8")
        (path / "plugin.py").write_text(
            source.format(plugin_id=plugin_id, name=name),
            encoding="utf-8",
        )
        return path


class LocalHarness:
    """Start an isolated application with a private per-user plugin folder."""

    def __init__(self) -> None:
        """Create the private data folder and the primary vault."""
        self._data = tempfile.TemporaryDirectory()
        self._previous_data = os.environ.get("XDG_DATA_HOME")
        os.environ["XDG_DATA_HOME"] = self._data.name
        self.plugin_root = pathlib.Path(self._data.name) / "cartapacio" / "plugins"
        self.source_root = pathlib.Path(self._data.name) / "sources"
        self.source_root.mkdir()
        self.builder = self._vault()
        self.extra_builders: list[VaultBuilder] = []
        self.factory = MemorySettingsFactory()

    def _vault(self) -> VaultBuilder:
        """Return a vault with a page that uses the alpha fence."""
        builder = VaultBuilder()
        builder.add_page("Home", "```alpha\nhello\n```\n")
        return builder

    def second_vault(self) -> VaultBuilder:
        """Create a second vault for per-vault checks."""
        builder = self._vault()
        self.extra_builders.append(builder)
        return builder

    def start(self, vault: pathlib.Path | None = None) -> CartapacioApplication:
        """Register and activate the application."""
        settings = self.factory.create()
        settings.appearance = Appearance.LIGHT
        application = CartapacioApplication(
            CommandOptions(vault=vault if vault is not None else self.builder.root),
            application_id=f"io.github.knkillname.CartapacioLocal{uuid.uuid4().hex}",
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

    def open_settings(self, application: CartapacioApplication) -> CartapacioWindow:
        """Open the vault settings dialog and return the window."""
        window = self.window(application)
        assert window.activate_action("win.wiki-settings", None)
        return window

    def enable(self, window: CartapacioWindow, plugin_id: str = "example") -> None:
        """Enable a plugin through the consent dialog."""
        row = window.local_switch_rows[plugin_id]
        row.set_active(True)
        dialog = window.plugin_consent_dialog
        assert dialog is not None
        dialog.emit("response", "enable")

    def close(self) -> None:
        """Remove temporary state and restore the data folder."""
        self.builder.close()
        for builder in self.extra_builders:
            builder.close()
        self.factory.close()
        self._data.cleanup()
        if self._previous_data is None:
            os.environ.pop("XDG_DATA_HOME", None)
        else:
            os.environ["XDG_DATA_HOME"] = self._previous_data


class TestDefaultState:
    """Local plugins are discovered but disabled until consent."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = LocalHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_lists_a_discovered_plugin_off(self) -> None:
        """A valid installed plugin appears with an off switch."""
        LocalPlugins.write(self._harness.plugin_root)
        application = self._harness.start()
        try:
            window = self._harness.open_settings(application)
            row = window.local_switch_rows["example"]
            assert not row.get_active()
            assert "Off" in (row.get_subtitle() or "")
            assert "Author" not in (row.get_subtitle() or "")
            assert all(plugin.manifest.plugin_id != "example" for plugin in window.preview_view.plugin_host.plugins)
        finally:
            LocalHarness.stop(application)

    def test_plugin_is_not_active_in_the_preview(self) -> None:
        """The fence renders as a normal code block before consent."""
        LocalPlugins.write(self._harness.plugin_root)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Home")
            assert '<div class="alpha">' not in window.preview_view.current_html
            assert "language-alpha" in window.preview_view.current_html
        finally:
            LocalHarness.stop(application)


class TestConsent:
    """Enabling requires the full consent dialog."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = LocalHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_consent_names_identity_and_privileges(self) -> None:
        """The dialog names the plugin, author, version, capabilities, and risk."""
        LocalPlugins.write(self._harness.plugin_root)
        application = self._harness.start()
        try:
            window = self._harness.open_settings(application)
            window.local_switch_rows["example"].set_active(True)
            dialog = window.plugin_consent_dialog
            assert dialog is not None
            body = dialog.get_body()
            assert "Name: Example" in body
            assert "Author: Tester" in body
            assert "Version: 1.0" in body
            assert "Capabilities: fenced-blocks" in body
            assert "in-process" in body
            assert "privileges" in body
        finally:
            LocalHarness.stop(application)

    def test_cancel_keeps_the_plugin_off(self) -> None:
        """Declining consent writes no enabled list."""
        LocalPlugins.write(self._harness.plugin_root)
        application = self._harness.start()
        try:
            window = self._harness.open_settings(application)
            row = window.local_switch_rows["example"]
            row.set_active(True)
            dialog = window.plugin_consent_dialog
            assert dialog is not None
            dialog.emit("response", "cancel")
            assert not row.get_active()
            path = self._harness.builder.root / "cartapacio.yaml"
            if path.exists():
                data = yaml.safe_load(path.read_text(encoding="utf-8"))
                assert "enabled" not in data.get("plugins", {})
        finally:
            LocalHarness.stop(application)

    def test_enable_persists_and_activates(self) -> None:
        """Confirming consent stores the identifier and applies the plugin."""
        LocalPlugins.write(self._harness.plugin_root)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Home")
            window.activate_action("win.wiki-settings", None)
            self._harness.enable(window)
            assert window.local_switch_rows["example"].get_active()
            data = yaml.safe_load(
                (self._harness.builder.root / "cartapacio.yaml").read_text(encoding="utf-8"),
            )
            assert data["plugins"]["enabled"] == ["example"]
            assert '<div class="alpha">hello' in window.preview_view.current_html
        finally:
            LocalHarness.stop(application)

    def test_disable_removes_the_contribution(self) -> None:
        """Turning the switch off removes the enabled identifier."""
        LocalPlugins.write(self._harness.plugin_root)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Home")
            window.activate_action("win.wiki-settings", None)
            self._harness.enable(window)
            window.local_switch_rows["example"].set_active(False)
            data = yaml.safe_load(
                (self._harness.builder.root / "cartapacio.yaml").read_text(encoding="utf-8"),
            )
            assert "enabled" not in data.get("plugins", {})
            assert '<div class="alpha">' not in window.preview_view.current_html
        finally:
            LocalHarness.stop(application)

    def test_plugin_is_enabled_per_vault(self) -> None:
        """A second vault still lists the installed plugin as off."""
        LocalPlugins.write(self._harness.plugin_root)
        first = self._harness.start()
        try:
            window = self._harness.open_settings(first)
            self._harness.enable(window)
        finally:
            LocalHarness.stop(first)
        second_builder = self._harness.second_vault()
        second = self._harness.start(second_builder.root)
        try:
            window = self._harness.open_settings(second)
            assert not window.local_switch_rows["example"].get_active()
        finally:
            LocalHarness.stop(second)


class TestInstallAndRemove:
    """Install and remove flows update the per-user folder and host."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = LocalHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_install_adds_a_disabled_plugin(self) -> None:
        """Installing copies the plugin and leaves it off."""
        source = LocalPlugins.write(self._harness.source_root)
        application = self._harness.start()
        try:
            window = self._harness.open_settings(application)
            record = window.install_local_plugin(source)
            assert record.valid
            assert (self._harness.plugin_root / "example" / "plugin.yaml").is_file()
            assert "example" in window.local_switch_rows
            assert not window.local_switch_rows["example"].get_active()
        finally:
            LocalHarness.stop(application)

    def test_duplicate_install_is_rejected(self) -> None:
        """Installing the same plugin twice fails readably."""
        source = LocalPlugins.write(self._harness.source_root)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            window.install_local_plugin(source)
            with pytest.raises(LocalPluginError):
                window.install_local_plugin(source)
        finally:
            LocalHarness.stop(application)

    def test_remove_deletes_and_deactivates(self) -> None:
        """Removing an enabled plugin removes its row and contributions."""
        LocalPlugins.write(self._harness.plugin_root)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Home")
            window.activate_action("win.wiki-settings", None)
            self._harness.enable(window)
            window.remove_local_plugin("example")
            assert not (self._harness.plugin_root / "example").exists()
            assert "example" not in window.local_switch_rows
            assert '<div class="alpha">' not in window.preview_view.current_html
        finally:
            LocalHarness.stop(application)


class TestDiagnostics:
    """Invalid and crashing plugins stay visible and isolated."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = LocalHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_incompatible_api_is_rejected(self) -> None:
        """An incompatible plugin is unavailable with a readable diagnostic."""
        LocalPlugins.write(self._harness.plugin_root, api_version=99)
        application = self._harness.start()
        try:
            window = self._harness.open_settings(application)
            row = window.local_switch_rows["example"]
            assert not row.get_sensitive()
            assert "requires plugin API 99" in (row.get_subtitle() or "")
            diagnostics = window.plugin_diagnostics_row
            assert diagnostics is not None
            assert "1 plugin error" in (diagnostics.get_subtitle() or "")
            button = window.plugin_diagnostics_button
            assert button is not None
            button.emit("clicked")
            dialog = window.plugin_diagnostics_dialog
            assert dialog is not None
            assert "requires plugin API 99" in dialog.get_body()
        finally:
            LocalHarness.stop(application)

    def test_crashing_renderer_keeps_the_page(self) -> None:
        """A render failure shows an inline warning and keeps the page."""
        LocalPlugins.write(self._harness.plugin_root, source=CRASHING_SOURCE)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Home")
            window.activate_action("win.wiki-settings", None)
            self._harness.enable(window)
            html = window.preview_view.current_html
            assert "<h1>Home</h1>" in html
            assert "Plugin error" in html
            assert "boom" in html
        finally:
            LocalHarness.stop(application)
