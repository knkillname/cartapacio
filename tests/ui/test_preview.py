# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the sandboxed page preview."""

import pathlib
import uuid
from collections.abc import Mapping

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gio, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.plugins.api import (
    Heading,
    Plugin,
    PluginContext,
    PluginManifest,
)
from cartapacio.plugins.builtin import BuiltInPlugins
from cartapacio.plugins.host import PluginHost
from cartapacio.preview.renderer import CONTENT_SECURITY_POLICY
from cartapacio.preview.view import PreviewOptions
from cartapacio.window import CartapacioWindow
from tests.support.glib import wait_until
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

HOME_INDEX = 3
ROADMAP = "Projects/Roadmap"


class PreviewHarness:
    """Start an isolated application over the basic fixture vault."""

    def __init__(self) -> None:
        """Create isolated settings."""
        self.factory = MemorySettingsFactory()

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=FixtureVaults.path("basic")),
            application_id=f"io.github.knkillname.CartapacioPreview{uuid.uuid4().hex}",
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
    def select(application: CartapacioApplication, index: int) -> CartapacioWindow:
        """Select a sidebar row and return the window."""
        window = PreviewHarness.window(application)
        selection = window.sidebar_list.get_model()
        assert isinstance(selection, Gtk.SingleSelection)
        selection.set_selected(index)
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


class TestPreviewView:
    """The page state renders a sandboxed preview by default."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = PreviewHarness()

    def teardown_method(self) -> None:
        """Reset the colour scheme and remove the schema."""
        Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.DEFAULT)
        self._harness.close()

    def test_page_renders_as_preview(self) -> None:
        """Selecting a page shows rendered HTML in the page state."""
        application = self._harness.start()
        try:
            window = PreviewHarness.select(application, HOME_INDEX)
            assert window.content_stack.get_visible_child_name() == "page"
            assert "<h1>Home</h1>" in window.preview_view.current_html
            assert "Welcome to the fixture wiki." in window.preview_view.current_html
        finally:
            PreviewHarness.stop(application)

    def test_webview_fills_the_preview_pane(self) -> None:
        """The WebView is allocated the preview pane's full height."""
        application = self._harness.start()
        try:
            window = PreviewHarness.select(application, HOME_INDEX)
            assert wait_until(lambda: window.preview_view.webview.get_height() > 0)
            assert window.preview_view.webview.get_width() > 0
        finally:
            PreviewHarness.stop(application)

    def test_javascript_is_disabled(self) -> None:
        """The WebView settings disable scripts."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            settings = window.preview_view.webview.get_settings()
            assert not settings.get_enable_javascript()
            assert not settings.get_enable_javascript_markup()
        finally:
            PreviewHarness.stop(application)

    def test_remote_resources_are_blocked(self) -> None:
        """The rendered document carries the restrictive CSP."""
        application = self._harness.start()
        try:
            window = PreviewHarness.select(application, HOME_INDEX)
            html = window.preview_view.current_html
            assert CONTENT_SECURITY_POLICY in html
            assert "img-src file: data:" in html
        finally:
            PreviewHarness.stop(application)

    def test_dark_mode_is_reflected(self) -> None:
        """The preview follows the Adwaita dark preference."""
        application = self._harness.start()
        try:
            Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.FORCE_DARK)
            window = PreviewHarness.select(application, HOME_INDEX)
            assert "markdown-body dark" in window.preview_view.current_html
            assert window.preview_appearance[0]
        finally:
            PreviewHarness.stop(application)

    def test_high_contrast_flag_is_applied(self) -> None:
        """The renderer accepts a high-contrast appearance."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            window.preview_view.show_page(
                "# Title\n",
                "file:///vault/",
                PreviewOptions(high_contrast=True),
            )
            assert "high-contrast" in window.preview_view.current_html
        finally:
            PreviewHarness.stop(application)


