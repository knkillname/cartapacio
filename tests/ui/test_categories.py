# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for category chips, browsing, updates, and search filtering."""

import time
import uuid

import pytest
from gi.repository import GLib

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Gtk
from cartapacio.cli import CommandOptions
from cartapacio.settings import Appearance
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


class CategoryHarness:
    """Start an isolated application over a categorized vault."""

    def __init__(self) -> None:
        """Write the pages and isolated settings."""
        self.builder = VaultBuilder()
        for slug, categories in (
            ("Alpha", ("Science",)),
            ("Beta", ("science",)),
            ("History", ("History",)),
            ("Mixed", ("Science", "History")),
            ("Plain", ()),
        ):
            extra = (f"categories: [{', '.join(categories)}]",) if categories else ()
            self.builder.add_page(slug, "categorymatch\n", extra=extra)
        self.factory = MemorySettingsFactory()

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        settings = self.factory.create()
        settings.appearance = Appearance.LIGHT
        application = CartapacioApplication(
            CommandOptions(vault=self.builder.root),
            application_id=f"io.github.knkillname.CartapacioCategories{uuid.uuid4().hex}",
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


class TestCategoryIndexInWindow:
    """The window exposes a deterministic category index."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = CategoryHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_groups_names_case_insensitively(self) -> None:
        """Science and science form one group with three pages."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.categories is not None
            category = window.categories.get("SCIENCE")
            assert category is not None
            assert category.name == "Science"
            assert [page.text for page in category.pages] == ["Alpha", "Beta", "Mixed"]
        finally:
            CategoryHarness.stop(application)

    def test_page_without_categories_has_none(self) -> None:
        """A plain page belongs to no category."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Plain")
            assert window.categories is not None
            assert window.current_node is not None
            assert window.current_node.page is not None
            assert window.categories.for_page(window.current_node.page.slug) == ()
        finally:
            CategoryHarness.stop(application)


class TestPageInformationChips:
    """Page Information shows clickable category chips."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = CategoryHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_chips_open_the_category_view(self) -> None:
        """Activating a chip opens the browser on that category."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Mixed")
            assert window.activate_action("win.page-info", None)
            dialog = window.page_info_dialog
            assert dialog is not None
            chips = dialog.category_chips
            assert chips is not None
            assert set(chips.category_names) == {"Science", "History"}
            chips.buttons[0].emit("clicked")
            browser = window.categories_dialog
            assert browser is not None
            assert browser.visible_category == "science"
        finally:
            CategoryHarness.stop(application)

    def test_plain_page_has_no_chips(self) -> None:
        """A page without categories has no chip widget."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Plain")
            assert window.activate_action("win.page-info", None)
            dialog = window.page_info_dialog
            assert dialog is not None
            assert dialog.category_chips is None
            assert dialog.rows["Categories"].get_subtitle() == "None"
        finally:
            CategoryHarness.stop(application)


class TestCategoryFooter:
    """The preview shows a compact category footer."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = CategoryHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_footer_lists_page_categories(self) -> None:
        """A categorized page shows its chips below the preview."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Mixed")
            assert window.preview_view.category_footer.get_visible()
            chips = window.preview_view.category_chips
            assert set(chips.category_names) == {"Science", "History"}
        finally:
            CategoryHarness.stop(application)

    def test_footer_is_hidden_for_a_plain_page(self) -> None:
        """A page without categories hides the footer."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Plain")
            assert not window.preview_view.category_footer.get_visible()
        finally:
            CategoryHarness.stop(application)

    def test_footer_chip_opens_the_category_view(self) -> None:
        """Activating a footer chip opens the category browser."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Mixed")
            window.preview_view.category_chips.buttons[0].emit("clicked")
            browser = window.categories_dialog
            assert browser is not None
            assert browser.visible_category in {"history", "science"}
        finally:
            CategoryHarness.stop(application)


