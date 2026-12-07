# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for undo after rename, move, and delete."""

import pathlib
import shutil
import tempfile
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.application.vault import DeletionBackup
from cartapacio.bindings import Adw
from cartapacio.cli import CommandOptions
from cartapacio.infrastructure.trash import TrashService
from cartapacio.window import CartapacioWindow
from tests.support.glib import wait_until
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui


class UndoHarness:
    """Start an isolated application with a writable fixture copy."""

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
            application_id=f"io.github.knkillname.CartapacioUndo{uuid.uuid4().hex}",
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


class TestOperationUndo:
    """The undo toast reverses the last operation."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = UndoHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def test_rename_undo_restores_path_and_h1(self) -> None:
        """Undo after rename restores the old file and H1."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Home")
            assert window.activate_action("win.rename-page", None)
            assert window.rename_page_name_entry is not None
            window.rename_page_name_entry.set_text("Start")
            assert window.rename_page_button is not None
            window.rename_page_button.emit("clicked")
            assert wait_until(lambda: not window.operation_busy)
            assert (self._harness.vault / "Start.md").is_file()
            assert window.undo_available
            assert "Page Renamed" in (window.last_toast or "")
            assert window.undo_toast is not None
            window.undo_toast.emit("button-clicked")
            assert wait_until(lambda: not window.operation_busy)
            assert (self._harness.vault / "Home.md").is_file()
            assert not (self._harness.vault / "Start.md").exists()
            assert "# Home" in (self._harness.vault / "Home.md").read_text(encoding="utf-8")
        finally:
            UndoHarness.stop(application)

    def test_move_undo_restores_path(self) -> None:
        """Undo after moving a page to the root restores its section."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Projects/Roadmap")
            assert window.activate_action("win.move-page", None)
            combo = window.move_page_location_combo
            assert isinstance(combo, Adw.ComboRow)
            combo.set_selected(0)
            assert window.move_page_button is not None
            window.move_page_button.emit("clicked")
            assert wait_until(lambda: not window.operation_busy)
            assert (self._harness.vault / "Roadmap.md").is_file()
            assert window.undo_toast is not None
            window.undo_toast.emit("button-clicked")
            assert wait_until(lambda: not window.operation_busy)
            assert (self._harness.vault / "Projects" / "Roadmap.md").is_file()
            assert not (self._harness.vault / "Roadmap.md").exists()
        finally:
            UndoHarness.stop(application)

    def test_delete_undo_restores_page_and_namespace(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """Undo after delete restores the page and its child."""
        monkeypatch.setattr(TrashService, "trash", self._harness.fake_trash)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("w")
            assert window.activate_action("win.delete-page", None)
            assert window.delete_dialog is not None
            window.delete_dialog.emit("response", "delete")
            assert wait_until(lambda: not (self._harness.vault / "w.md").exists())
            assert window.undo_available
            assert window.last_toast == "Page Deleted"
            assert window.undo_toast is not None
            window.undo_toast.emit("button-clicked")
            assert wait_until(lambda: not window.operation_busy)
            assert (self._harness.vault / "w.md").is_file()
            assert (self._harness.vault / "w" / "Child.md").is_file()
        finally:
            UndoHarness.stop(application)

    def test_dismissed_toast_removes_undo(self) -> None:
        """Undo is unavailable after the toast is dismissed."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Home")
            assert window.activate_action("win.rename-page", None)
            assert window.rename_page_name_entry is not None
            window.rename_page_name_entry.set_text("Start")
            assert window.rename_page_button is not None
            window.rename_page_button.emit("clicked")
            assert wait_until(lambda: not window.operation_busy)
            assert window.undo_available
            assert window.undo_toast is not None
            window.undo_toast.emit("dismissed")
            assert not window.undo_available
        finally:
            UndoHarness.stop(application)

    def test_failed_undo_shows_the_banner(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed restore reports a rollback banner."""
        monkeypatch.setattr(TrashService, "trash", self._harness.fake_trash)

        def fail(_backup: DeletionBackup, _slug: object) -> None:
            message = "restore failed"
            raise OSError(message)

        monkeypatch.setattr(DeletionBackup, "restore_page", fail)
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("w")
            assert window.activate_action("win.delete-page", None)
            assert window.delete_dialog is not None
            window.delete_dialog.emit("response", "delete")
            assert wait_until(lambda: not (self._harness.vault / "w.md").exists())
            assert window.undo_toast is not None
            window.undo_toast.emit("button-clicked")
            assert wait_until(lambda: window.banner.get_revealed())
            assert "rolled back" in window.banner.get_title()
        finally:
            UndoHarness.stop(application)