class TestPreviewLinks:
    """Internal, external, and broken links have distinct behavior."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = PreviewHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_internal_link_navigates(self) -> None:
        """A local file link opens the matching page."""
        application = self._harness.start()
        try:
            window = PreviewHarness.select(application, HOME_INDEX)
            target = FixtureVaults.path("basic") / f"{ROADMAP}.md"
            window.preview_view.handle_uri(target.as_uri())
            assert window.content_title.get_title() == "Roadmap"
            assert window.content_stack.get_visible_child_name() == "page"
            assert "<h1>Roadmap</h1>" in window.preview_view.current_html
        finally:
            PreviewHarness.stop(application)

    def test_external_link_opens_browser(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """An HTTP link is handed to the default application."""
        opened: list[str] = []

        def record(uri: str, _context: object) -> bool:
            opened.append(uri)
            return True

        monkeypatch.setattr(Gio.AppInfo, "launch_default_for_uri", record)
        application = self._harness.start()
        try:
            window = PreviewHarness.select(application, HOME_INDEX)
            window.preview_view.handle_uri("https://example.com/docs")
            assert opened == ["https://example.com/docs"]
        finally:
            PreviewHarness.stop(application)

    def test_broken_link_shows_a_toast(self) -> None:
        """A missing local page reports a toast and stays put."""
        application = self._harness.start()
        try:
            window = PreviewHarness.select(application, HOME_INDEX)
            target = FixtureVaults.path("basic") / "Missing.md"
            window.preview_view.handle_uri(target.as_uri())
            assert window.last_toast == "Page not found"
            assert window.content_title.get_title() == "Home"
        finally:
            PreviewHarness.stop(application)

    def test_external_and_unknown_schemes(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """Mail links are external and unknown schemes are ignored."""
        opened: list[str] = []

        def record(uri: str, _context: object) -> bool:
            opened.append(uri)
            return True

        monkeypatch.setattr(Gio.AppInfo, "launch_default_for_uri", record)
        application = self._harness.start()
        try:
            window = PreviewHarness.select(application, HOME_INDEX)
            assert (
                window.preview_view.handle_uri(
                    "mailto:someone@example.com",
                ).value
                == "external"
            )
            assert window.preview_view.handle_uri("about:blank").value == "ignored"
            assert opened == ["mailto:someone@example.com"]
        finally:
            PreviewHarness.stop(application)

    def test_root_style_link_resolves_inside_the_vault(self) -> None:
        """A root-style link maps back to a vault page."""
        application = self._harness.start()
        try:
            window = PreviewHarness.select(application, HOME_INDEX)
            window.preview_view.handle_uri(
                pathlib.Path("/Projects/Roadmap.md").as_uri(),
            )
            assert window.content_title.get_title() == "Roadmap"
        finally:
            PreviewHarness.stop(application)


class PagePathProbe:
    """Record the page path passed to a heading decoration."""

    def __init__(self) -> None:
        """Start with no observations."""
        self.page_paths: list[str] = []

    def decorate(
        self,
        heading: Heading,
        context: PluginContext,
    ) -> Mapping[str, str]:
        """Record the path and leave the heading unchanged."""
        del heading
        self.page_paths.append(context.page_path)
        return {}


class TestPluginPreviewIntegration:
    """The window builds the preview with the built-in plugin host."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = PreviewHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_preview_uses_the_built_in_host(self) -> None:
        """The preview exposes the built-in registry and keeps scripts off."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.preview_view.plugin_host.plugins == BuiltInPlugins.plugins()
            settings = window.preview_view.webview.get_settings()
            assert not settings.get_enable_javascript()
        finally:
            PreviewHarness.stop(application)

    def test_preview_passes_the_selected_page_path(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A preview refresh sends the current page key to plugin hooks."""
        probe = PagePathProbe()
        host = PluginHost(
            (
                Plugin(
                    manifest=PluginManifest(
                        plugin_id="probe",
                        name="Probe",
                        version="1.0",
                    ),
                    heading_decorators=(probe,),
                ),
            ),
        )
        monkeypatch.setattr(
            "cartapacio.preview.view.BuiltInPlugins.host",
            lambda _disabled=frozenset(): host,
        )
        application = self._harness.start()
        try:
            PreviewHarness.select(application, HOME_INDEX)
            assert "Home" in probe.page_paths
        finally:
            PreviewHarness.stop(application)
