# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the sandboxed page preview."""

import pathlib
import time
import uuid
from collections.abc import Mapping

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gio, Gtk, WebKit
from cartapacio.cli import CommandOptions
from cartapacio.plugins.api import (
    Heading,
    Plugin,
    PluginContext,
    PluginManifest,
)
from cartapacio.plugins.builtin import BuiltInPlugins
from cartapacio.preview.renderer import CONTENT_SECURITY_POLICY
from cartapacio.preview.view import PreviewLink, PreviewOptions
from cartapacio.window import CartapacioWindow
from tests.support.glib import pump, wait_until
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults, VaultBuilder

pytestmark = pytest.mark.ui

HOME_INDEX = 3
ROADMAP = "Projects/Roadmap"


class WriteError(OSError):
    """Raised by the test double when a page cannot be written."""

    def __init__(self) -> None:
        """Build the failure with its observable message."""
        super().__init__("disk full")


def evaluate(webview: WebKit.WebView, script: str, timeout: float = 5.0) -> str:
    """Run a script in a WebView and return its string result."""
    results: list[str] = []

    def finished(
        view: WebKit.WebView,
        result: Gio.AsyncResult,
        _user_data: object,
    ) -> None:
        del view
        try:
            results.append(webview.evaluate_javascript_finish(result).to_string())
        except Exception as error:  # noqa: BLE001
            results.append(f"error: {error}")

    webview.evaluate_javascript(script, -1, None, None, None, finished, None)
    deadline = time.monotonic() + timeout
    while not results and time.monotonic() < deadline:
        pump()
        time.sleep(0.01)
    return results[0] if results else ""


def selected_key(window: CartapacioWindow) -> str | None:
    """Return the key selected in the sidebar, if any."""
    model = window.sidebar_model
    selection = window.sidebar_list.get_model()
    if model is None or not isinstance(selection, Gtk.SingleSelection):
        return None
    position = selection.get_selected()
    if position == Gtk.INVALID_LIST_POSITION:
        return None
    row = model.get_row(position)
    if row is None:
        return None
    node = row.get_item()
    return node.key if hasattr(node, "key") else None


