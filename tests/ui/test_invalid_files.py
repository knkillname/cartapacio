# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the invalid-files banner, review, and refresh."""

import pathlib
import shutil
import tempfile
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.glib import wait_until
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

HEADER = (
    '---\ncontent-type: text/vnd.cartapacio.page+markdown\nschema-version: 1\ncreated: "2026-01-01T00:00:00Z"\n---\n\n'
)


class InvalidHarness:
    """Start an isolated application over the invalid-file fixture."""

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
            application_id=f"io.github.knkillname.CartapacioInvalid{uuid.uuid4().hex}",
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


class TestInvalidFilesBanner:
    """Invalid files are counted, explained, and refreshed."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = InvalidHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def test_banner_and_review_report_reasons(self) -> None:
        """The banner count matches the report and reasons are listed."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.invalid_entries
            assert window.invalid_banner.get_revealed()
            count = len(window.invalid_entries)
            title = window.invalid_banner.get_title() or ""
            assert str(count) in title
            window.review_invalid_files()
            dialog = window.invalid_dialog
            assert isinstance(dialog, Adw.AlertDialog)
            body = dialog.get_body() or ""
            for path, _reason in window.invalid_entries:
                assert path in body
            assert "Missing page header" in body or "Invalid page name" in body
            dialog.close()
        finally:
            InvalidHarness.stop(application)

    def test_review_does_not_modify_files(self) -> None:
        """Opening the report leaves invalid files untouched."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            path = self._harness.vault / "missingheader.md"
            before = path.read_text(encoding="utf-8")
            window.review_invalid_files()
            assert window.invalid_dialog is not None
            window.invalid_dialog.close()
            assert path.read_text(encoding="utf-8") == before
        finally:
            InvalidHarness.stop(application)

    def test_fixing_a_file_externally_adds_it(self) -> None:
        """A repaired invalid file becomes a page after refresh."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            before = len(window.invalid_entries)
            path = self._harness.vault / "missingheader.md"
            path.write_text(HEADER + "# Missing Header\n\nRepaired.\n", encoding="utf-8")
            assert wait_until(lambda: len(window.invalid_entries) < before)
            assert wait_until(lambda: "missingheader" in window.node_keys)
        finally:
            InvalidHarness.stop(application)
