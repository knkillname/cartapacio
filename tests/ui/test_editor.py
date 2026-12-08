# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the Markdown editor and autosave wiring."""

import pathlib
import shutil
import tempfile
import time
import uuid

import pytest
from gi.repository import GLib

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Gtk
from cartapacio.cli import CommandOptions
from cartapacio.infrastructure.filesystem.repository import (
    FileSystemPageRepository,
)
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

HOME_INDEX = 3


class ReadOnlyError(OSError):
    """Raised by the test double when the page cannot be written."""

    def __init__(self) -> None:
        """Build the failure with its observable message."""
        super().__init__("read-only")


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


class EditorHarness:
    """Start an isolated application over the basic fixture vault."""

    def __init__(self) -> None:
        """Create isolated settings and a writable fixture copy."""
        self.factory = MemorySettingsFactory()
        self._directory = tempfile.TemporaryDirectory()
        self.vault = pathlib.Path(self._directory.name) / "basic"
        shutil.copytree(FixtureVaults.path("basic"), self.vault)

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=self.vault),
            application_id=f"io.github.knkillname.CartapacioEditor{uuid.uuid4().hex}",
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

    def open_home(self, application: CartapacioApplication) -> CartapacioWindow:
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


class TestEditorMode:
    """The page state switches between preview and source."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = EditorHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_page_opens_in_preview_mode(self) -> None:
        """A page opens in preview with an enabled edit toggle."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            assert window.page_page.get_visible_child_name() == "preview"
            assert window.edit_toggle.get_sensitive()
            assert not window.edit_toggle.get_active()
        finally:
            EditorHarness.stop(application)

    def test_toggle_shows_the_source_document(self) -> None:
        """The editor contains the full document, including front matter."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            window.edit_toggle.set_active(True)
            assert window.page_page.get_visible_child_name() == "edit"
            text = window.editor_view.get_text()
            assert "schema-version: 1" in text
            assert "# Home" in text
        finally:
            EditorHarness.stop(application)

    def test_edit_toggle_is_disabled_without_a_page(self) -> None:
        """The edit toggle is insensitive before a page is selected."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert not window.edit_toggle.get_sensitive()
            assert not window.edit_toggle.get_active()
        finally:
            EditorHarness.stop(application)

    def test_start_editing_opens_the_current_page(self) -> None:
        """The New Page flow can request edit mode directly."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            window.start_editing()
            assert window.edit_toggle.get_active()
            assert window.page_page.get_visible_child_name() == "edit"
        finally:
            EditorHarness.stop(application)


class TestAutosaveWiring:
    """Typing saves through the debounced controller."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = EditorHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    @staticmethod
    def append(window: CartapacioWindow, text: str) -> None:
        """Append text to the editor buffer."""
        buffer = window.editor_view.buffer
        buffer.insert(buffer.get_end_iter(), text)

    def test_editing_is_saved(self) -> None:
        """Flushing writes the edited document to disk."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            window.edit_toggle.set_active(True)
            self.append(window, "\nAdded by the editor.\n")
            assert window.autosave.flush()
            content = (self._harness.vault / "Home.md").read_text(
                encoding="utf-8",
            )
            assert "Added by the editor." in content
        finally:
            EditorHarness.stop(application)

    def test_toggling_preview_shows_saved_content(self) -> None:
        """The preview refreshes from the saved page."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            window.edit_toggle.set_active(True)
            self.append(window, "\nFresh preview text.\n")
            assert window.autosave.flush()
            window.edit_toggle.set_active(False)
            assert "Fresh preview text." in window.preview_view.current_html
        finally:
            EditorHarness.stop(application)

    def test_invalid_header_shows_banner(self) -> None:
        """Removing the header reports an error and keeps the file."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            before = (self._harness.vault / "Home.md").read_text(
                encoding="utf-8",
            )
            window.edit_toggle.set_active(True)
            window.editor_view.buffer.set_text("no header\n")
            assert not window.autosave.flush()
            pump()
            assert window.banner.get_revealed()
            assert window.banner.get_title() == "Page header is missing or invalid"
            after = (self._harness.vault / "Home.md").read_text(
                encoding="utf-8",
            )
            assert after == before
        finally:
            EditorHarness.stop(application)

    def test_save_failure_shows_banner_and_keeps_buffer(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A write failure keeps the buffer and reveals the banner."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            window.edit_toggle.set_active(True)
            self.append(window, "\nDo not lose me.\n")

            def fail(_repository: FileSystemPageRepository, _page: object) -> None:
                raise ReadOnlyError

            monkeypatch.setattr(FileSystemPageRepository, "write_page", fail)
            assert not window.autosave.flush()
            pump()
            assert window.banner.get_revealed()
            assert window.banner.get_title() == "Could Not Save Page"
            assert "Do not lose me." in window.editor_view.get_text()

            monkeypatch.undo()
            assert window.autosave.flush()
            content = (self._harness.vault / "Home.md").read_text(
                encoding="utf-8",
            )
            assert "Do not lose me." in content
        finally:
            EditorHarness.stop(application)

    def test_debounce_eventually_saves(self) -> None:
        """Typing saves without an explicit flush."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            window.edit_toggle.set_active(True)
            self.append(window, "\nDebounced text.\n")
            path = self._harness.vault / "Home.md"
            assert wait_until(
                lambda: "Debounced text." in path.read_text(encoding="utf-8"),
                timeout=3.0,
            )
        finally:
            EditorHarness.stop(application)


