# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for save failures, retry, details, and close safety."""

import pathlib
import shutil
import tempfile
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.infrastructure.filesystem.repository import (
    FileSystemPageRepository,
)
from cartapacio.window import CartapacioWindow
from tests.support.glib import pump
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

HOME_INDEX = 3


class SaveHarness:
    """Start an isolated application with a writable fixture copy."""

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
            application_id=f"io.github.knkillname.CartapacioSave{uuid.uuid4().hex}",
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

    def select_home(self, application: CartapacioApplication) -> CartapacioWindow:
        """Select the Home page."""
        window = self.window(application)
        selection = window.sidebar_list.get_model()
        assert isinstance(selection, Gtk.SingleSelection)
        selection.set_selected(HOME_INDEX)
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


class TestSaveFailure:
    """Save errors preserve the buffer and offer recovery."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = SaveHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def fail_write(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """Make page writes fail with a permission error."""

        def fail(_repository: FileSystemPageRepository, _page: object) -> None:
            message = "read-only"
            raise PermissionError(message)

        monkeypatch.setattr(FileSystemPageRepository, "write_page", fail)

    def make_change(self, window: CartapacioWindow) -> None:
        """Append text and request an immediate save."""
        window.edit_toggle.set_active(True)
        buffer = window.editor_view.buffer
        buffer.place_cursor(buffer.get_end_iter())
        buffer.insert_at_cursor("\nDo not lose me.\n")

    def test_permission_failure_shows_banner_and_details(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A permission error is classified and the buffer remains."""
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            self.make_change(window)
            self.fail_write(monkeypatch)
            assert not window.autosave.flush()
            pump()
            assert window.banner.get_revealed()
            assert window.banner.get_title() == "Could Not Save Page"
            assert window.last_save_error_kind == "permission"
            assert "Do not lose me." in window.editor_view.get_text()
            window.show_save_details()
            dialog = window.save_details_dialog
            assert isinstance(dialog, Adw.AlertDialog)
            body = dialog.get_body() or ""
            assert "permission" in body
            assert "Retry" in body
            dialog.close()
        finally:
            SaveHarness.stop(application)

    def test_retry_saves_after_permission_is_fixed(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """Retry writes the retained buffer after the error clears."""
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            self.make_change(window)
            self.fail_write(monkeypatch)
            assert not window.autosave.flush()
            pump()
            assert window.banner.get_revealed()
            monkeypatch.undo()
            assert window.retry_save()
            pump()
            assert not window.banner.get_revealed()
            content = (self._harness.vault / "Home.md").read_text(encoding="utf-8")
            assert "Do not lose me." in content
            assert window.last_toast == "Page Saved"
        finally:
            SaveHarness.stop(application)

    def test_close_is_held_until_content_is_saved(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed save prevents closing without destroying the buffer."""
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            self.make_change(window)
            self.fail_write(monkeypatch)
            assert not window.autosave.flush()
            pump()
            assert not window.try_close()
            assert "Do not lose me." in window.editor_view.get_text()
            monkeypatch.undo()
            assert window.retry_save()
            assert window.try_close()
        finally:
            SaveHarness.stop(application)
