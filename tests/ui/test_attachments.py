# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for adding, linking, dropping, and opening attachments."""

import pathlib
import shutil
import tempfile
import time
import uuid

import pytest
from gi.repository import GLib

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Gio, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

PROJECTS_INDEX = 0
HOME_INDEX = 3
IMAGE = b"\x89PNG\r\n\x1a\nfixture"


def pump() -> None:
    """Run pending main-loop work."""
    context = GLib.MainContext.default()
    while context.iteration(False):
        pass


def wait_until(predicate: object, timeout: float = 5.0) -> bool:
    """Pump the loop until a predicate becomes true."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        pump()
        if callable(predicate) and predicate():
            return True
        time.sleep(0.01)
    return False


class AttachmentHarness:
    """Start an isolated application with a writable fixture copy."""

    def __init__(self) -> None:
        """Create isolated settings and a writable vault copy."""
        self.factory = MemorySettingsFactory()
        self._directory = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self._directory.name)
        self.vault = self.root / "basic"
        shutil.copytree(FixtureVaults.path("basic"), self.vault)

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=self.vault),
            application_id=f"io.github.knkillname.CartapacioAttach{uuid.uuid4().hex}",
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

    def source(self, name: str, data: bytes = b"content") -> pathlib.Path:
        """Write a source file outside the vault."""
        path = self.root / name
        path.write_bytes(data)
        return path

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


class TestAttachments:
    """Attachments are copied, linked, previewed, and opened."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = AttachmentHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def test_action_is_registered(self) -> None:
        """The page action exists and is no longer a placeholder."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.lookup_action("add-attachment") is not None
        finally:
            AttachmentHarness.stop(application)

    def test_adds_an_image_and_inserts_a_link(self) -> None:
        """Adding an image copies it and inserts image Markdown."""
        application = self._harness.start()
        try:
            window = self._harness.select(application, HOME_INDEX)
            source = self._harness.source("pic.png", IMAGE)
            assert window.add_attachment(source)
            copied = self._harness.vault / "Home" / "pic.png"
            assert copied.read_bytes() == IMAGE
            page = (self._harness.vault / "Home.md").read_text(encoding="utf-8")
            assert "![pic.png](Home/pic.png)" in page
            assert window.page_page.get_visible_child_name() == "edit"
            assert "![pic.png](Home/pic.png)" in window.editor_view.get_text()
            assert window.last_toast == "Attachment Added"
            assert not window.attachment_progress_used
            assert not window.attachment_progress.get_visible()
        finally:
            AttachmentHarness.stop(application)

    def test_duplicate_names_are_deterministic(self) -> None:
        """A second file with the same name gains a suffix."""
        application = self._harness.start()
        try:
            window = self._harness.select(application, HOME_INDEX)
            source = self._harness.source("pic.png", IMAGE)
            assert window.add_attachment(source)
            assert window.add_attachment(source)
            assert (self._harness.vault / "Home" / "pic.png").is_file()
            assert (self._harness.vault / "Home" / "pic-2.png").is_file()
            page = (self._harness.vault / "Home.md").read_text(encoding="utf-8")
            assert "Home/pic-2.png" in page
        finally:
            AttachmentHarness.stop(application)

    def test_drop_adds_a_file(self) -> None:
        """A dropped file follows the same path as the dialog."""
        application = self._harness.start()
        try:
            window = self._harness.select(application, HOME_INDEX)
            source = self._harness.source("dropped.txt", b"dropped")

            class FakeValue:
                def get_files(self) -> list[Gio.File]:
                    return [Gio.File.new_for_path(str(source))]

            assert window.add_dropped_files(FakeValue())
            assert (self._harness.vault / "Home" / "dropped.txt").is_file()
            page = (self._harness.vault / "Home.md").read_text(encoding="utf-8")
            assert "[dropped.txt](Home/dropped.txt)" in page
        finally:
            AttachmentHarness.stop(application)

    def test_large_copy_uses_the_progress_bar(self) -> None:
        """A file above the threshold uses the progress bar."""
        application = self._harness.start()
        try:
            window = self._harness.select(application, HOME_INDEX)
            source = self._harness.source("large.bin", b"x" * (5 * 1024 * 1024 + 1))
            assert window.add_attachment(source)
            assert window.attachment_progress_used
            assert wait_until(
                lambda: (self._harness.vault / "Home" / "large.bin").is_file(),
            )
            assert wait_until(lambda: not window.attachment_progress.get_visible())
            assert wait_until(lambda: window.last_toast == "Attachment Added")
            page = (self._harness.vault / "Home.md").read_text(encoding="utf-8")
            assert "Home/large.bin" in page
        finally:
            AttachmentHarness.stop(application)

    def test_image_renders_in_preview(self) -> None:
        """An image link produces an image in the preview document."""
        application = self._harness.start()
        try:
            window = self._harness.select(application, HOME_INDEX)
            source = self._harness.source("pic.png", IMAGE)
            assert window.add_attachment(source)
            window.edit_toggle.set_active(False)
            assert wait_until(
                lambda: "<img" in window.preview_view.current_html,
            )
            assert "Home/pic.png" in window.preview_view.current_html
        finally:
            AttachmentHarness.stop(application)

    def test_attachment_link_opens_with_the_default_application(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A non-page file link is handed to the desktop."""
        opened: list[str] = []

        def record(uri: str, _context: object) -> bool:
            opened.append(uri)
            return True

        monkeypatch.setattr(Gio.AppInfo, "launch_default_for_uri", record)
        application = self._harness.start()
        try:
            window = self._harness.select(application, HOME_INDEX)
            source = self._harness.source("pic.png", IMAGE)
            assert window.add_attachment(source)
            copied = self._harness.vault / "Home" / "pic.png"
            assert window.preview_view.handle_uri(copied.as_uri()).value == "internal"
            assert opened == [copied.as_uri()]
        finally:
            AttachmentHarness.stop(application)

    def test_section_does_not_add_an_attachment(self) -> None:
        """The action is a no-op without a page."""
        application = self._harness.start()
        try:
            window = self._harness.select(application, PROJECTS_INDEX)
            source = self._harness.source("pic.png", IMAGE)
            assert not window.add_attachment(source)
            assert not (self._harness.vault / "Projects" / "pic.png").exists()
        finally:
            AttachmentHarness.stop(application)
