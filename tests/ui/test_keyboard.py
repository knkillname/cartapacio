# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for keyboard paths, focusability, and accessible names."""

import pathlib
import shutil
import tempfile
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Gtk
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

PROJECTS_INDEX = 0


class KeyboardHarness:
    """Start an isolated application over a writable fixture copy."""

    def __init__(self) -> None:
        """Create isolated settings and a writable vault copy."""
        self.factory = MemorySettingsFactory()
        self._directory = tempfile.TemporaryDirectory()
        self.vault = pathlib.Path(self._directory.name) / "basic"
        shutil.copytree(FixtureVaults.path("basic"), self.vault)

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=self.vault),
            application_id=f"io.github.knkillname.CartapacioKeys{uuid.uuid4().hex}",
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
        """Remove the temporary schema and vault copy."""
        self.factory.close()
        self._directory.cleanup()


class TestKeyboard:
    """Every core action has a keyboard path and a focusable control."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = KeyboardHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def test_core_accelerators(self) -> None:
        """The primary actions expose the documented accelerators."""
        application = self._harness.start()
        try:
            expected = {
                "win.new-page": "<Control>n",
                "win.new-child-page": "<Shift><Control>n",
                "win.rename-page": "F2",
                "win.move-page": "<Shift><Control>m",
                "win.add-attachment": "<Shift><Control>a",
                "win.search": "<Control>f",
                "win.preferences": "<Control>comma",
                "win.shortcuts": "<Control>question",
                "win.toggle-sidebar": "F9",
            }
            for action, accelerator in expected.items():
                assert accelerator in application.get_accels_for_action(action)
        finally:
            KeyboardHarness.stop(application)

    def test_controls_are_focusable(self) -> None:
        """Lists and text entry surfaces accept keyboard focus."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            for widget in (
                window.sidebar_list,
                window.section_list,
                window.search_results,
                window.search_entry,
                window.editor_view.view,
                window.preview_view.webview,
            ):
                assert widget.get_focusable()
        finally:
            KeyboardHarness.stop(application)

    def test_icon_controls_have_accessible_text(self) -> None:
        """Icon-only controls carry tooltips that also name them."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.primary_menu_button.get_tooltip_text() == "Main Menu"
            assert window.menu_button.get_tooltip_text() == "Page menu"
            assert window.edit_toggle.get_tooltip_text() == "Edit"
            assert window.search_button.get_tooltip_text() == "Search"
        finally:
            KeyboardHarness.stop(application)

    def test_shortcuts_dialog_matches_actions(self) -> None:
        """The shortcuts dialog lists the registered accelerators."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.shortcuts", None)
            titles = [item.get_title() for item in window.shortcuts_items]
            accelerators = [item.get_accelerator() for item in window.shortcuts_items]
            assert "New Page" in titles
            assert "Rename Page" in titles
            assert "Move Page" in titles
            assert "Add Attachment" in titles
            assert "Search" in titles
            assert "<Control>n" in accelerators
            assert "F2" in accelerators
            assert "<Control><Shift>a" in accelerators or "<Shift><Control>a" in accelerators
            assert "<Control>f" in accelerators
            if window.shortcuts_dialog is not None:
                window.shortcuts_dialog.close()
        finally:
            KeyboardHarness.stop(application)

    def test_context_menu_and_section_activation_work_from_the_keyboard(self) -> None:
        """Rows expose context menus and Enter-style activation."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            selection = window.sidebar_list.get_model()
            assert isinstance(selection, Gtk.SingleSelection)
            selection.set_selected(PROJECTS_INDEX)
            assert window.show_context_for_selection() is not None
            row = window.section_list.get_row_at_index(0)
            assert row is not None
            window.section_list.emit("row-activated", row)
            assert window.content_stack.get_visible_child_name() in {"page", "section"}
        finally:
            KeyboardHarness.stop(application)
