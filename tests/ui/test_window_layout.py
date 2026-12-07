# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the adaptive two-pane window layout."""

import pathlib
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.settings import CartapacioSettings
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui


class LayoutHarness:
    """Start isolated applications with or without a vault."""

    def __init__(self) -> None:
        """Create isolated settings."""
        self.factory = MemorySettingsFactory()

    def start(
        self,
        vault: pathlib.Path | None = None,
        settings: CartapacioSettings | None = None,
    ) -> CartapacioApplication:
        """Register and activate an application."""
        application = CartapacioApplication(
            CommandOptions(vault=vault),
            application_id=f"io.github.knkillname.CartapacioLayout{uuid.uuid4().hex}",
            settings=settings or self.factory.create(),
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


class TestWindowLayout:
    """The shell exposes the two-pane and placeholder contract."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = LayoutHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_no_vault_shows_welcome(self) -> None:
        """A fresh launch shows the welcome page and Open Folder action."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert isinstance(window.split_view, Adw.NavigationSplitView)
            assert window.content_stack.get_visible_child_name() == "welcome"
            assert window.status_page.get_title() == "Cartapacio"
            assert window.status_page.get_description() == "Open a Wiki Folder to begin"
            assert window.lookup_action("open-folder") is not None
            child = window.status_page.get_child()
            assert isinstance(child, Gtk.Button)
            assert child.get_label() == "Open Folder"
        finally:
            self._harness.stop(application)

    def test_fixture_vault_shows_no_selection(self) -> None:
        """A real vault loads and shows the no-selection placeholder."""
        application = self._harness.start(FixtureVaults.path("basic"))
        try:
            window = self._harness.window(application)
            assert window.vault == FixtureVaults.path("basic").resolve()
            assert window.content_stack.get_visible_child_name() == "no-selection"
            assert window.no_selection_page.get_title() == "No Page Selected"
        finally:
            self._harness.stop(application)

    def test_placeholders_can_be_selected(self) -> None:
        """Section and page placeholders are exposed for later changes."""
        application = self._harness.start(FixtureVaults.path("basic"))
        try:
            window = self._harness.window(application)
            window.show_section_placeholder()
            assert window.content_stack.get_visible_child_name() == "section"
            window.show_page_placeholder()
            assert window.content_stack.get_visible_child_name() == "page"
        finally:
            self._harness.stop(application)

    def test_sidebar_toggle_action(self) -> None:
        """The sidebar toggle changes the visible pane."""
        application = self._harness.start(FixtureVaults.path("basic"))
        try:
            window = self._harness.window(application)
            assert window.lookup_action("toggle-sidebar") is not None
            window.split_view.set_show_content(False)
            assert window.activate_action("win.toggle-sidebar", None)
            assert window.split_view.get_show_content()
        finally:
            self._harness.stop(application)

    def test_missing_vault_keeps_welcome(self) -> None:
        """An invalid path does not pretend to be a loaded vault."""
        application = self._harness.start(pathlib.Path("/tmp/does-not-exist-cartapacio"))
        try:
            window = self._harness.window(application)
            assert window.vault is None
            assert window.content_stack.get_visible_child_name() == "welcome"
        finally:
            self._harness.stop(application)
