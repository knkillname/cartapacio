# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the Move Page dialog."""

import pathlib
import shutil
import tempfile
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.glib import wait_until
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

PROJECTS_INDEX = 1


class MoveHarness:
    """Start an isolated application with a writable fixture copy."""

    def __init__(self) -> None:
        """Create isolated settings and a writable vault copy."""
        self.factory = MemorySettingsFactory()
        self._directory = tempfile.TemporaryDirectory()
        self.vault = pathlib.Path(self._directory.name) / "basic"
        shutil.copytree(FixtureVaults.path("basic"), self.vault)
        (self.vault / "Archive").mkdir()

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=self.vault),
            application_id=f"io.github.knkillname.CartapacioMove{uuid.uuid4().hex}",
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

    def open_roadmap(self, application: CartapacioApplication) -> CartapacioWindow:
        """Open Projects/Roadmap through the section overview."""
        window = self.window(application)
        selection = window.sidebar_list.get_model()
        assert isinstance(selection, Gtk.SingleSelection)
        selection.set_selected(PROJECTS_INDEX)
        row = window.section_list.get_row_at_index(1)
        assert isinstance(row, Adw.ActionRow)
        window.section_list.emit("row-activated", row)
        assert window.content_title.get_title() == "Roadmap"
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


class TestMovePageDialog:
    """The dialog previews and performs a page move."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = MoveHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def open_dialog(self, application: CartapacioApplication) -> CartapacioWindow:
        """Open Roadmap and the Move dialog."""
        window = self._harness.open_roadmap(application)
        assert window.activate_action("win.move-page", None)
        assert isinstance(window.move_page_dialog, Adw.Dialog)
        return window

    def test_dialog_excludes_the_current_section(self) -> None:
        """The destination picker lists other sections and the root."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            combo = window.move_page_location_combo
            assert isinstance(combo, Adw.ComboRow)
            model = combo.get_model()
            assert isinstance(model, Gtk.StringList)
            labels = [model.get_string(index) for index in range(model.get_n_items())]
            assert labels == ["Wiki Folder", "Archive", "Projects/Design"]
            assert window.move_page_preview is not None
            assert window.move_page_preview.get_label() == "Roadmap.md"
            assert window.move_page_impact is not None
            impact = window.move_page_impact.get_label() or ""
            assert "1 page(s)" in impact
            assert "link(s) will update" in impact
            assert window.move_page_dialog is not None
            window.move_page_dialog.close()
        finally:
            MoveHarness.stop(application)

    def test_move_updates_paths_and_links(self) -> None:
        """Moving to Archive relocates the page and rewrites links."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            combo = window.move_page_location_combo
            assert isinstance(combo, Adw.ComboRow)
            combo.set_selected(1)
            assert window.move_page_button is not None
            assert window.move_page_button.get_sensitive()
            window.move_page_button.emit("clicked")
            assert wait_until(
                lambda: (self._harness.vault / "Archive" / "Roadmap.md").is_file(),
            )
            assert wait_until(lambda: not window.operation_busy)
            assert not (self._harness.vault / "Projects" / "Roadmap.md").exists()
            text = (self._harness.vault / "Archive" / "Roadmap.md").read_text(
                encoding="utf-8",
            )
            assert "# Roadmap" in text
            home = (self._harness.vault / "Home.md").read_text(encoding="utf-8")
            assert "Archive/Roadmap.md" in home
            assert window.content_title.get_title() == "Roadmap"
            assert window.last_toast is not None
            assert "links updated" in window.last_toast
        finally:
            MoveHarness.stop(application)

    def test_cancel_leaves_the_vault_unchanged(self) -> None:
        """Cancelling performs no move."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            combo = window.move_page_location_combo
            assert isinstance(combo, Adw.ComboRow)
            combo.set_selected(1)
            assert window.move_page_dialog is not None
            window.move_page_dialog.close()
            assert (self._harness.vault / "Projects" / "Roadmap.md").is_file()
            assert not (self._harness.vault / "Archive" / "Roadmap.md").exists()
        finally:
            MoveHarness.stop(application)

    def test_section_does_not_open_the_dialog(self) -> None:
        """The action is a no-op for sections."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            selection = window.sidebar_list.get_model()
            assert isinstance(selection, Gtk.SingleSelection)
            selection.set_selected(PROJECTS_INDEX)
            assert window.activate_action("win.move-page", None)
            assert window.move_page_dialog is None
        finally:
            MoveHarness.stop(application)
