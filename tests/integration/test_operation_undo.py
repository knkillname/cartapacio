# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for deletion backups and inverse operations."""

import pathlib
import shutil

import pytest

from cartapacio.application.vault import (
    DeletionBackup,
    MovePage,
    RenamePage,
)
from cartapacio.domain.pages.slug import PageName, Slug, VaultPath
from cartapacio.infrastructure.filesystem.repository import (
    FileSystemPageRepository,
)
from cartapacio.infrastructure.markdown.scanner import SourceSpanLinkScanner
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration


class TestDeletionBackup:
    """Deleted content can be restored from the session backup."""

    def test_restores_a_page_and_namespace(
        self,
        vault: VaultBuilder,
        tmp_path: pathlib.Path,
    ) -> None:
        """A backed-up page file and namespace return byte-for-byte."""
        vault.add_page("w", body="Page body")
        vault.add_page("w/Child")
        vault.add_attachment("w", "pic.png", b"image")
        backup = DeletionBackup(vault.root, tmp_path / "backup")
        backup.backup_page(Slug("w"))
        (vault.root / "w.md").unlink()
        shutil.rmtree(vault.root / "w")
        backup.restore_page(Slug("w"))
        assert "Page body" in (vault.root / "w.md").read_text(encoding="utf-8")
        assert (vault.root / "w" / "Child.md").is_file()
        assert (vault.root / "w" / "pic.png").read_bytes() == b"image"
        backup.cleanup()

    def test_restores_a_section(
        self,
        vault: VaultBuilder,
        tmp_path: pathlib.Path,
    ) -> None:
        """A backed-up section subtree returns."""
        vault.add_page("Projects/Design/Notes")
        backup = DeletionBackup(vault.root, tmp_path / "backup")
        backup.backup_section(VaultPath("Projects/Design"))
        shutil.rmtree(vault.root / "Projects" / "Design")
        backup.restore_section(VaultPath("Projects/Design"))
        assert (vault.root / "Projects" / "Design" / "Notes.md").is_file()
        backup.cleanup()


class TestInverseOperations:
    """Service-level inverse operations restore the original state."""

    def test_rename_then_inverse(self, vault: VaultBuilder) -> None:
        """Renaming back restores the path, H1, and links."""
        vault.add_page("Projects/Roadmap")
        vault.add_page("Home", body="[Roadmap](Projects/Roadmap.md)")
        repository = FileSystemPageRepository(vault.root)
        scanner = SourceSpanLinkScanner()
        service = RenamePage(repository, scanner)
        service.execute(Slug("Projects/Roadmap"), PageName("Plan"))
        service.execute(Slug("Projects/Plan"), PageName("Roadmap"))
        assert (vault.root / "Projects" / "Roadmap.md").is_file()
        assert "# Roadmap" in repository.read_page(Slug("Projects/Roadmap")).body
        assert "Projects/Roadmap.md" in repository.read_page(Slug("Home")).body

    def test_move_then_inverse(self, vault: VaultBuilder) -> None:
        """Moving back restores the path and links."""
        vault.add_page("Projects/Roadmap")
        vault.add_page("Home", body="[Roadmap](Projects/Roadmap.md)")
        repository = FileSystemPageRepository(vault.root)
        scanner = SourceSpanLinkScanner()
        service = MovePage(repository, scanner)
        service.execute(Slug("Projects/Roadmap"), None)
        service.execute(Slug("Roadmap"), Slug("Projects"))
        assert (vault.root / "Projects" / "Roadmap.md").is_file()
        assert "Projects/Roadmap.md" in repository.read_page(Slug("Home")).body
