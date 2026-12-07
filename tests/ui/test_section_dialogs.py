# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the section rename and move dialogs."""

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
HOME_INDEX = 3


class SectionHarness:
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
            application_id=f"io.github.knkillname.CartapacioSection{uuid.uuid4().hex}",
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

    def select(self, application: CartapacioApplication, index: int) -> CartapacioWindow:
        """Select a sidebar row and return the window."""
        window = self.window(application)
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
        """Remove the temporary schema and vault copy."""
        self.factory.close()
        self._directory.cleanup()


class TestSectionDialogs:
    """Rename and move section dialogs preview and apply changes."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = SectionHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def open_rename(self, application: CartapacioApplication) -> CartapacioWindow:
        """Open the Rename Section dialog for Projects."""
        window = self._harness.select(application, PROJECTS_INDEX)
        assert window.activate_action("win.rename-section", None)
        assert isinstance(window.section_dialog, Adw.Dialog)
        return window

    def open_move(self, application: CartapacioApplication) -> CartapacioWindow:
        """Open the Move Section dialog for Projects."""
        window = self._harness.select(application, PROJECTS_INDEX)
        assert window.activate_action("win.move-section", None)
        assert isinstance(window.section_dialog, Adw.Dialog)
        return window

    def test_rename_dialog_is_prefilled(self) -> None:
        """The name and path preview are shown."""
        application = self._harness.start()
        try:
            window = self.open_rename(application)
            assert window.section_name_entry is not None
            assert window.section_name_entry.get_text() == "Projects"
            assert window.section_preview is not None
            assert window.section_preview.get_label() == "Projects/"
            assert window.section_dialog is not None
            window.section_dialog.close()
        finally:
            SectionHarness.stop(application)

    def test_rename_invalid_name_disables(self) -> None:
        """Invalid section names cannot be submitted."""
        application = self._harness.start()
        try:
            window = self.open_rename(application)
            assert window.section_name_entry is not None
            window.section_name_entry.set_text("My Section")
            assert window.section_button is not None
            assert not window.section_button.get_sensitive()
            assert window.section_error is not None
            assert window.section_error.get_label()
            assert window.section_dialog is not None
            window.section_dialog.close()
        finally:
            SectionHarness.stop(application)

    def test_rename_collision_disables(self) -> None:
        """An existing section name cannot be submitted."""
        application = self._harness.start()
        try:
            window = self.open_rename(application)
            assert window.section_name_entry is not None
            window.section_name_entry.set_text("Archive")
            assert window.section_button is not None
            assert not window.section_button.get_sensitive()
            assert window.section_error is not None
            assert "already exists" in window.section_error.get_label()
            assert window.section_dialog is not None
            window.section_dialog.close()
        finally:
            SectionHarness.stop(application)

    def test_rename_updates_paths_and_links(self) -> None:
        """Renaming Projects moves descendants and rewrites links."""
        application = self._harness.start()
        try:
            window = self.open_rename(application)
            assert window.section_name_entry is not None
            window.section_name_entry.set_text("Renamed")
            assert window.section_impact is not None
            impact = window.section_impact.get_label() or ""
            assert "3 page(s)" in impact
            assert window.section_button is not None
            assert window.section_button.get_sensitive()
            window.section_button.emit("clicked")
            assert wait_until(
                lambda: (self._harness.vault / "Renamed" / "Roadmap.md").is_file(),
            )
            assert wait_until(lambda: not window.operation_busy)
            assert (self._harness.vault / "Renamed" / "Design" / "Notes.md").is_file()
            assert not (self._harness.vault / "Projects").exists()
            home = (self._harness.vault / "Home.md").read_text(encoding="utf-8")
            assert "Renamed/Roadmap.md" in home
            assert "Renamed/Design/Notes.md" in home
            roadmap = (self._harness.vault / "Renamed" / "Roadmap.md").read_text(encoding="utf-8")
            assert "# Roadmap" in roadmap
            assert window.content_title.get_title() == "Renamed"
            assert window.last_toast is not None
            assert "links updated" in window.last_toast
        finally:
            SectionHarness.stop(application)

    def test_rename_cancel_leaves_the_vault_unchanged(self) -> None:
        """Cancelling performs no rename."""
        application = self._harness.start()
        try:
            window = self.open_rename(application)
            assert window.section_name_entry is not None
            window.section_name_entry.set_text("Renamed")
            assert window.section_dialog is not None
            window.section_dialog.close()
            assert (self._harness.vault / "Projects").is_dir()
            assert not (self._harness.vault / "Renamed").exists()
        finally:
            SectionHarness.stop(application)

    def test_move_section_updates_paths_and_links(self) -> None:
        """Moving Projects under Archive rewrites descendant links."""
        application = self._harness.start()
        try:
            window = self.open_move(application)
            combo = window.section_location_combo
            assert isinstance(combo, Adw.ComboRow)
            model = combo.get_model()
            assert isinstance(model, Gtk.StringList)
            labels = [model.get_string(index) for index in range(model.get_n_items())]
            assert labels == ["Archive"]
            combo.set_selected(0)
            assert window.section_button is not None
            assert window.section_button.get_sensitive()
            window.section_button.emit("clicked")
            assert wait_until(
                lambda: (self._harness.vault / "Archive" / "Projects" / "Roadmap.md").is_file(),
            )
            assert wait_until(lambda: not window.operation_busy)
            assert not (self._harness.vault / "Projects").exists()
            home = (self._harness.vault / "Home.md").read_text(encoding="utf-8")
            assert "Archive/Projects/Roadmap.md" in home
            roadmap = (self._harness.vault / "Archive" / "Projects" / "Roadmap.md").read_text(encoding="utf-8")
            assert "# Roadmap" in roadmap
            assert window.content_title.get_title() == "Projects"
            assert window.last_toast is not None
            assert "links updated" in window.last_toast
        finally:
            SectionHarness.stop(application)

    def test_move_cancel_leaves_the_vault_unchanged(self) -> None:
        """Cancelling performs no move."""
        application = self._harness.start()
        try:
            window = self.open_move(application)
            assert window.section_dialog is not None
            window.section_dialog.close()
            assert (self._harness.vault / "Projects").is_dir()
            assert not (self._harness.vault / "Archive" / "Projects").exists()
        finally:
            SectionHarness.stop(application)

    def test_page_does_not_open_section_dialogs(self) -> None:
        """Section actions are no-ops on pages."""
        application = self._harness.start()
        try:
            window = self._harness.select(application, HOME_INDEX)
            assert window.activate_action("win.rename-section", None)
            assert window.section_dialog is None
            assert window.activate_action("win.move-section", None)
            assert window.section_dialog is None
        finally:
            SectionHarness.stop(application)
