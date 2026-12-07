# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for rewrite progress, busy state, and failure feedback."""

import pathlib
import shutil
import tempfile
import time
import uuid
from collections.abc import Callable

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.application.vault import OperationSummary, RenamePage
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.domain.pages.slug import PageName, Slug
from cartapacio.window import CartapacioWindow
from tests.support.glib import wait_until
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

HOME_INDEX = 3


class FeedbackHarness:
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
            application_id=f"io.github.knkillname.CartapacioFeedback{uuid.uuid4().hex}",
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


class TestLinkRewriteFeedback:
    """Rewrites restore the UI, report counts, and surface failures."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = FeedbackHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def rename(self, window: CartapacioWindow, name: str) -> None:
        """Open the rename dialog, set a name, and confirm."""
        assert window.activate_action("win.rename-page", None)
        assert window.rename_page_name_entry is not None
        window.rename_page_name_entry.set_text(name)
        assert window.rename_page_button is not None
        assert window.rename_page_button.get_sensitive()
        window.rename_page_button.emit("clicked")

    def test_small_operation_skips_the_progress_bar(self) -> None:
        """A fast rewrite completes without revealing the bar."""
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            self.rename(window, "Start")
            assert wait_until(lambda: not window.operation_busy)
            assert not window.operation_progress_used
            assert not window.operation_progress.get_visible()
            assert window.last_operation_summary is not None
            assert window.last_operation_summary.pages_moved == 1
            assert "links updated in" in (window.last_toast or "")
        finally:
            FeedbackHarness.stop(application)

    def test_large_operation_shows_progress_and_disables_controls(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A slow rewrite reveals the bar and disables navigation/editing."""
        original = RenamePage.execute

        def slow(
            self: RenamePage,
            source: Slug,
            name: PageName,
            *,
            progress: Callable[[int, int], None] | None = None,
        ) -> OperationSummary:
            time.sleep(0.08)
            return original(self, source, name, progress=progress)

        monkeypatch.setattr(RenamePage, "execute", slow)
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            window.operation_progress_delay = 0
            self.rename(window, "Start")
            assert wait_until(lambda: window.operation_busy)
            assert wait_until(lambda: window.operation_progress_used)
            assert not window.edit_toggle.get_sensitive()
            assert not window.sidebar_list.get_sensitive()
            assert wait_until(lambda: not window.operation_busy)
            assert not window.operation_progress.get_visible()
            assert window.edit_toggle.get_sensitive()
            assert window.sidebar_list.get_sensitive()
        finally:
            FeedbackHarness.stop(application)

    def test_failed_operation_rolls_back_and_shows_the_banner(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed rewrite leaves files intact and reveals the banner."""

        def fail(_self: RenamePage, _source: object, _name: object, *, progress: object = None) -> object:
            del progress
            message = "boom"
            raise OSError(message)

        monkeypatch.setattr(RenamePage, "execute", fail)
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            self.rename(window, "Start")
            assert wait_until(lambda: window.banner.get_revealed())
            assert "rolled back" in window.banner.get_title()
            assert (self._harness.vault / "Home.md").is_file()
            assert not (self._harness.vault / "Start.md").exists()
            assert wait_until(lambda: not window.operation_busy)
        finally:
            FeedbackHarness.stop(application)

    def test_unmanaged_links_are_reported(self) -> None:
        """Raw HTML links produce a report after a rewrite."""
        home = self._harness.vault / "Home.md"
        home.write_text(
            home.read_text(encoding="utf-8") + '\n<a href="Projects/Roadmap.md">Raw</a>\n',
            encoding="utf-8",
        )
        application = self._harness.start()
        try:
            window = self._harness.select_home(application)
            self.rename(window, "Start")
            assert wait_until(lambda: window.unmanaged_dialog is not None)
            dialog = window.unmanaged_dialog
            assert isinstance(dialog, Adw.AlertDialog)
            assert "Projects/Roadmap.md" in (dialog.get_body() or "")
            dialog.close()
        finally:
            FeedbackHarness.stop(application)
