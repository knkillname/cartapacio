# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for the filesystem page repository primitives."""

import datetime
import os
from pathlib import Path

import pytest

import cartapacio.domain.pages.header
from cartapacio.domain.pages.header import HeaderProblem
from cartapacio.domain.pages.page import Page, PageDocumentError
from cartapacio.domain.pages.repository import DestinationExistsError
from cartapacio.domain.pages.slug import Slug, VaultPath
from cartapacio.infrastructure.filesystem.repository import (
    FileSystemPageRepository,
)
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration


class WriteError(OSError):
    """Raised by the test double when replacement should fail."""


class MoveError(OSError):
    """Raised by the test double when a directory rename should fail."""


class Documents:
    """Build exact page documents for repository tests."""

    HEADER = (
        "---\r\n"
        f"content-type: {cartapacio.domain.pages.header.CONTENT_TYPE}\r\n"
        "schema-version: 1\r\n"
        'created: "2026-01-01T00:00:00Z"\r\n'
        "---\r\n"
    )
    CRLF = f"{HEADER}\r\n# Notes\r\n\r\nBody\r\n"
    CREATED = datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC)

    @classmethod
    def page(cls, slug: str) -> Page:
        """Return a created page for a slug."""
        return Page.create(Slug(slug), cls.CREATED)


class TestReadPage:
    """Reading returns the document exactly as stored."""

    def test_reads_a_supported_page(self, vault: VaultBuilder) -> None:
        """A valid page is read by slug."""
        vault.add_page("Notes")
        page = FileSystemPageRepository(vault.root).read_page(Slug("Notes"))
        assert page.slug == Slug("Notes")
        assert page.is_supported

    def test_reads_an_unsupported_page(self, vault: VaultBuilder) -> None:
        """A newer page is returned and marked unsupported."""
        vault.add_page("Newer", schema_version=2)
        page = FileSystemPageRepository(vault.root).read_page(Slug("Newer"))
        assert not page.is_supported

    def test_reads_a_crlf_page_without_newline_translation(
        self,
        vault: VaultBuilder,
    ) -> None:
        """CRLF survives in both the header and body."""
        target = vault.root / "Notes.md"
        target.write_bytes(Documents.CRLF.encode("utf-8"))
        page = FileSystemPageRepository(vault.root).read_page(Slug("Notes"))
        assert page.header.raw == Documents.HEADER
        assert page.body == "\r\n# Notes\r\n\r\nBody\r\n"
        assert page.to_document() == Documents.CRLF

    def test_rejects_a_missing_page(self, vault: VaultBuilder) -> None:
        """A missing file raises the standard not-found error."""
        with pytest.raises(FileNotFoundError):
            FileSystemPageRepository(vault.root).read_page(Slug("Missing"))

    def test_rejects_an_unclassifiable_document(self, vault: VaultBuilder) -> None:
        """A document without a header raises the typed page error."""
        vault.add_raw("Bad.md", "# No header\n")
        with pytest.raises(PageDocumentError) as error:
            FileSystemPageRepository(vault.root).read_page(Slug("Bad"))
        assert error.value.problem is HeaderProblem.MISSING_HEADER


