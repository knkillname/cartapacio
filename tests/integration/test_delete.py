# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for trashing pages and sections."""

import shutil
from pathlib import Path

import pytest

from cartapacio.application.vault_operations import DeletePage, DeleteSection
from cartapacio.domain.slug import Slug, VaultPath
from cartapacio.infrastructure.filesystem_page_repository import (
    FileSystemPageRepository,
)
from cartapacio.infrastructure.markdown_link_scanner import SourceSpanLinkScanner
from cartapacio.infrastructure.trash import TrashService
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration


class FakeTrash:
    """Move paths into a temporary trash directory."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, root: Path) -> None:
        """Create the trash directory and install the fake."""
        self.root = root / "trash"
        self.root.mkdir()
        monkeypatch.setattr(TrashService, "trash", self.trash)

    def trash(self, path: Path) -> None:
        """Move one path into the fake trash."""
        shutil.move(str(path), str(self.root / path.name))


class TestDeletePage:
    """Page deletion trashes the file and its namespace."""

    def test_preview_counts_children_assets_and_links(
        self,
        vault: VaultBuilder,
    ) -> None:
        """The preview names pages, attachments, and broken links."""
        vault.add_page("w")
        vault.add_page("w/Child")
        vault.add_attachment("w", "pic.png")
        vault.add_page(
            "Home",
            body="See [w](w.md) and [Child](w/Child.md).",
        )
        summary = DeletePage(
            FileSystemPageRepository(vault.root),
            SourceSpanLinkScanner(),
        ).preview(Slug("w"))
        assert summary.pages == 2
        assert summary.assets == 1
        assert summary.links == 2

    def test_execute_trashes_the_file_and_namespace(
        self,
        vault: VaultBuilder,
        tmp_path: Path,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """The page file and namespace move to the trash."""
        vault.add_page("w")
        vault.add_page("w/Child")
        trash = FakeTrash(monkeypatch, tmp_path)
        DeletePage(
            FileSystemPageRepository(vault.root),
            SourceSpanLinkScanner(),
        ).execute(Slug("w"))
        assert (trash.root / "w.md").is_file()
        assert (trash.root / "w").is_dir()
        assert not (vault.root / "w.md").exists()
        assert not (vault.root / "w").exists()

    def test_missing_page(self, vault: VaultBuilder) -> None:
        """Deleting a missing page fails."""
        with pytest.raises(FileNotFoundError):
            DeletePage(
                FileSystemPageRepository(vault.root),
                SourceSpanLinkScanner(),
            ).preview(Slug("Missing"))


class TestDeleteSection:
    """Section deletion trashes the whole subtree."""

    def test_preview_and_execute(
        self,
        vault: VaultBuilder,
        tmp_path: Path,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """The preview counts descendants and execution trashes them."""
        vault.add_page("Projects/Roadmap")
        vault.add_page("Projects/Design/Notes")
        vault.add_page(
            "Home",
            body="See [Roadmap](Projects/Roadmap.md) and [Notes](Projects/Design/Notes.md).",
        )
        trash = FakeTrash(monkeypatch, tmp_path)
        service = DeleteSection(
            FileSystemPageRepository(vault.root),
            SourceSpanLinkScanner(),
        )
        summary = service.preview(VaultPath("Projects"))
        assert summary.pages == 2
        assert summary.links == 2
        service.execute(VaultPath("Projects"))
        assert (trash.root / "Projects").is_dir()
        assert not (vault.root / "Projects").exists()

    def test_missing_section(self, vault: VaultBuilder) -> None:
        """Deleting a missing section fails."""
        with pytest.raises(FileNotFoundError):
            DeleteSection(
                FileSystemPageRepository(vault.root),
                SourceSpanLinkScanner(),
            ).preview(VaultPath("Missing"))
