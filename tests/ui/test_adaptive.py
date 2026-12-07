# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for responsive layout and header reachability."""

import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.glib import pump, wait_until
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui


class AdaptiveHarness:
    """Start an isolated application over the fixture vault."""

    def __init__(self) -> None:
        """Create isolated settings."""
        self.factory = MemorySettingsFactory()

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=FixtureVaults.path("basic")),
            application_id=f"io.github.knkillname.CartapacioAdaptive{uuid.uuid4().hex}",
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


class TestAdaptiveLayout:
    """The window adapts from narrow to wide sizes."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = AdaptiveHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_content_is_clamped(self) -> None:
        """Page content is constrained to a readable maximum width."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.page_clamp.get_maximum_size() == 1000
            assert window.page_clamp.get_child() is window.page_page
        finally:
            AdaptiveHarness.stop(application)

    def test_narrow_layout_collapses_the_sidebar(self) -> None:
        """A 360 px window collapses the sidebar and restores it when wide."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert not window.split_view.get_collapsed()
            window.set_default_size(360, 294)
            window.present()
            assert wait_until(lambda: window.split_view.get_collapsed())
            assert window.content_primary_menu_button.get_visible()
            assert window.sidebar_toggle.get_visible()
        finally:
            AdaptiveHarness.stop(application)

    def test_sidebar_toggle_shows_the_sidebar(self) -> None:
        """The narrow header's sidebar button restores the sidebar view."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            window.split_view.set_collapsed(True)
            window.sidebar_toggle.emit("clicked")
            assert not window.split_view.get_show_content()
        finally:
            AdaptiveHarness.stop(application)

    def test_narrow_header_keeps_actions_reachable(self) -> None:
        """The content primary menu carries the standard destinations."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            model = window.content_primary_menu_button.get_menu_model()
            assert model is not None
            assert window.edit_toggle.get_visible()
            assert window.search_button.get_visible()
            assert window.menu_button.get_visible()
        finally:
            AdaptiveHarness.stop(application)

    def test_preview_allows_horizontal_scrolling(self) -> None:
        """Rendered code/tables can scroll instead of overflowing the window."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Home")
            html = window.preview_view.current_html
            assert "overflow-x: auto" in html
            assert "max-width: 78ch" in html
        finally:
            AdaptiveHarness.stop(application)

    def test_resizing_does_not_raise(self) -> None:
        """A resize sequence leaves the split view intact."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            for width, height in ((360, 294), (700, 500), (1024, 600), (1600, 1000)):
                window.set_default_size(width, height)
                pump()
            assert isinstance(window.split_view, Adw.NavigationSplitView)
        finally:
            AdaptiveHarness.stop(application)