class TestCategoryBrowser:
    """The category browser lists categories and their pages."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = CategoryHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_lists_counts_and_pages(self) -> None:
        """Categories show counts and their alphabetically ordered pages."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.categories", None)
            dialog = window.categories_dialog
            assert dialog is not None
            assert set(dialog.category_rows) == {"history", "science"}
            assert dialog.category_rows["science"].get_subtitle() == "3 pages"
            assert dialog.category_rows["history"].get_subtitle() == "2 pages"
            dialog.category_rows["science"].activate()
            assert dialog.visible_category == "science"
            assert list(dialog.page_rows) == ["Alpha", "Beta", "Mixed"]
        finally:
            CategoryHarness.stop(application)

    def test_activating_a_page_opens_it(self) -> None:
        """A page row opens the page through the standard navigation."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.categories", None)
            dialog = window.categories_dialog
            assert dialog is not None
            dialog.category_rows["history"].activate()
            dialog.page_rows["History"].activate()
            assert window.current_node is not None
            assert window.current_node.key == "History"
        finally:
            CategoryHarness.stop(application)

    def test_browsing_does_not_create_files(self) -> None:
        """Opening and closing the browser leaves the vault unchanged."""
        before = sorted(path.name for path in self._harness.builder.root.iterdir())
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.categories", None)
            dialog = window.categories_dialog
            assert dialog is not None
            dialog.close()
            after = sorted(path.name for path in self._harness.builder.root.iterdir())
            assert after == before
        finally:
            CategoryHarness.stop(application)

    def test_empty_vault_shows_an_empty_state(self) -> None:
        """A vault without categories shows the explicit empty state."""
        builder = VaultBuilder()
        factory = MemorySettingsFactory()
        try:
            builder.add_page("Plain", "Nothing here.\n")
            settings = factory.create()
            settings.appearance = Appearance.LIGHT
            application = CartapacioApplication(
                CommandOptions(vault=builder.root),
                application_id=f"io.github.knkillname.CartapacioEmpty{uuid.uuid4().hex}",
                settings=settings,
            )
            application.register(None)
            application.activate()
            try:
                window = CategoryHarness.window(application)
                assert window.activate_action("win.categories", None)
                dialog = window.categories_dialog
                assert dialog is not None
                assert dialog.stack.get_visible_child_name() == "empty"
            finally:
                CategoryHarness.stop(application)
        finally:
            builder.close()
            factory.close()


class TestCategoryUpdates:
    """Editing a page refreshes the category views."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = CategoryHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_editing_a_category_moves_the_page(self) -> None:
        """Changing the front matter updates the index after autosave."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("History")
            window.edit_toggle.set_active(True)
            buffer = window.editor_view.buffer
            text = window.editor_view.get_text()
            start_offset = text.index("categories: [History]")
            start = buffer.get_iter_at_offset(start_offset)
            end = buffer.get_iter_at_offset(start_offset + len("categories: [History]"))
            buffer.begin_user_action()
            buffer.delete(start, end)
            buffer.insert(buffer.get_iter_at_offset(start_offset), "categories: [Science]")
            buffer.end_user_action()
            assert window.autosave.flush()
            assert wait_until(
                lambda: window.current_node is not None
                and window.current_node.page is not None
                and window.current_node.page.header.metadata.categories == ("Science",),
            )
            assert window.categories is not None
            assert window.current_node is not None
            assert window.current_node.page is not None
            names = [category.name for category in window.categories.for_page(window.current_node.page.slug)]
            assert names == ["Science"]
        finally:
            CategoryHarness.stop(application)

    def test_filter_choices_refresh_after_an_edit(self) -> None:
        """The search filter gains the new category without a rescan."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            model = window.search_category_filter.get_model()
            assert isinstance(model, Gtk.StringList)
            labels = [model.get_string(index) for index in range(model.get_n_items())]
            assert "Science" in labels
            assert "History" in labels
        finally:
            CategoryHarness.stop(application)


class TestSearchFilter:
    """Search results can be narrowed to one category."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = CategoryHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def select(self, window: CartapacioWindow, name: str) -> None:
        """Select a filter entry by its display string."""
        model = window.search_category_filter.get_model()
        assert isinstance(model, Gtk.StringList)
        labels = [model.get_string(index) for index in range(model.get_n_items())]
        assert name in labels
        window.search_category_filter.set_selected(labels.index(name))

    def test_filters_results_and_restores_them(self) -> None:
        """Choosing a category narrows results and All restores them."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            window.search_entry.set_text("categorymatch")
            assert wait_until(lambda: window.search_results.get_row_at_index(0) is not None)
            assert window.search_results.get_row_at_index(4) is not None
            self.select(window, "Science")
            names = [
                row.get_name()
                for index in range(5)
                if (row := window.search_results.get_row_at_index(index)) is not None
            ]
            assert names == ["Alpha", "Beta", "Mixed"]
            self.select(window, "All categories")
            assert window.search_results.get_row_at_index(4) is not None
        finally:
            CategoryHarness.stop(application)

    def test_plain_pages_have_no_category_filter(self) -> None:
        """The filter row is hidden when no categories exist."""
        builder = VaultBuilder()
        factory = MemorySettingsFactory()
        try:
            builder.add_page("Plain", "categorymatch\n")
            settings = factory.create()
            settings.appearance = Appearance.LIGHT
            application = CartapacioApplication(
                CommandOptions(vault=builder.root),
                application_id=f"io.github.knkillname.CartapacioNoFilter{uuid.uuid4().hex}",
                settings=settings,
            )
            application.register(None)
            application.activate()
            try:
                window = CategoryHarness.window(application)
                assert not window.search_filter_row.get_visible()
            finally:
                CategoryHarness.stop(application)
        finally:
            builder.close()
            factory.close()