class PreviewHarness:
    """Start an isolated application over the basic fixture vault."""

    def __init__(self, vault: pathlib.Path | None = None) -> None:
        """Create isolated settings and an optional vault override."""
        self.factory = MemorySettingsFactory()
        self._vault = vault

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        vault = self._vault if self._vault is not None else FixtureVaults.path("basic")
        application = CartapacioApplication(
            CommandOptions(vault=vault),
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

    def test_same_page_anchor_scrolls_instead_of_navigating(self) -> None:
        """A table-of-contents anchor scrolls the current page."""
        application = self._harness.start()
        try:
            window = PreviewHarness.select(application, HOME_INDEX)
            window.preview_view.show_page(
                "# Home\n\n## Rules of the new library\n",
                "file:///vault/",
                PreviewOptions(toc=True),
            )
            assert wait_until(
                lambda: window.preview_view.webview.get_uri() == "file:///vault/",
            )
            result = window.preview_view.handle_uri(
                "file:///vault/#rules-of-the-new-library",
            )
            assert result is PreviewLink.ANCHOR
            assert wait_until(
                lambda: window.preview_view.webview.get_uri() == "file:///vault/#rules-of-the-new-library",
            )
            assert window.content_title.get_title() == "Home"
        finally:
            PreviewHarness.stop(application)

    def test_cross_directory_link_opens_the_page(self) -> None:
        """A link to a page in another directory opens it."""
        application = self._harness.start()
        try:
            window = PreviewHarness.select(application, HOME_INDEX)
            vault = FixtureVaults.path("basic")
            view = window.preview_view
            view.webview.get_settings().set_enable_javascript(True)
            view.show_page(
                "See [Roadmap](../Projects/Roadmap.md).\n",
                vault.as_uri() + "/",
                PreviewOptions(page_path="w/Child"),
            )
            assert wait_until(lambda: view.webview.get_uri() == vault.as_uri() + "/")
            assert wait_until(
                lambda: evaluate(
                    view.webview,
                    'document.querySelector("a") ? "yes" : "no"',
                )
                == "yes",
            )
            assert 'href="Projects/Roadmap.md"' in view.current_html
            evaluate(view.webview, 'document.querySelector("a").click()')
            assert wait_until(lambda: window.content_title.get_title() == "Roadmap")
            assert wait_until(lambda: selected_key(window) == "Projects/Roadmap")
        finally:
            PreviewHarness.stop(application)

    def test_page_preview_uses_the_wiki_folder_as_its_base(self) -> None:
        """The preview resolves links from the Wiki Folder root."""
        application = self._harness.start()
        try:
            window = PreviewHarness.select(application, HOME_INDEX)
            vault = FixtureVaults.path("basic")
            assert wait_until(
                lambda: window.preview_view.webview.get_uri() == vault.as_uri() + "/",
            )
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

    def test_broken_non_page_link_shows_a_toast(self) -> None:
        """A missing non-page path reports a toast and stays put."""
        application = self._harness.start()
        try:
            window = PreviewHarness.select(application, HOME_INDEX)
            target = FixtureVaults.path("basic") / "Missing.png"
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


class TestMissingPageCreation:
    """Broken page links create their target and open it for editing."""

    def setup_method(self) -> None:
        """Create a writable vault with missing page and non-page links."""
        self.builder = VaultBuilder()
        self.builder.add_section("Projects")
        self.builder.add_page("Projects/Existing", "Existing page.\n")
        self.builder.add_page("Home", "See [Missing](Projects/NewPage.md).\n")
        self.builder.add_page("BadName", "See [Bad](Projects/bad-name.md).\n")
        self.builder.add_page("Asset", "See [Asset](Projects/missing.png).\n")
        self.builder.add_page("Deep", "See [Deep](NewSection/Page.md).\n")
        self.builder.add_page("Directory", "See [Directory](Projects/missing/).\n")
        self.builder.add_page("Case", "See [Case](Projects/existing.md).\n")
        self._harness = PreviewHarness(self.builder.root)

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()
        self.builder.close()

    @staticmethod
    def _click(application: CartapacioApplication, key: str) -> CartapacioWindow:
        """Open a page and click its first link."""
        window = PreviewHarness.window(application)
        window.preview_view.webview.get_settings().set_enable_javascript(True)
        assert window.open_key(key)
        assert wait_until(
            lambda: window.current_node is not None and window.current_node.key == key,
        )
        assert wait_until(
            lambda: evaluate(
                window.preview_view.webview,
                'document.querySelector("a") ? "yes" : "no"',
            )
            == "yes",
        )
        evaluate(window.preview_view.webview, 'document.querySelector("a").click()')
        return window

    def test_broken_link_creates_and_opens_the_page(self) -> None:
        """A missing page link creates the page and opens Edit."""
        application = self._harness.start()
        try:
            window = self._click(application, "Home")
            created = self.builder.root / "Projects" / "NewPage.md"
            assert wait_until(created.is_file)
            assert wait_until(
                lambda: window.current_node is not None and window.current_node.key == "Projects/NewPage",
            )
            assert wait_until(lambda: selected_key(window) == "Projects/NewPage")
            assert wait_until(
                lambda: window.page_page.get_visible_child_name() == "edit",
            )
            text = created.read_text(encoding="utf-8")
            assert "content-type: text/vnd.cartapacio.page+markdown" in text
            assert "# NewPage" in text
            assert window.last_toast == "Page Created"
        finally:
            PreviewHarness.stop(application)

    def test_discard_removes_the_new_page(self) -> None:
        """Discarding a page created by the link deletes it and returns."""
        application = self._harness.start()
        try:
            window = self._click(application, "Home")
            created = self.builder.root / "Projects" / "NewPage.md"
            assert wait_until(created.is_file)
            assert wait_until(
                lambda: window.current_node is not None and window.current_node.key == "Projects/NewPage",
            )
            assert window.discard_edits()
            assert wait_until(lambda: not created.exists())
            assert wait_until(
                lambda: window.current_node is not None and window.current_node.key == "Home",
            )
            assert wait_until(lambda: selected_key(window) == "Home")
            assert window.last_toast == "Page Discarded"
        finally:
            PreviewHarness.stop(application)

    def test_invalid_page_name_is_refused(self) -> None:
        """A destination with an invalid page name is not created."""
        application = self._harness.start()
        try:
            window = self._click(application, "BadName")
            assert wait_until(
                lambda: window.last_toast is not None and window.last_toast.startswith("Could not create page:"),
            )
            assert not (self.builder.root / "Projects" / "bad-name.md").exists()
            assert window.current_node is not None
            assert window.current_node.key == "BadName"
        finally:
            PreviewHarness.stop(application)

    def test_missing_non_page_link_shows_a_toast(self) -> None:
        """A missing non-page target keeps the toast path."""
        application = self._harness.start()
        try:
            window = self._click(application, "Asset")
            assert wait_until(lambda: window.last_toast == "Page not found")
            assert not (self.builder.root / "Projects" / "missing.png").exists()
        finally:
            PreviewHarness.stop(application)

    def test_missing_directory_link_shows_a_toast(self) -> None:
        """A missing directory target is not turned into a page."""
        application = self._harness.start()
        try:
            window = self._click(application, "Directory")
            assert wait_until(lambda: window.last_toast == "Page not found")
            assert not (self.builder.root / "Projects" / "missing.md").exists()
        finally:
            PreviewHarness.stop(application)

    def test_escaped_path_is_not_created(self) -> None:
        """A target outside the Wiki Folder is not created."""
        application = self._harness.start()
        try:
            window = PreviewHarness.window(application)
            outside = self.builder.root.parent / "Outside.md"
            window.preview_view.handle_uri(outside.as_uri())
            assert wait_until(lambda: window.last_toast == "Page not found")
            assert not outside.exists()
            assert not (self.builder.root / "Outside.md").exists()
        finally:
            PreviewHarness.stop(application)

    def test_missing_parent_is_refused(self) -> None:
        """A target under a missing section is not created."""
        application = self._harness.start()
        try:
            window = self._click(application, "Deep")
            assert wait_until(
                lambda: window.last_toast is not None and window.last_toast.startswith("Could not create page:"),
            )
            assert not (self.builder.root / "NewSection").exists()
        finally:
            PreviewHarness.stop(application)

    def test_case_collision_is_refused(self) -> None:
        """A case-only page collision leaves the vault unchanged."""
        application = self._harness.start()
        try:
            window = self._click(application, "Case")
            assert wait_until(
                lambda: window.last_toast is not None and window.last_toast.startswith("Could not create page:"),
            )
            assert not (self.builder.root / "Projects" / "existing.md").exists()
        finally:
            PreviewHarness.stop(application)

    def test_write_failure_is_refused(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed write shows an error and leaves no page."""

        def fail(*_args: object, **_kwargs: object) -> None:
            raise WriteError

        monkeypatch.setattr("cartapacio.window.CreatePage.execute", fail)
        application = self._harness.start()
        try:
            window = self._click(application, "Home")
            assert wait_until(
                lambda: window.last_toast is not None and window.last_toast.startswith("Could not create page:"),
            )
            assert not (self.builder.root / "Projects" / "NewPage.md").exists()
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
        plugin = Plugin(
            manifest=PluginManifest(
                plugin_id="probe",
                name="Probe",
                version="1.0",
            ),
            heading_decorators=(probe,),
        )
        monkeypatch.setattr(BuiltInPlugins, "_PLUGINS", (plugin,))
        application = self._harness.start()
        try:
            PreviewHarness.select(application, HOME_INDEX)
            assert "Home" in probe.page_paths
        finally:
            PreviewHarness.stop(application)
