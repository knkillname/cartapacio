# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for read-only newer-schema pages."""

import pathlib
import shutil
import tempfile
import time
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

FUTURE_DOCUMENT = (
    "---\n"
    "content-type: text/vnd.cartapacio.page+markdown\n"
    "schema-version: 2\n"
    'created: "2026-01-01T00:00:00Z"\n'
    "---\n\n"
    "# Future\n\n"
    "Written by a newer application.\n"
)


class NewerHarness:
    """Start an isolated application with a future-schema page."""

    def __init__(self) -> None:
        """Create isolated settings and a writable vault copy."""
        self.factory = MemorySettingsFactory()
        self._directory = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self._directory.name)
        self.vault = self.root / "basic"
        shutil.copytree(FixtureVaults.path("basic"), self.vault)
        (self.vault / "Future.md").write_text(FUTURE_DOCUMENT, encoding="utf-8")

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=self.vault),
            application_id=f"io.github.knkillname.CartapacioFuture{uuid.uuid4().hex}",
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


class TestNewerSchema:
    """Newer pages open read-only and never write."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = NewerHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def test_newer_page_is_read_only(self) -> None:
        """The banner, details, and disabled controls explain the state."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Future")
            assert window.newer_schema_banner.get_revealed()
            assert not window.edit_toggle.get_sensitive()
            assert not window.menu_button.get_sensitive()
            window.show_schema_details()
            dialog = window.schema_dialog
            assert isinstance(dialog, Adw.AlertDialog)
            body = dialog.get_body() or ""
            assert "version 2" in body
            assert "read-only" in body.lower()
            dialog.close()
        finally:
            NewerHarness.stop(application)

    def test_page_actions_are_disabled_for_newer_pages(self) -> None:
        """Rename and attachment actions do nothing."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Future")
            assert window.activate_action("win.rename-page", None)
            assert window.rename_page_dialog is None
            source = self._harness.root / "pic.png"
            source.write_bytes(b"image")
            assert not window.add_attachment(source)
            assert not (self._harness.vault / "Future" / "pic.png").exists()
        finally:
            NewerHarness.stop(application)

    def test_opening_a_newer_page_does_not_write(self) -> None:
        """Opening and waiting leaves the file untouched."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            path = self._harness.vault / "Future.md"
            before = path.stat()
            time.sleep(0.1)
            assert window.open_key("Future")
            time.sleep(0.2)
            after = path.stat()
            assert after.st_mtime_ns == before.st_mtime_ns
            assert after.st_size == before.st_size
        finally:
            NewerHarness.stop(application)

    def test_supported_page_stays_editable(self) -> None:
        """Older supported schemas keep the normal editing controls."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Home")
            assert not window.newer_schema_banner.get_revealed()
            assert window.edit_toggle.get_sensitive()
            assert window.menu_button.get_sensitive()
        finally:
            NewerHarness.stop(application)
