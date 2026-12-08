# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the opt-in table of contents."""

import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.ui

CONTENT_TYPE = "text/vnd.cartapacio.page+markdown"
CREATED = '"2026-01-01T00:00:00Z"'


class TocHarness:
    """Start an isolated application over a vault with heading pages."""

    def __init__(self) -> None:
        """Create the vault, pages, and settings."""
        self.builder = VaultBuilder()
        self.factory = MemorySettingsFactory()
        self._add_page("WithToc", toc=True)
        self._add_page("WithoutToc", toc=False)

    def _add_page(self, name: str, *, toc: bool) -> None:
        toc_line = "toc: true\n" if toc else ""
        document = (
            "---\n"
            f"content-type: {CONTENT_TYPE}\n"
            "schema-version: 1\n"
            f"created: {CREATED}\n"
            f"{toc_line}"
            "---\n"
            "\n"
            f"# {name}\n"
            "\n"
            "## Alpha\n"
            "\n"
            "### Beta\n"
            "\n"
            "## Alpha\n"
        )
        self.builder.add_raw(f"{name}.md", document)

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=self.builder.root),
            application_id=f"io.github.knkillname.CartapacioToc{uuid.uuid4().hex}",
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
        """Remove the temporary vault and schema."""
        self.builder.close()
        self.factory.close()


class TestTableOfContents:
    """The switch reaches the preview and leaves the source untouched."""

    def setup_method(self) -> None:
        """Create the harness."""
        self._harness = TocHarness()

    def teardown_method(self) -> None:
        """Remove temporary state."""
        self._harness.close()

    def test_toc_appears_for_opted_in_page(self) -> None:
        """A page with toc: true shows a generated nav."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("WithToc")
            html = window.preview_view.current_html
            assert 'class="page-toc"' in html
            assert 'href="#alpha"' in html
            assert 'href="#alpha-2"' in html
            assert 'class="toc-skip" href="#main-content"' in html
        finally:
            TocHarness.stop(application)

    def test_toc_is_absent_without_the_switch(self) -> None:
        """A page without toc: true stays unchanged."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("WithoutToc")
            assert 'class="page-toc"' not in window.preview_view.current_html
        finally:
            TocHarness.stop(application)

    def test_toc_is_not_added_to_the_editor_source(self) -> None:
        """The generated nav never appears in the page text."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.open_key("WithToc")
            source = window.editor_view.get_text()
            assert "toc: true" in source
            assert "<nav" not in source
            assert "page-toc" not in source
        finally:
            TocHarness.stop(application)
