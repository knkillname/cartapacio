# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for copying and linking attachments."""

import pathlib

import pytest

from cartapacio.application.attachments import AddAttachment
from cartapacio.domain.pages.slug import Slug, VaultPath
from cartapacio.infrastructure.filesystem.repository import (
    FileSystemPageRepository,
)
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration

IMAGE = b"\x89PNG\r\n\x1a\nfixture"


class TestAttachmentDestination:
    """The repository chooses names inside the owning namespace."""

    def test_creates_a_free_name(self, vault: VaultBuilder) -> None:
        """A fresh namespace receives the original name."""
        vault.add_page("Home")
        repository = FileSystemPageRepository(vault.root)
        destination = repository.attachment_destination(Slug("Home"), "pic.png")
        assert destination == VaultPath("Home/pic.png")

    def test_appends_a_counter_for_duplicates(self, vault: VaultBuilder) -> None:
        """An existing name gains a numeric suffix."""
        vault.add_page("Home")
        vault.add_attachment("Home", "pic.png")
        repository = FileSystemPageRepository(vault.root)
        assert repository.attachment_destination(
            Slug("Home"),
            "pic.png",
        ) == VaultPath("Home/pic-2.png")
        (vault.root / "Home" / "pic-2.png").write_bytes(b"")
        assert repository.attachment_destination(
            Slug("Home"),
            "pic-2.png",
        ) == VaultPath("Home/pic-2-2.png")

    @pytest.mark.parametrize(
        "name",
        ["", ".hidden", "one/two.png", r"one\\two.png", "notes.md", "notes.MD"],
    )
    def test_rejects_unsafe_names(self, vault: VaultBuilder, name: str) -> None:
        """Empty, hidden, nested, and Markdown names are refused."""
        vault.add_page("Home")
        repository = FileSystemPageRepository(vault.root)
        with pytest.raises(ValueError, match="attachment name"):
            repository.attachment_destination(Slug("Home"), name)


class TestAddAttachment:
    """The service copies files and reports their Markdown targets."""

    def test_adds_an_image_to_a_root_page(
        self,
        vault: VaultBuilder,
        tmp_path: pathlib.Path,
    ) -> None:
        """A root page links its namespace asset directly."""
        vault.add_page("Home")
        source = tmp_path / "pic.png"
        source.write_bytes(IMAGE)
        attachment = AddAttachment(
            FileSystemPageRepository(vault.root),
        ).execute(Slug("Home"), source)
        assert attachment.path == VaultPath("Home/pic.png")
        assert attachment.link == "Home/pic.png"
        assert attachment.is_image
        assert attachment.markdown() == "![pic.png](Home/pic.png)"
        assert (vault.root / "Home" / "pic.png").read_bytes() == IMAGE
        assert source.read_bytes() == IMAGE

    def test_adds_a_file_to_a_nested_page(
        self,
        vault: VaultBuilder,
        tmp_path: pathlib.Path,
    ) -> None:
        """A nested page links relative to its parent directory."""
        vault.add_page("Projects/Notes")
        source = tmp_path / "report.pdf"
        source.write_bytes(b"%PDF")
        attachment = AddAttachment(
            FileSystemPageRepository(vault.root),
        ).execute(Slug("Projects/Notes"), source)
        assert attachment.link == "Notes/report.pdf"
        assert not attachment.is_image
        assert attachment.markdown() == "[report.pdf](Notes/report.pdf)"
        assert (vault.root / "Projects" / "Notes" / "report.pdf").is_file()

    def test_creates_the_namespace_lazily(
        self,
        vault: VaultBuilder,
        tmp_path: pathlib.Path,
    ) -> None:
        """Adding an attachment creates a missing namespace directory."""
        vault.add_page("Home")
        assert not (vault.root / "Home").exists()
        source = tmp_path / "note.txt"
        source.write_text("hello", encoding="utf-8")
        AddAttachment(FileSystemPageRepository(vault.root)).execute(
            Slug("Home"),
            source,
        )
        assert (vault.root / "Home" / "note.txt").is_file()

    def test_reports_progress(
        self,
        vault: VaultBuilder,
        tmp_path: pathlib.Path,
    ) -> None:
        """The copy callback receives the final byte count."""
        vault.add_page("Home")
        source = tmp_path / "big.bin"
        source.write_bytes(b"x" * (2 * 1024 * 1024 + 17))
        seen: list[tuple[int, int]] = []
        AddAttachment(FileSystemPageRepository(vault.root)).execute(
            Slug("Home"),
            source,
            progress=lambda copied, total: seen.append((copied, total)),
        )
        assert seen
        assert seen[-1] == (source.stat().st_size, source.stat().st_size)

    def test_missing_source_fails(
        self,
        vault: VaultBuilder,
        tmp_path: pathlib.Path,
    ) -> None:
        """A missing source raises a not-found error."""
        vault.add_page("Home")
        with pytest.raises(FileNotFoundError):
            AddAttachment(FileSystemPageRepository(vault.root)).execute(
                Slug("Home"),
                tmp_path / "missing.png",
            )

    def test_relative_link_for_root_and_nested(self) -> None:
        """Relative targets strip the page directory prefix."""
        assert AddAttachment.relative_link(Slug("Home"), VaultPath("Home/pic.png")) == "Home/pic.png"
        assert AddAttachment.relative_link(Slug("Projects/Notes"), VaultPath("Projects/Notes/x")) == "Notes/x"
