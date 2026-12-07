# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for external changes, conflicts, read-only state, and self-writes."""

import pathlib
import shutil
import tempfile
import time
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.glib import pump, wait_until
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

HOME_INDEX = 3
CONTENT_TYPE = "text/vnd.cartapacio.page+markdown"


def page_document(body: str) -> str:
    """Return a valid page document with a Home H1."""
    return (
        "---\n"
        f"content-type: {CONTENT_TYPE}\n"
        "schema-version: 1\n"
        'created: "2026-01-01T00:00:00Z"\n'
        "---\n\n"
        "# Home\n\n"
        f"{body}\n"
    )


class ExternalHarness:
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
            application_id=f"io.github.knkillname.CartapacioExternal{uuid.uuid4().hex}",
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

    def write_home(self, body: str) -> None:
        """Replace Home.md with a valid external document."""
        (self.vault / "Home.md").write_text(page_document(body), encoding="utf-8")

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


class TestExternalChanges:
    """External edits reload clean pages and protect dirty buffers."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = ExternalHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def make_dirty(self, window: CartapacioWindow, text: str) -> None:
        """Append text through the buffer and wait for a pending save."""
        window.autosave.delay = 10.0
        window.edit_toggle.set_active(True)
        buffer = window.editor_view.buffer
        buffer.place_cursor(buffer.get_end_iter())
        buffer.insert_at_cursor(text)
        assert wait_until(lambda: window.autosave.pending is not None)

    def conflict(self, window: CartapacioWindow) -> None:
        """Wait for the conflict banner and open the review dialog."""
        assert wait_until(lambda: window.conflict_banner.get_revealed())
        window.review_conflict()
        assert isinstance(window.conflict_dialog, Adw.AlertDialog)

    def test_clean_external_edit_reloads_silently(self) -> None:
        """A clean page adopts the external document without a banner."""
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            self._harness.write_home("External body")
            assert wait_until(lambda: "External body" in window.editor_view.get_text())
            assert not window.conflict_banner.get_revealed()
        finally:
            ExternalHarness.stop(application)

    def test_dirty_external_edit_reloads_on_request(self) -> None:
        """Reload replaces the dirty buffer with the disk version."""
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            self.make_dirty(window, " local change")
            self._harness.write_home("External body")
            self.conflict(window)
            assert window.autosave.pending is None
            assert window.conflict_dialog is not None
            window.conflict_dialog.emit("response", "reload")
            assert wait_until(lambda: "External body" in window.editor_view.get_text())
            assert not window.conflict_banner.get_revealed()
        finally:
            ExternalHarness.stop(application)

    def test_dirty_external_edit_keeps_local_version(self) -> None:
        """Keep Mine writes the local buffer over the external version."""
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            self.make_dirty(window, " local change")
            self._harness.write_home("External body")
            self.conflict(window)
            assert window.conflict_dialog is not None
            window.conflict_dialog.emit("response", "keep")
            assert wait_until(
                lambda: "local change" in (self._harness.vault / "Home.md").read_text(encoding="utf-8"),
            )
            assert not window.conflict_banner.get_revealed()
            assert window.last_toast == "Kept local changes"
        finally:
            ExternalHarness.stop(application)

    def test_cancel_keeps_the_conflict_visible(self) -> None:
        """Cancel leaves the local buffer and banner untouched."""
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            self.make_dirty(window, " local change")
            self._harness.write_home("External body")
            self.conflict(window)
            assert window.conflict_dialog is not None
            window.conflict_dialog.emit("response", "cancel")
            assert window.conflict_banner.get_revealed()
            assert "local change" in window.editor_view.get_text()
        finally:
            ExternalHarness.stop(application)

    def test_invalid_external_header_removes_the_page(self) -> None:
        """An externally invalid page leaves the tree with an explanation."""
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            (self._harness.vault / "Home.md").write_text(
                "plain text without a header",
                encoding="utf-8",
            )
            assert wait_until(lambda: window.current_node is None)
            assert window.content_stack.get_visible_child_name() == "no-selection"
            assert wait_until(lambda: window.conflict_banner.get_revealed())
            assert "No Longer Valid" in window.conflict_banner.get_title()
        finally:
            ExternalHarness.stop(application)

    def test_self_write_does_not_show_a_conflict(self) -> None:
        """The app's own autosave is suppressed by the watcher."""
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            window.autosave.delay = 0.0
            window.edit_toggle.set_active(True)
            buffer = window.editor_view.buffer
            buffer.place_cursor(buffer.get_end_iter())
            buffer.insert_at_cursor(" self change")
            assert wait_until(
                lambda: "self change" in (self._harness.vault / "Home.md").read_text(encoding="utf-8"),
            )
            time.sleep(0.7)
            pump()
            assert not window.conflict_banner.get_revealed()
        finally:
            ExternalHarness.stop(application)

    def test_read_only_page_shows_the_banner(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A non-writable page reveals the read-only banner."""
        monkeypatch.setattr("cartapacio.window.os.access", lambda *_args: False)
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            assert window.read_only_banner.get_revealed()
            assert not window.edit_toggle.get_sensitive()
        finally:
            ExternalHarness.stop(application)
