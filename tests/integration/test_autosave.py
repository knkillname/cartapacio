# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for the debounced autosave controller."""

import datetime
import time

import pytest

from cartapacio.autosave import Autosave
from cartapacio.domain.pages.page import Page
from cartapacio.domain.pages.slug import Slug
from cartapacio.infrastructure.filesystem.repository import (
    FileSystemPageRepository,
)
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration

CREATED = datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC)


class DiskFullError(OSError):
    """Raised by the test double when a write should fail."""

    def __init__(self) -> None:
        """Build the failure with its observable message."""
        super().__init__("disk full")


class AutosaveHarness:
    """Write Notes.md through a real repository."""

    def __init__(self, vault: VaultBuilder) -> None:
        """Create the page and the save callback."""
        vault.add_page("Notes")
        self.repository = FileSystemPageRepository(vault.root)
        self.path = vault.root / "Notes.md"
        self.errors: list[Exception] = []
        self.saved: list[str] = []

    def build(self, *, delay: float = 0.01) -> Autosave:
        """Return an autosave wired to the repository."""
        return Autosave(
            self.save,
            delay=delay,
            on_error=self.errors.append,
            on_saved=self.saved.append,
        )

    def save(self, text: str) -> None:
        """Parse and write the document."""
        self.repository.write_page(Page.from_document("Notes.md", text))

    def document(self, body: str) -> str:
        """Return a valid document with the supplied body."""
        page = Page.create(Slug("Notes"), CREATED)
        return f"{page.header.raw}{body}"


class Wait:
    """Poll a predicate for a short period."""

    @staticmethod
    def until(predicate: object, timeout: float = 2.0) -> bool:
        """Return whether the predicate becomes true before the timeout."""
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if callable(predicate) and predicate():
                return True
            time.sleep(0.01)
        return False


class TestDebouncedSave:
    """Autosave writes the latest document after a quiet period."""

    def test_writes_the_latest_document(self, vault: VaultBuilder) -> None:
        """Only the last scheduled text is written."""
        harness = AutosaveHarness(vault)
        autosave = harness.build()
        first = harness.document("\n# Notes\n\nfirst\n")
        second = harness.document("\n# Notes\n\nsecond\n")
        autosave.schedule(first)
        autosave.schedule(second)
        assert Wait.until(lambda: "second" in harness.path.read_text(encoding="utf-8"))
        assert "first" not in harness.path.read_text(encoding="utf-8")
        assert harness.saved[-1] == second

    def test_flush_writes_immediately(self, vault: VaultBuilder) -> None:
        """Flushing bypasses the debounce delay."""
        harness = AutosaveHarness(vault)
        autosave = harness.build(delay=60.0)
        document = harness.document("\n# Notes\n\nflushed\n")
        autosave.schedule(document)
        assert autosave.flush()
        assert "flushed" in harness.path.read_text(encoding="utf-8")
        assert autosave.pending is None

    def test_cancel_discards_pending(self, vault: VaultBuilder) -> None:
        """Cancelling never writes the pending document."""
        harness = AutosaveHarness(vault)
        autosave = harness.build(delay=0.05)
        autosave.schedule(harness.document("\n# Notes\n\ncancelled\n"))
        autosave.cancel()
        time.sleep(0.1)
        assert "cancelled" not in harness.path.read_text(encoding="utf-8")

    def test_flush_without_pending_succeeds(self, vault: VaultBuilder) -> None:
        """A flush with nothing to write is a no-op success."""
        autosave = AutosaveHarness(vault).build()
        assert autosave.flush()
        assert autosave.pending is None


class TestFailures:
    """Invalid documents and write errors keep the buffer for retry."""

    def test_invalid_document_keeps_the_file(self, vault: VaultBuilder) -> None:
        """A missing header is reported and never saved."""
        harness = AutosaveHarness(vault)
        before = harness.path.read_text(encoding="utf-8")
        autosave = harness.build()
        autosave.schedule("not a Cartapacio page\n")
        assert not autosave.flush()
        assert harness.errors
        assert harness.path.read_text(encoding="utf-8") == before
        assert autosave.pending is not None

    def test_write_failure_keeps_the_buffer(
        self,
        vault: VaultBuilder,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed write reports the error and can be retried."""
        harness = AutosaveHarness(vault)
        before = harness.path.read_text(encoding="utf-8")
        document = harness.document("\n# Notes\n\nretry\n")

        def fail(_text: str) -> None:
            raise DiskFullError

        first = Autosave(fail, delay=60.0, on_error=harness.errors.append)
        first.schedule(document)
        assert not first.flush()
        assert first.pending == document
        assert harness.errors

        monkeypatch.setattr(first, "_save", harness.save)
        assert first.flush()
        assert "retry" in harness.path.read_text(encoding="utf-8")
        assert harness.path.read_text(encoding="utf-8") != before
