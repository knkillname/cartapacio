# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""End-to-end test for the complete page lifecycle."""

from __future__ import annotations

import pathlib
import shutil
import tempfile
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.infrastructure.trash import TrashService
from cartapacio.window import CartapacioWindow
from tests.support.glib import wait_until
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = [pytest.mark.e2e, pytest.mark.ui]

PHRASE = "A pilgrim follows the windmill road."


class LifecycleHarness:
    """Start an isolated application over a writable fixture copy."""

    def __init__(self) -> None:
        """Create isolated settings, a vault copy, and a fake trash."""
        self.factory = MemorySettingsFactory()
        self._directory = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self._directory.name)
        self.vault = self.root / "basic"
        shutil.copytree(FixtureVaults.path("basic"), self.vault)
        self.trash = self.root / "trash"
        self.trash.mkdir()

    def fake_trash(self, path: pathlib.Path) -> None:
        """Move a path into the fake trash."""
        shutil.move(str(path), str(self.trash / path.name))

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=self.vault),
            application_id=f"io.github.knkillname.CartapacioLifecycle{uuid.uuid4().hex}",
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
        """Remove the temporary schema, vault, and trash."""
        self.factory.close()
        self._directory.cleanup()


class TestPageLifecycle:
    """One page travels through every editing and recovery operation."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = LifecycleHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def test_create_edit_preview_rename_move_search_delete_undo(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """The full lifecycle preserves content and restores the page."""
        monkeypatch.setattr(TrashService, "trash", self._harness.fake_trash)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            journey = self._create(window)
            self._edit_and_preview(window, journey)
            renamed = self._rename(window, journey)
            moved = self._move(window, renamed)
            self._search(window)
            self._delete_and_undo(window, moved)
        finally:
            LifecycleHarness.stop(application)

    def _create(self, window: CartapacioWindow) -> pathlib.Path:
        """Create a page and return its path."""
        assert window.activate_action("win.new-page", None)
        name_entry = window.new_page_name_entry
        assert name_entry is not None
        name_entry.set_text("Journey")
        create_button = window.new_page_create_button
        assert create_button is not None
        assert create_button.get_sensitive()
        create_button.emit("clicked")
        journey = self._harness.vault / "Journey.md"
        assert wait_until(journey.is_file)
        assert window.content_title.get_title() == "Journey"
        assert window.page_page.get_visible_child_name() == "edit"
        return journey

    def _edit_and_preview(self, window: CartapacioWindow, journey: pathlib.Path) -> None:
        """Edit the page, flush, and verify the preview."""
        buffer = window.editor_view.buffer
        buffer.insert(buffer.get_end_iter(), f"\n{PHRASE}\n")
        assert window.autosave.flush()
        assert PHRASE in journey.read_text(encoding="utf-8")
        window.edit_toggle.set_active(False)
        assert PHRASE in window.preview_view.current_html

    def _rename(self, window: CartapacioWindow, journey: pathlib.Path) -> pathlib.Path:
        """Rename the page and return its new path."""
        assert window.activate_action("win.rename-page", None)
        rename_entry = window.rename_page_name_entry
        assert rename_entry is not None
        rename_entry.set_text("Pilgrimage")
        rename_button = window.rename_page_button
        assert rename_button is not None
        assert rename_button.get_sensitive()
        rename_button.emit("clicked")
        renamed = self._harness.vault / "Pilgrimage.md"
        assert wait_until(renamed.is_file)
        assert wait_until(lambda: not window.operation_busy)
        assert not journey.exists()
        assert window.content_title.get_title() == "Pilgrimage"
        return renamed

    def _move(self, window: CartapacioWindow, renamed: pathlib.Path) -> pathlib.Path:
        """Move the page into Projects and return its new path."""
        assert window.open_key("Pilgrimage")
        assert window.activate_action("win.move-page", None)
        combo = window.move_page_location_combo
        assert isinstance(combo, Adw.ComboRow)
        model = combo.get_model()
        assert isinstance(model, Gtk.StringList)
        labels = [model.get_string(index) for index in range(model.get_n_items())]
        assert "Projects" in labels
        combo.set_selected(labels.index("Projects"))
        move_button = window.move_page_button
        assert move_button is not None
        assert move_button.get_sensitive()
        move_button.emit("clicked")
        moved = self._harness.vault / "Projects" / "Pilgrimage.md"
        assert wait_until(moved.is_file)
        assert wait_until(lambda: not window.operation_busy)
        assert not renamed.exists()
        assert window.content_title.get_title() == "Pilgrimage"
        return moved

    @staticmethod
    def _search(window: CartapacioWindow) -> None:
        """Search for the page by a body term."""
        window.open_search()
        window.search_entry.set_text("pilgrim")
        assert wait_until(lambda: window.search_result_count >= 1)
        row = window.search_results.get_row_at_index(0)
        assert row is not None
        assert row.get_name() == "Projects/Pilgrimage"
        window.search_entry.emit("stop-search")

    def _delete_and_undo(self, window: CartapacioWindow, moved: pathlib.Path) -> None:
        """Delete the page, then undo the deletion."""
        assert window.open_key("Projects/Pilgrimage")
        assert window.activate_action("win.delete-page", None)
        dialog = window.delete_dialog
        assert dialog is not None
        dialog.emit("response", "delete")
        assert wait_until(lambda: not moved.exists())
        assert window.undo_available
        assert window.last_toast == "Page Deleted"
        toast = window.undo_toast
        assert toast is not None
        toast.emit("button-clicked")
        assert wait_until(lambda: not window.operation_busy)
        assert moved.is_file()
        assert PHRASE in moved.read_text(encoding="utf-8")