class TestEditDiscard:
    """The Discard control restores the edit-session baseline."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = EditorHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    @staticmethod
    def append(window: CartapacioWindow, text: str) -> None:
        """Append text to the editor buffer."""
        buffer = window.editor_view.buffer
        buffer.insert(buffer.get_end_iter(), text)

    def test_discard_button_follows_edit_mode(self) -> None:
        """The Discard button is visible only while editing."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            assert not window.discard_button.get_visible()
            window.edit_toggle.set_active(True)
            assert window.discard_button.get_visible()
            assert window._edit_baseline is not None  # noqa: SLF001
            window.edit_toggle.set_active(False)
            assert not window.discard_button.get_visible()
            assert window._edit_baseline is None  # noqa: SLF001
        finally:
            EditorHarness.stop(application)

    def test_discard_restores_the_saved_document(self) -> None:
        """Discard writes the baseline back and returns to preview."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            path = self._harness.vault / "Home.md"
            before = path.read_text(encoding="utf-8")
            window.edit_toggle.set_active(True)
            self.append(window, "\nDiscard me.\n")
            assert window.autosave.flush()
            assert path.read_text(encoding="utf-8") != before
            assert window.discard_edits()
            assert path.read_text(encoding="utf-8") == before
            assert window.editor_view.get_text() == before
            assert window.page_page.get_visible_child_name() == "preview"
            assert "Discard me." not in window.preview_view.current_html
            assert window.last_toast == "Changes Discarded"
        finally:
            EditorHarness.stop(application)

    def test_discard_cancels_pending_autosave(self) -> None:
        """A pending edit is dropped instead of written."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            path = self._harness.vault / "Home.md"
            before = path.read_text(encoding="utf-8")
            window.edit_toggle.set_active(True)
            self.append(window, "\nPending only.\n")
            assert window.autosave.pending is not None
            assert window.discard_edits()
            assert window.autosave.pending is None
            assert path.read_text(encoding="utf-8") == before
        finally:
            EditorHarness.stop(application)

    def test_discard_keeps_editor_on_failure(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed baseline write keeps the editor open."""

        def fail(_repository: FileSystemPageRepository, _page: object) -> None:
            raise ReadOnlyError

        monkeypatch.setattr(FileSystemPageRepository, "write_page", fail)
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            window.edit_toggle.set_active(True)
            self.append(window, "\nKeep this text.\n")
            assert not window.discard_edits()
            assert window.page_page.get_visible_child_name() == "edit"
            assert window.banner.get_revealed()
            assert "Keep this text." in window.editor_view.get_text()
        finally:
            EditorHarness.stop(application)

    def test_discard_defers_to_an_external_conflict(self) -> None:
        """Discard does not overwrite a page changed on disk."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            path = self._harness.vault / "Home.md"
            before = path.read_text(encoding="utf-8")
            window.edit_toggle.set_active(True)
            self.append(window, "\nLocal edit.\n")
            external = before.replace("# Home", "# Home\n\nExternal edit.\n")
            path.write_text(external, encoding="utf-8")
            window._show_conflict()  # noqa: SLF001
            assert not window.discard_edits()
            assert path.read_text(encoding="utf-8") == external
            assert window.conflict_banner.get_revealed()
        finally:
            EditorHarness.stop(application)


class TestEditorOperations:
    """Editing operations behave like a source editor."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = EditorHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_undo_and_redo(self) -> None:
        """Undo reverts an insertion and redo restores it."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            window.edit_toggle.set_active(True)
            editor = window.editor_view
            editor.set_text("hello")
            buffer = editor.buffer
            buffer.begin_user_action()
            buffer.insert(buffer.get_end_iter(), " world")
            buffer.end_user_action()
            assert editor.get_text() == "hello world"
            editor.undo()
            assert editor.get_text() == "hello"
            editor.redo()
            assert editor.get_text() == "hello world"
        finally:
            EditorHarness.stop(application)

    def test_bold_wraps_the_selection(self) -> None:
        """Bold surrounds selected text with double asterisks."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            window.edit_toggle.set_active(True)
            editor = window.editor_view
            editor.set_text("hello")
            buffer = editor.buffer
            buffer.select_range(
                buffer.get_iter_at_offset(0),
                buffer.get_iter_at_offset(5),
            )
            editor.bold()
            assert editor.get_text() == "**hello**"
        finally:
            EditorHarness.stop(application)

    def test_italic_wraps_the_selection(self) -> None:
        """Italic surrounds selected text with single asterisks."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            window.edit_toggle.set_active(True)
            editor = window.editor_view
            editor.set_text("hello")
            buffer = editor.buffer
            buffer.select_range(
                buffer.get_iter_at_offset(0),
                buffer.get_iter_at_offset(5),
            )
            editor.italic()
            assert editor.get_text() == "*hello*"
        finally:
            EditorHarness.stop(application)

    def test_select_all_selects_the_document(self) -> None:
        """Select All covers the full buffer."""
        application = self._harness.start()
        try:
            window = self._harness.open_home(application)
            window.edit_toggle.set_active(True)
            editor = window.editor_view
            editor.set_text("hello")
            editor.select_all()
            bounds = editor.buffer.get_selection_bounds()
            assert bounds
            start, end = bounds
            assert editor.buffer.get_text(start, end, True) == "hello"
        finally:
            EditorHarness.stop(application)
