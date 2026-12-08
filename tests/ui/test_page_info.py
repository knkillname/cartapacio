# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the read-only Page Information surface."""

import datetime
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.domain.pages.outline import PageOutline
from cartapacio.domain.pages.page import Page
from cartapacio.pageinfodialog import PageInfoDetails, PageInfoDialog
from cartapacio.settings import Appearance
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.ui

MODIFIED = datetime.datetime(2026, 2, 1, tzinfo=datetime.UTC)


class Documents:
    """Build page documents for the dialog."""

    @staticmethod
    def page(*extra: str, body: str = "# Page\n\nSome body words.\n") -> Page:
        """Return a page with the given metadata lines."""
        document = "\n".join(
            [
                "---",
                "content-type: text/vnd.cartapacio.page+markdown",
                "schema-version: 1",
                'created: "2026-01-01T00:00:00Z"',
                *extra,
                "---",
                "",
                body,
            ],
        )
        return Page.from_document("Page.md", document)


class DialogHarness:
    """Present one Page Information dialog in a real window."""

    def __init__(self, page: Page, *, inbound: int = 0, outbound: int = 0) -> None:
        """Build the parent window and dialog."""
        self.window = Gtk.Window()
        self.window.present()
        outline = PageOutline.from_body(page.body, "Page")
        self.dialog = PageInfoDialog(
            page,
            outline,
            PageInfoDetails(modified=MODIFIED, inbound=inbound, outbound=outbound),
        )
        self.dialog.present(self.window)

    def close(self) -> None:
        """Destroy the parent window."""
        self.window.destroy()


def entries(widget: Gtk.Widget) -> list[Gtk.Widget]:
    """Return every descendant of a widget."""
    found: list[Gtk.Widget] = []
    child = widget.get_first_child()
    while child is not None:
        found.append(child)
        found.extend(entries(child))
        child = child.get_next_sibling()
    return found


class TestPageInfoRows:
    """The dialog shows read-only page facts and metadata."""

    def test_shows_page_facts(self) -> None:
        """Title, times, words, headings, and link counts appear."""
        page = Documents.page(body="# Real Title\n\n## Section\n\nFour body words.\n")
        harness = DialogHarness(page, inbound=2, outbound=3)
        try:
            rows = harness.dialog.rows
            assert rows["Title"].get_subtitle() == "Real Title"
            assert rows["Created"].get_subtitle() == page.header.created.astimezone().isoformat(
                timespec="seconds",
            )
            assert rows["Modified"].get_subtitle() == MODIFIED.astimezone().isoformat(
                timespec="seconds",
            )
            assert rows["Words"].get_subtitle() == "6"
            assert rows["Headings"].get_subtitle() == "2: Real Title, Section"
            assert rows["Inbound Links"].get_subtitle() == "2"
            assert rows["Outbound Links"].get_subtitle() == "3"
        finally:
            harness.close()

    def test_shows_metadata(self) -> None:
        """Optional metadata values appear in their own rows."""
        page = Documents.page(
            "description: A short summary",
            "categories: [Guides, How To]",
            "tags: [python, gtk]",
            "aliases: [Start, Home]",
            "redirect: Guides/Index.md",
        )
        harness = DialogHarness(page)
        try:
            rows = harness.dialog.rows
            assert rows["Description"].get_subtitle() == "A short summary"
            assert rows["Categories"].get_subtitle() == "Guides, How To"
            assert rows["Tags"].get_subtitle() == "python, gtk"
            assert rows["Aliases"].get_subtitle() == "Start, Home"
            assert rows["Redirect"].get_subtitle() == "Guides/Index.md"
            assert harness.dialog.warning_rows == ()
        finally:
            harness.close()

    def test_absent_metadata_uses_a_marker(self) -> None:
        """A page without metadata shows explicit empty values."""
        harness = DialogHarness(Documents.page())
        try:
            rows = harness.dialog.rows
            assert rows["Description"].get_subtitle() == "None"
            assert rows["Categories"].get_subtitle() == "None"
            assert rows["Tags"].get_subtitle() == "None"
            assert rows["Aliases"].get_subtitle() == "None"
            assert rows["Redirect"].get_subtitle() == "None"
        finally:
            harness.close()

    def test_shows_metadata_warnings(self) -> None:
        """Invalid metadata produces a warning row naming the field."""
        harness = DialogHarness(Documents.page("description: 42"))
        try:
            warnings = harness.dialog.warning_rows
            assert len(warnings) == 1
            assert warnings[0].get_title() == "Warning: description"
            subtitle = warnings[0].get_subtitle() or ""
            assert "description" in subtitle
        finally:
            harness.close()

    def test_is_read_only(self) -> None:
        """The dialog contains value rows but no editable entry widgets."""
        harness = DialogHarness(Documents.page("tags: [python]"))
        try:
            assert all(isinstance(row, Adw.ActionRow) for row in harness.dialog.rows.values())
            assert not any(isinstance(widget, Gtk.Entry) for widget in entries(harness.dialog))
        finally:
            harness.close()

    def test_handles_a_missing_modified_time(self) -> None:
        """An unknown modified time is shown as such."""
        page = Documents.page()
        parent = Gtk.Window()
        parent.present()
        dialog = PageInfoDialog(page, PageOutline.from_body(page.body, "Page"))
        try:
            dialog.present(parent)
            assert dialog.rows["Modified"].get_subtitle() == "Unknown"
        finally:
            dialog.close()
            parent.destroy()


class PageInfoHarness:
    """Start an isolated application over a vault with metadata."""

    def __init__(self) -> None:
        """Write the pages and isolated settings."""
        self.builder = VaultBuilder()
        self.builder.add_page(
            "Page",
            "Body text.\n",
            extra=(
                "description: A short summary",
                "categories: [Guides]",
                "tags: [python, gtk]",
                "toc: true",
            ),
        )
        self.builder.add_page("Other", "See [Page](Page.md).\n")
        self.factory = MemorySettingsFactory()

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        settings = self.factory.create()
        settings.appearance = Appearance.LIGHT
        application = CartapacioApplication(
            CommandOptions(vault=self.builder.root),
            application_id=f"io.github.knkillname.CartapacioInfo{uuid.uuid4().hex}",
            settings=settings,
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
        """Remove temporary state."""
        self.builder.close()
        self.factory.close()


class TestPageInfoAction:
    """The page action opens Page Information for the current page."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = PageInfoHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_action_opens_the_dialog(self) -> None:
        """The current page's metadata and link counts are shown."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Page")
            assert window.activate_action("win.page-info", None)
            dialog = window.page_info_dialog
            assert dialog is not None
            assert dialog.rows["Description"].get_subtitle() == "A short summary"
            assert dialog.rows["Inbound Links"].get_subtitle() == "1"
            assert dialog.rows["Outbound Links"].get_subtitle() == "0"
        finally:
            PageInfoHarness.stop(application)

    def test_opening_the_dialog_does_not_rewrite_the_page(self) -> None:
        """Page Information leaves the front matter byte-identical."""
        path = self._harness.builder.root / "Page.md"
        before = path.read_bytes()
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("Page")
            assert window.activate_action("win.page-info", None)
            assert window.page_info_dialog is not None
            assert path.read_bytes() == before
        finally:
            PageInfoHarness.stop(application)
