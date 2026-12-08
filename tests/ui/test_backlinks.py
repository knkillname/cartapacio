# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for What Links Here."""

import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.backlinksdialog import BacklinksDialog
from cartapacio.bindings import Gtk
from cartapacio.cli import CommandOptions
from cartapacio.domain.links.graph import Backlink
from cartapacio.domain.pages.slug import Slug
from cartapacio.settings import Appearance
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.ui


class DialogHarness:
    """Present one backlinks dialog in a real window."""

    def __init__(self, backlinks: tuple[Backlink, ...]) -> None:
        """Build the parent window and dialog."""
        self.opened: list[Slug] = []
        self.window = Gtk.Window()
        self.window.present()
        self.dialog = BacklinksDialog("Target", backlinks, self.opened.append)
        self.dialog.present(self.window)

    def close(self) -> None:
        """Destroy the parent window."""
        self.window.destroy()


class BacklinksHarness:
    """Start an isolated application over a vault with inbound links."""

    def __init__(self) -> None:
        """Write the pages and isolated settings."""
        self.builder = VaultBuilder()
        self.builder.add_page("Source", "See [Target](Target.md) for details.\n")
        self.builder.add_page("Target", "The target page.\n")
        self.builder.add_page("Lonely", "Nothing links here.\n")
        self.factory = MemorySettingsFactory()

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        settings = self.factory.create()
        settings.appearance = Appearance.LIGHT
        application = CartapacioApplication(
            CommandOptions(vault=self.builder.root),
            application_id=f"io.github.knkillname.CartapacioLinks{uuid.uuid4().hex}",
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


class TestBacklinksDialog:
    """The dialog lists and opens inbound links."""

    def test_rows_show_source_text_and_context(self) -> None:
        """Each row names the source page and link context."""
        backlink = Backlink(Slug("Source"), "Target", "See [Target](Target.md) for details.", 4)
        harness = DialogHarness((backlink,))
        try:
            rows = harness.dialog.rows
            assert len(rows) == 1
            assert rows[0].get_title() == "Source"
            assert rows[0].get_subtitle() == "Target: See [Target](Target.md) for details."
            assert harness.dialog.page_title == "Target"
        finally:
            harness.close()

    def test_opening_a_row_returns_the_source(self) -> None:
        """Selecting a backlink reports its source page."""
        backlink = Backlink(Slug("Source"), "Target", "See [Target](Target.md).", 4)
        harness = DialogHarness((backlink,))
        try:
            harness.dialog.open_backlink(0)
            assert harness.opened == [Slug("Source")]
        finally:
            harness.close()

    def test_empty_state_has_no_rows(self) -> None:
        """A page without backlinks shows no rows."""
        harness = DialogHarness(())
        try:
            assert harness.dialog.rows == ()
        finally:
            harness.close()


class TestWhatLinksHere:
    """The window builds the graph and opens the dialog."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = BacklinksHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_dialog_lists_backlinks(self) -> None:
        """The page action lists the pages that link to the current page."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Target")
            assert window.activate_action("win.what-links-here", None)
            dialog = window.links_dialog
            assert dialog is not None
            assert [row.get_title() for row in dialog.rows] == ["Source"]
        finally:
            BacklinksHarness.stop(application)

    def test_dialog_is_empty_without_backlinks(self) -> None:
        """A page nothing links to shows the empty state."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Lonely")
            window.activate_action("win.what-links-here", None)
            dialog = window.links_dialog
            assert dialog is not None
            assert dialog.rows == ()
        finally:
            BacklinksHarness.stop(application)

    def test_opening_a_backlink_navigates(self) -> None:
        """Selecting a backlink opens its source page."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Target")
            window.activate_action("win.what-links-here", None)
            dialog = window.links_dialog
            assert dialog is not None
            dialog.open_backlink(0)
            assert window.current_node is not None
            assert window.current_node.key == "Source"
        finally:
            BacklinksHarness.stop(application)

    def test_graph_is_built_for_the_vault(self) -> None:
        """The window keeps a graph with the vault backlinks."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Target")
            graph = window.link_graph
            assert graph is not None
            assert [entry.source.text for entry in graph.backlinks(Slug("Target"))] == ["Source"]
        finally:
            BacklinksHarness.stop(application)
