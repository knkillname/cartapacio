# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for alias navigation and redirect handling."""

import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.cli import CommandOptions
from cartapacio.settings import Appearance
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.ui

ALIASES = ("aliases: [Start, Home]",)


class NavigationHarness:
    """Start an isolated application over a vault with aliases and redirects."""

    def __init__(self) -> None:
        """Write the pages and isolated settings."""
        self.builder = VaultBuilder()
        self.builder.add_page("Target", "The canonical page.\n", extra=ALIASES)
        self.builder.add_page("Source", "See [Start](Start.md) and [Old](Old.md).\n")
        self.builder.add_page("Recent", "The page opened before a redirect.\n")
        self.builder.add_page("Old", "Old location.\n", extra=("redirect: Target.md",))
        self.builder.add_page("Middle", "Middle hop.\n", extra=("redirect: Old.md",))
        self.builder.add_page("CycleA", "Cycle A.\n", extra=("redirect: CycleB.md",))
        self.builder.add_page("CycleB", "Cycle B.\n", extra=("redirect: CycleA.md",))
        self.builder.add_page("Broken", "Broken redirect.\n", extra=("redirect: Gone.md",))
        self.builder.add_page("CollisionOne", extra=("aliases: [Shared]",))
        self.builder.add_page("CollisionTwo", extra=("aliases: [Shared]",))
        self.factory = MemorySettingsFactory()

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        settings = self.factory.create()
        settings.appearance = Appearance.LIGHT
        application = CartapacioApplication(
            CommandOptions(vault=self.builder.root),
            application_id=f"io.github.knkillname.CartapacioAliases{uuid.uuid4().hex}",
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
        """Remove temporary state."""
        self.builder.close()
        self.factory.close()


class TestAliasNavigation:
    """Aliases open their owner page."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = NavigationHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_open_key_follows_an_alias(self) -> None:
        """An alias key opens the page that owns it."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Start")
            assert window.current_node is not None
            assert window.current_node.key == "Target"
        finally:
            NavigationHarness.stop(application)

    def test_open_key_ignores_case(self) -> None:
        """Alias keys are case-insensitive."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("start")
            assert window.current_node is not None
            assert window.current_node.key == "Target"
        finally:
            NavigationHarness.stop(application)

    def test_preview_link_follows_an_alias(self) -> None:
        """A preview link whose path is only an alias opens the owner."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            uri = (self._harness.builder.root / "Start.md").as_uri()
            window.preview_view.handle_uri(uri)
            assert window.current_node is not None
            assert window.current_node.key == "Target"
        finally:
            NavigationHarness.stop(application)


class TestRedirectNavigation:
    """Opening a redirect page shows its canonical target."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = NavigationHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_opening_a_redirect_shows_the_target(self) -> None:
        """A redirect page opens its target."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Old")
            assert window.current_node is not None
            assert window.current_node.key == "Target"
        finally:
            NavigationHarness.stop(application)

    def test_follows_a_redirect_chain(self) -> None:
        """A chain of redirects collapses to the final page."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Middle")
            assert window.current_node is not None
            assert window.current_node.key == "Target"
        finally:
            NavigationHarness.stop(application)

    def test_redirect_adds_one_history_entry(self) -> None:
        """Back returns to the page before the redirect."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Recent")
            start = window.history_index
            assert window.open_key("Old")
            assert window.history_index == start + 1
            window.back_button.emit("clicked")
            assert window.current_node is not None
            assert window.current_node.key == "Recent"
        finally:
            NavigationHarness.stop(application)

    def test_redirect_does_not_rewrite_the_page(self) -> None:
        """Opening a redirect leaves its front matter untouched."""
        path = self._harness.builder.root / "Old.md"
        before = path.read_bytes()
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Old")
            assert path.read_bytes() == before
        finally:
            NavigationHarness.stop(application)

    def test_cycle_shows_an_error(self) -> None:
        """A redirect loop shows an error and keeps the current view."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Recent")
            assert window.open_key("CycleA")
            dialog = window.redirect_dialog
            assert dialog is not None
            assert dialog.get_heading() == "Redirect Loop"
            assert window.current_node is not None
            assert window.current_node.key == "Recent"
        finally:
            NavigationHarness.stop(application)

    def test_missing_target_shows_an_error(self) -> None:
        """A missing redirect target shows an error."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Broken")
            dialog = window.redirect_dialog
            assert dialog is not None
            assert dialog.get_heading() == "Redirect Problem"
            assert "Gone.md" in dialog.get_body()
        finally:
            NavigationHarness.stop(application)


class TestNavigationDiagnostics:
    """Aliases and redirect problems appear in existing surfaces."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = NavigationHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_page_info_reports_an_alias_collision(self) -> None:
        """Page Information names the other page that claims the alias."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("CollisionOne")
            assert window.activate_action("win.page-info", None)
            dialog = window.page_info_dialog
            assert dialog is not None
            messages = [row.get_subtitle() or "" for row in dialog.link_warning_rows]
            assert any("CollisionTwo" in message for message in messages)
        finally:
            NavigationHarness.stop(application)

    def test_what_links_here_shows_aliases(self) -> None:
        """What Links Here shows the page's aliases."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Target")
            assert window.activate_action("win.what-links-here", None)
            dialog = window.links_dialog
            assert dialog is not None
            assert dialog.alias_label is not None
            assert dialog.alias_label.get_label() == "Also known as: Start, Home"
        finally:
            NavigationHarness.stop(application)
