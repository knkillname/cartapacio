# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for deleting pages and sections."""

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
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

PROJECTS_INDEX = 0
HOME_INDEX = 3
W_INDEX = 5


class DeleteHarness:
    """Start an isolated application with a writable fixture copy."""

    def __init__(self) -> None:
        """Create isolated settings, a vault copy, and a fake trash."""
        self.factory = MemorySettingsFactory()
        self._directory = tempfile.TemporaryDirectory()
        self.vault = pathlib.Path(self._directory.name) / "basic"
        shutil.copytree(FixtureVaults.path("basic"), self.vault)
        self.trash = pathlib.Path(self._directory.name) / "trash"
        self.trash.mkdir()

    def fake_trash(self, path: pathlib.Path) -> None:
        """Move a path into the fake trash."""
        shutil.move(str(path), str(self.trash / path.name))

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=self.vault),
            application_id=f"io.github.knkillname.CartapacioDelete{uuid.uuid4().hex}",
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


class TestDeleteDialog:
    """Delete confirmations name consequences and trash content."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = DeleteHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def test_delete_page_dialog(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """The page dialog reports pages, attachments, and links."""
        monkeypatch.setattr(TrashService, "trash", self._harness.fake_trash)
        application = self._harness.start()
        try:
            window = self._harness.select(application, W_INDEX)
            assert window.activate_action("win.delete-page", None)
            dialog = window.delete_dialog
            assert isinstance(dialog, Adw.AlertDialog)
            assert dialog.get_heading() == "Delete Page?"
            body = dialog.get_body() or ""
            assert "page(s)" in body
            assert "attachment(s)" in body
            assert "link(s)" in body
            dialog.emit("response", "cancel")
            assert (self._harness.vault / "w.md").is_file()
        finally:
            DeleteHarness.stop(application)

    def test_delete_page_moves_to_trash(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """Confirming a page delete trashes the file and namespace."""
        monkeypatch.setattr(TrashService, "trash", self._harness.fake_trash)
        application = self._harness.start()
        try:
            window = self._harness.select(application, W_INDEX)
            assert window.activate_action("win.delete-page", None)
            assert window.delete_dialog is not None
            window.delete_dialog.emit("response", "delete")
            assert (self._harness.trash / "w.md").is_file()
            assert (self._harness.trash / "w").is_dir()
            assert not (self._harness.vault / "w.md").exists()
            assert window.last_toast == "Page Deleted"
            assert window.content_stack.get_visible_child_name() == "no-selection"
        finally:
            DeleteHarness.stop(application)

    def test_delete_section_dialog(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """The section dialog reports its descendants."""
        monkeypatch.setattr(TrashService, "trash", self._harness.fake_trash)
        application = self._harness.start()
        try:
            window = self._harness.select(application, PROJECTS_INDEX)
            assert window.activate_action("win.delete-section", None)
            dialog = window.delete_dialog
            assert isinstance(dialog, Adw.AlertDialog)
            assert dialog.get_heading() == "Delete Section?"
            body = dialog.get_body() or ""
            assert "page(s)" in body
            dialog.emit("response", "cancel")
            assert (self._harness.vault / "Projects").is_dir()
        finally:
            DeleteHarness.stop(application)

    def test_delete_section_moves_to_trash(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """Confirming a section delete trashes the subtree."""
        monkeypatch.setattr(TrashService, "trash", self._harness.fake_trash)
        application = self._harness.start()
        try:
            window = self._harness.select(application, PROJECTS_INDEX)
            assert window.activate_action("win.delete-section", None)
            assert window.delete_dialog is not None
            window.delete_dialog.emit("response", "delete")
            assert (self._harness.trash / "Projects").is_dir()
            assert not (self._harness.vault / "Projects").exists()
            assert window.last_toast == "Section Deleted"
            assert window.content_stack.get_visible_child_name() == "no-selection"
        finally:
            DeleteHarness.stop(application)

    def test_actions_ignore_the_wrong_selection(self) -> None:
        """Page and section delete actions stay type-specific."""
        application = self._harness.start()
        try:
            window = self._harness.select(application, PROJECTS_INDEX)
            assert window.activate_action("win.delete-page", None)
            assert window.delete_dialog is None
            window = self._harness.select(application, HOME_INDEX)
            assert window.activate_action("win.delete-section", None)
            assert window.delete_dialog is None
        finally:
            DeleteHarness.stop(application)