class TestWritePage:
    """Writing preserves the document and never creates directories."""

    def test_round_trips_comments_unknown_keys_and_crlf(
        self,
        vault: VaultBuilder,
    ) -> None:
        """A read page writes back byte for byte."""
        document = (
            "---\r\n"
            f"content-type: {cartapacio.domain.pages.header.CONTENT_TYPE}\r\n"
            "schema-version: 1\r\n"
            'created: "2026-01-01T00:00:00Z"\r\n'
            "# keep this comment\r\n"
            "custom: value\r\n"
            "---\r\n"
            "\r\n"
            "# Notes\r\n"
        )
        target = vault.root / "Notes.md"
        target.write_bytes(document.encode("utf-8"))
        repository = FileSystemPageRepository(vault.root)
        page = repository.read_page(Slug("Notes"))
        repository.write_page(page)
        assert target.read_bytes() == document.encode("utf-8")

    def test_creates_a_page_in_an_existing_section(self, vault: VaultBuilder) -> None:
        """A new page file is created from its document."""
        vault.add_section("Projects")
        page = Documents.page("Projects/New")
        FileSystemPageRepository(vault.root).write_page(page)
        assert (vault.root / "Projects" / "New.md").read_text(encoding="utf-8") == page.to_document()

    def test_refuses_a_missing_parent(self, vault: VaultBuilder) -> None:
        """Writing does not create missing parent directories."""
        with pytest.raises(FileNotFoundError):
            FileSystemPageRepository(vault.root).write_page(Documents.page("Missing/New"))
        assert not (vault.root / "Missing").exists()

    def test_failed_replacement_keeps_the_old_file(
        self,
        vault: VaultBuilder,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """An atomic replacement failure leaves the previous document intact."""
        target = vault.root / "Notes.md"
        target.write_text("old content", encoding="utf-8")

        def fail(
            _source: str | os.PathLike[str],
            _destination: str | os.PathLike[str],
        ) -> None:
            raise WriteError

        monkeypatch.setattr(os, "replace", fail)
        with pytest.raises(WriteError):
            FileSystemPageRepository(vault.root).write_page(Documents.page("Notes"))
        assert target.read_text(encoding="utf-8") == "old content"


class TestMovePage:
    """Moving relocates only the Markdown file."""

    def test_moves_the_page_file(self, vault: VaultBuilder) -> None:
        """The destination file exists and the source is gone."""
        vault.add_page("Projects/Notes")
        vault.add_section("Archive")
        FileSystemPageRepository(vault.root).move_page(
            Slug("Projects/Notes"),
            Slug("Archive/Notes"),
        )
        assert (vault.root / "Archive" / "Notes.md").is_file()
        assert not (vault.root / "Projects" / "Notes.md").exists()

    def test_leaves_the_page_namespace_behind(self, vault: VaultBuilder) -> None:
        """Child pages and assets stay in the original namespace."""
        vault.add_page("Projects/Notes")
        vault.add_page("Projects/Notes/Child")
        vault.add_attachment("Projects/Notes", "pic.png")
        vault.add_section("Archive")
        FileSystemPageRepository(vault.root).move_page(
            Slug("Projects/Notes"),
            Slug("Archive/Notes"),
        )
        assert (vault.root / "Projects" / "Notes" / "Child.md").is_file()
        assert (vault.root / "Projects" / "Notes" / "pic.png").is_file()

    def test_refuses_an_existing_destination(self, vault: VaultBuilder) -> None:
        """Both pages remain unchanged when the destination exists."""
        vault.add_page("Source")
        vault.add_page("Target")
        repository = FileSystemPageRepository(vault.root)
        with pytest.raises(DestinationExistsError):
            repository.move_page(Slug("Source"), Slug("Target"))
        assert (vault.root / "Source.md").is_file()
        assert (vault.root / "Target.md").is_file()

    def test_rejects_a_missing_source(self, vault: VaultBuilder) -> None:
        """Moving a page without a file fails."""
        with pytest.raises(FileNotFoundError):
            FileSystemPageRepository(vault.root).move_page(
                Slug("Missing"),
                Slug("Elsewhere"),
            )


class TestDeletePage:
    """Deleting removes only the Markdown file."""

    def test_deletes_the_page_file(self, vault: VaultBuilder) -> None:
        """The page file is removed."""
        vault.add_page("Notes")
        FileSystemPageRepository(vault.root).delete_page(Slug("Notes"))
        assert not (vault.root / "Notes.md").exists()

    def test_leaves_the_page_namespace_behind(self, vault: VaultBuilder) -> None:
        """Child pages and assets stay after the page is deleted."""
        vault.add_page("Notes")
        vault.add_page("Notes/Child")
        vault.add_attachment("Notes", "pic.png")
        FileSystemPageRepository(vault.root).delete_page(Slug("Notes"))
        assert (vault.root / "Notes" / "Child.md").is_file()
        assert (vault.root / "Notes" / "pic.png").is_file()

    def test_rejects_a_missing_page(self, vault: VaultBuilder) -> None:
        """Deleting a page without a file fails."""
        with pytest.raises(FileNotFoundError):
            FileSystemPageRepository(vault.root).delete_page(Slug("Missing"))


class TestNamespaceMove:
    """Namespace moves are atomic and refuse collisions."""

    def test_rejects_a_missing_source(self, vault: VaultBuilder) -> None:
        """A namespace move needs a page or directory."""
        with pytest.raises(FileNotFoundError):
            FileSystemPageRepository(vault.root).move_namespace(
                Slug("Missing"),
                Slug("Other"),
            )

    def test_refuses_an_existing_destination(self, vault: VaultBuilder) -> None:
        """An existing destination page is not overwritten."""
        vault.add_page("w")
        vault.add_page("W")
        with pytest.raises(DestinationExistsError):
            FileSystemPageRepository(vault.root).move_namespace(
                Slug("w"),
                Slug("W"),
            )

    def test_moves_a_page_without_a_namespace(self, vault: VaultBuilder) -> None:
        """A page file moves when no directory shares its name."""
        vault.add_page("w")
        FileSystemPageRepository(vault.root).move_namespace(Slug("w"), Slug("W"))
        assert (vault.root / "W.md").is_file()

    def test_moves_a_namespace_without_a_page(self, vault: VaultBuilder) -> None:
        """A namespace directory moves when no page shares its name."""
        vault.add_page("w/Child")
        FileSystemPageRepository(vault.root).move_namespace(Slug("w"), Slug("W"))
        assert (vault.root / "W" / "Child.md").is_file()

    def test_rolls_back_when_the_directory_move_fails(
        self,
        vault: VaultBuilder,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed directory move restores the already moved page file."""
        vault.add_page("w")
        vault.add_page("w/Child")
        original = Path.rename
        calls = 0

        def fail_second(self: Path, target: Path) -> Path:
            nonlocal calls
            calls += 1
            if calls == 2:
                raise MoveError
            return original(self, target)

        monkeypatch.setattr(Path, "rename", fail_second)
        with pytest.raises(MoveError):
            FileSystemPageRepository(vault.root).move_namespace(
                Slug("w"),
                Slug("W"),
            )
        assert (vault.root / "w.md").is_file()
        assert (vault.root / "w" / "Child.md").is_file()
        assert not (vault.root / "W.md").exists()

    def test_rolls_back_nothing_when_the_directory_never_moves(
        self,
        vault: VaultBuilder,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A directory failure leaves the original namespace intact."""
        vault.add_page("w/Child")

        def fail_first(_self: Path, _target: Path) -> Path:
            raise MoveError

        monkeypatch.setattr(Path, "rename", fail_first)
        with pytest.raises(MoveError):
            FileSystemPageRepository(vault.root).move_namespace(
                Slug("w"),
                Slug("W"),
            )
        assert (vault.root / "w" / "Child.md").is_file()
        assert not (vault.root / "W").exists()


class TestSectionMove:
    """Section moves refuse missing sources and collisions."""

    def test_rejects_a_missing_source(self, vault: VaultBuilder) -> None:
        """A directory must exist before it can move."""
        with pytest.raises(FileNotFoundError):
            FileSystemPageRepository(vault.root).move_section(
                VaultPath("Missing"),
                VaultPath("Other"),
            )

    def test_refuses_an_existing_destination(self, vault: VaultBuilder) -> None:
        """An existing destination directory is not merged."""
        vault.add_section("Projects")
        vault.add_section("Archive")
        with pytest.raises(DestinationExistsError):
            FileSystemPageRepository(vault.root).move_section(
                VaultPath("Projects"),
                VaultPath("Archive"),
            )
