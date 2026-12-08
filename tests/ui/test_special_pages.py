# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the Special pages surface."""

import time
import uuid

import pytest
from gi.repository import GLib

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Gtk
from cartapacio.cli import CommandOptions
from cartapacio.settings import Appearance
from cartapacio.specialpagesdialog import SpecialPagesDialog
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.ui


def pump() -> None:
    """Run pending main-loop work."""
    context = GLib.MainContext.default()
    while context.iteration(False):
        pass


def wait_until(predicate: object, timeout: float = 3.0) -> bool:
    """Pump the loop until a predicate becomes true."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        pump()
        if callable(predicate) and predicate():
            return True
        time.sleep(0.01)
    return False


class SpecialHarness:
    """Start an isolated application over a vault with discovery data."""

    def __init__(self) -> None:
        """Write the pages and isolated settings."""
        self.builder = VaultBuilder()
        self.builder.add_page(
            "Alpha",
            "See [Beta](Beta.md) and [Missing](Gone.md).\n",
            extra=("categories: [Science]",),
        )
        self.builder.add_page(
            "Beta",
            "[Alpha](Alpha.md)\n",
            extra=("categories: [science]",),
        )
        self.builder.add_page("Orphan", "Nothing points here.\n")
        self.builder.add_page("GoneLink", "[Gone](Gone.md)\n")
        self.builder.add_page("Future", "[Missing](FutureGone.md)\n", schema_version=2)
        self.builder.add_raw("Bad.md", "not a Cartapacio page")
        self.factory = MemorySettingsFactory()

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        settings = self.factory.create()
        settings.appearance = Appearance.LIGHT
        application = CartapacioApplication(
            CommandOptions(vault=self.builder.root),
            application_id=f"io.github.knkillname.CartapacioSpecial{uuid.uuid4().hex}",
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


def view_stack(dialog: SpecialPagesDialog, name: str) -> Gtk.Stack:
    """Return a named view child stack."""
    child = dialog.stack.get_child_by_name(name)
    assert isinstance(child, Gtk.Stack)
    return child


class TestSurface:
    """The dialog exposes every view with matching counts."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = SpecialHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_action_opens_counts(self) -> None:
        """Counts match the underlying indexes."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.special-pages", None)
            dialog = window.special_pages_dialog
            assert dialog is not None
            assert dialog.counts == {
                "all": 4,
                "categories": 1,
                "wanted": 1,
                "orphaned": 2,
                "random": 1,
            }
            model = dialog.view_dropdown.get_model()
            assert isinstance(model, Gtk.StringList)
            labels = [model.get_string(index) for index in range(model.get_n_items())]
            assert labels == [
                "All pages (4)",
                "Categories (1)",
                "Wanted pages (1)",
                "Orphaned pages (2)",
                "Random page (1)",
            ]
        finally:
            SpecialHarness.stop(application)

    def test_all_pages_excludes_invalid_files(self) -> None:
        """All pages lists supported pages only."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.special-pages", None)
            dialog = window.special_pages_dialog
            assert dialog is not None
            assert list(dialog.all_rows) == ["Alpha", "Beta", "GoneLink", "Orphan"]
        finally:
            SpecialHarness.stop(application)

    def test_wanted_rows_show_sources(self) -> None:
        """Wanted rows name the missing path and its source pages."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.special-pages", None)
            dialog = window.special_pages_dialog
            assert dialog is not None
            row = dialog.wanted_rows["Gone.md"]
            assert row.get_subtitle() == "Linked from: Alpha, GoneLink"
            assert row.get_activatable()
        finally:
            SpecialHarness.stop(application)

    def test_loading_state_exists(self) -> None:
        """The stack includes a loading state used by refresh."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.special-pages", None)
            dialog = window.special_pages_dialog
            assert dialog is not None
            assert dialog.loading_page.get_title() == "Loading…"
            assert dialog.stack.get_child_by_name("loading") is not None
        finally:
            SpecialHarness.stop(application)


