# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for global, debounced page search."""

import os
import tempfile
import time
import uuid

import pytest
from gi.repository import GLib

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

PROJECTS_INDEX = 0
HOME_INDEX = 3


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


class SearchHarness:
    """Start an isolated application with a temporary search cache."""

    def __init__(self) -> None:
        """Create isolated settings and cache."""
        self.factory = MemorySettingsFactory()
        self._cache = tempfile.TemporaryDirectory()
        self._previous_cache = os.environ.get("XDG_CACHE_HOME")
        os.environ["XDG_CACHE_HOME"] = self._cache.name

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=FixtureVaults.path("basic")),
            application_id=f"io.github.knkillname.CartapacioSearch{uuid.uuid4().hex}",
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
        window = SearchHarness.window(application)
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
        """Remove the temporary schema and cache."""
        self.factory.close()
        if self._previous_cache is None:
            os.environ.pop("XDG_CACHE_HOME", None)
        else:
            os.environ["XDG_CACHE_HOME"] = self._previous_cache
        self._cache.cleanup()


class TestSearchLifecycle:
    """Search opens, queries, and restores the previous content."""

    def setup_method(self) -> None:
        """Create isolated settings and cache."""
        self._harness = SearchHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_ctrl_f_is_registered(self) -> None:
        """Ctrl+F activates the search action."""
        application = self._harness.start()
        try:
            assert application.get_accels_for_action("win.search") == ["<Control>f"]
        finally:
            SearchHarness.stop(application)

    def test_search_finds_a_page(self) -> None:
        """A body term returns the matching page."""
        application = self._harness.start()
        try:
            window = SearchHarness.select(application, HOME_INDEX)
            assert window.activate_action("win.search", None)
            assert window.search_active
            window.search_entry.set_text("Welcome")
            assert wait_until(lambda: window.search_result_count == 1)
            assert window.content_stack.get_visible_child_name() == "search"
            row = window.search_results.get_row_at_index(0)
            assert row is not None
            assert row.get_name() == "Home"
        finally:
            SearchHarness.stop(application)

    def test_no_results_placeholder(self) -> None:
        """An unmatched term shows the no-results state."""
        application = self._harness.start()
        try:
            window = SearchHarness.window(application)
            window.open_search()
            window.search_entry.set_text("zzzznotfound")
            assert wait_until(
                lambda: window.content_stack.get_visible_child_name() == "search",
            )
            empty = window.search_page.get_visible_child()
            assert isinstance(empty, Adw.StatusPage)
            assert "No Results for" in empty.get_title()
        finally:
            SearchHarness.stop(application)

    def test_clearing_the_query_restores_content(self) -> None:
        """Emptying the entry returns to the previous content."""
        application = self._harness.start()
        try:
            window = SearchHarness.select(application, HOME_INDEX)
            window.open_search()
            window.search_entry.set_text("Welcome")
            assert wait_until(lambda: window.search_result_count == 1)
            window.search_entry.set_text("")
            assert window.content_stack.get_visible_child_name() == "page"
        finally:
            SearchHarness.stop(application)

    def test_stop_search_restores_the_previous_state(self) -> None:
        """Escape closes search and restores the section view."""
        application = self._harness.start()
        try:
            window = SearchHarness.select(application, PROJECTS_INDEX)
            window.open_search()
            window.search_entry.set_text("Welcome")
            assert wait_until(lambda: window.search_result_count == 1)
            window.search_entry.emit("stop-search")
            assert not window.search_active
            assert window.content_stack.get_visible_child_name() == "section"
        finally:
            SearchHarness.stop(application)


class TestSearchActivation:
    """Results open pages and close search."""

    def setup_method(self) -> None:
        """Create isolated settings and cache."""
        self._harness = SearchHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_selecting_a_result_opens_the_page(self) -> None:
        """Activating a row opens its page and closes search."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            window.open_search()
            window.search_entry.set_text("Welcome")
            assert wait_until(lambda: window.search_result_count == 1)
            row = window.search_results.get_row_at_index(0)
            assert row is not None
            window.search_results.emit("row-activated", row)
            assert window.content_stack.get_visible_child_name() == "page"
            assert window.content_title.get_title() == "Home"
            assert not window.search_active
        finally:
            SearchHarness.stop(application)

    def test_enter_opens_the_first_result(self) -> None:
        """Pressing Enter in the entry opens the first result."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            window.open_search()
            window.search_entry.set_text("Welcome")
            assert wait_until(lambda: window.search_result_count == 1)
            window.search_entry.emit("activate")
            assert window.content_title.get_title() == "Home"
            assert not window.search_active
        finally:
            SearchHarness.stop(application)

    def test_result_shows_breadcrumb_and_snippet(self) -> None:
        """A nested page result shows its path and body context."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            window.open_search()
            window.search_entry.set_text("nested")
            assert wait_until(lambda: window.search_result_count == 1)
            row = window.search_results.get_row_at_index(0)
            assert row is not None
            box = row.get_child()
            assert isinstance(box, Gtk.Box)
            labels: list[str] = []
            child = box.get_first_child()
            while child is not None:
                if isinstance(child, Gtk.Label):
                    labels.append(child.get_text() or child.get_label())
                child = child.get_next_sibling()
            assert any("Projects / Design" in label for label in labels)
            assert any("nested" in label for label in labels)
        finally:
            SearchHarness.stop(application)

    def test_search_while_editing_keeps_the_buffer(self) -> None:
        """Search does not steal editor text."""
        application = self._harness.start()
        try:
            window = SearchHarness.select(application, HOME_INDEX)
            window.edit_toggle.set_active(True)
            editor = window.editor_view
            editor.set_text("edited text")
            window.open_search()
            window.search_entry.set_text("Welcome")
            assert wait_until(lambda: window.search_result_count == 1)
            assert editor.get_text() == "edited text"
        finally:
            SearchHarness.stop(application)

    def test_search_button_targets_the_action(self) -> None:
        """The header search button runs the search action."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.search_button.get_action_name() == "win.search"
        finally:
            SearchHarness.stop(application)