class TestNavigation:
    """Rows use the normal application navigation."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = SpecialHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_all_pages_opens_a_page(self) -> None:
        """Activating an All pages row opens that page."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.special-pages", None)
            dialog = window.special_pages_dialog
            assert dialog is not None
            dialog.all_rows["Beta"].activate()
            assert window.current_node is not None
            assert window.current_node.key == "Beta"
        finally:
            SpecialHarness.stop(application)

    def test_categories_open_the_browser(self) -> None:
        """Activating a category row opens the category browser."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.special-pages", None)
            dialog = window.special_pages_dialog
            assert dialog is not None
            dialog.category_rows["science"].activate()
            browser = window.categories_dialog
            assert browser is not None
            assert browser.visible_category == "science"
        finally:
            SpecialHarness.stop(application)

    def test_orphaned_opens_a_page(self) -> None:
        """Activating an Orphaned pages row opens that page."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.special-pages", None)
            dialog = window.special_pages_dialog
            assert dialog is not None
            dialog.orphaned_rows["Orphan"].activate()
            assert window.current_node is not None
            assert window.current_node.key == "Orphan"
        finally:
            SpecialHarness.stop(application)

    def test_wanted_row_creates_and_opens_a_page(self) -> None:
        """Activating a Wanted pages row creates the missing page."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.special-pages", None)
            dialog = window.special_pages_dialog
            assert dialog is not None
            dialog.wanted_rows["Gone.md"].activate()
            created = self._harness.builder.root / "Gone.md"
            assert wait_until(created.is_file)
            assert wait_until(
                lambda: window.current_node is not None and window.current_node.key == "Gone",
            )
            assert window.page_page.get_visible_child_name() == "edit"
            assert window.last_toast == "Page Created"
            assert window.special_pages_dialog is None
        finally:
            SpecialHarness.stop(application)

    def test_random_view_chooses_a_supported_page(self) -> None:
        """The Random view never chooses an ignored or unsupported file."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.special-pages", None)
            dialog = window.special_pages_dialog
            assert dialog is not None
            assert dialog.random_page is not None
            assert dialog.random_page.text in {"Alpha", "Beta", "GoneLink", "Orphan"}
        finally:
            SpecialHarness.stop(application)

    def test_random_action_opens_a_supported_page(self) -> None:
        """The Random Page action opens one of the supported pages."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.random-page", None)
            assert window.current_node is not None
            assert window.current_node.key in {"Alpha", "Beta", "GoneLink", "Orphan"}
        finally:
            SpecialHarness.stop(application)

    def test_shortcuts_are_registered(self) -> None:
        """Special pages and Random Page have accelerators."""
        application = self._harness.start()
        try:
            assert application.get_accels_for_action("win.special-pages") == [
                "<Shift><Control>p",
            ]
            assert application.get_accels_for_action("win.random-page") == [
                "<Shift><Control>r",
            ]
        finally:
            SpecialHarness.stop(application)

    def test_no_files_are_created(self) -> None:
        """Opening and closing the surface leaves the vault unchanged."""
        before = sorted(path.name for path in self._harness.builder.root.iterdir())
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.special-pages", None)
            dialog = window.special_pages_dialog
            assert dialog is not None
            dialog.close()
            after = sorted(path.name for path in self._harness.builder.root.iterdir())
            assert after == before
        finally:
            SpecialHarness.stop(application)


class TestEmptyStates:
    """Every view shows an explicit empty state on an empty vault."""

    def test_every_view_is_empty(self) -> None:
        """An empty vault reports no pages in each list view."""
        builder = VaultBuilder()
        factory = MemorySettingsFactory()
        try:
            builder.root.mkdir(parents=True, exist_ok=True)
            settings = factory.create()
            settings.appearance = Appearance.LIGHT
            application = CartapacioApplication(
                CommandOptions(vault=builder.root),
                application_id=f"io.github.knkillname.CartapacioSpecialEmpty{uuid.uuid4().hex}",
                settings=settings,
            )
            application.register(None)
            application.activate()
            try:
                window = SpecialHarness.window(application)
                assert window.activate_action("win.special-pages", None)
                dialog = window.special_pages_dialog
                assert dialog is not None
                assert dialog.counts["all"] == 0
                for name in ("all", "categories", "wanted", "orphaned"):
                    assert view_stack(dialog, name).get_visible_child_name() == "empty"
                assert dialog.random_page is None
            finally:
                SpecialHarness.stop(application)
        finally:
            builder.close()
            factory.close()


class TestStaleRefresh:
    """An open dialog marks itself stale and refreshes."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = SpecialHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_edit_marks_stale_and_refresh_updates(self) -> None:
        """Saving a new link removes an orphan after refresh."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("GoneLink")
            assert window.activate_action("win.special-pages", None)
            dialog = window.special_pages_dialog
            assert dialog is not None
            assert not dialog.stale_banner.get_revealed()
            window.edit_toggle.set_active(True)
            buffer = window.editor_view.buffer
            buffer.insert(buffer.get_end_iter(), "\n[Orphan](Orphan.md)\n")
            assert window.autosave.flush()
            assert wait_until(lambda: dialog.stale_banner.get_revealed())
            dialog.refresh_button.emit("clicked")
            assert wait_until(
                lambda: not dialog.stale_banner.get_revealed() and dialog.counts["orphaned"] == 1,
            )
            assert list(dialog.orphaned_rows) == ["GoneLink"]
        finally:
            SpecialHarness.stop(application)
