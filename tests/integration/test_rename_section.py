# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for renaming a section."""

import pytest

from cartapacio.application.vault_operations import (
    CollisionError,
    OperationSummary,
    RenameSection,
)
from cartapacio.domain.slug import PageName, Slug, VaultPath
from cartapacio.infrastructure.filesystem_page_repository import (
    FileSystemPageRepository,
)
from cartapacio.infrastructure.markdown_link_scanner import SourceSpanLinkScanner
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration


class Scenario:
    """Build a section with a nested page and an inbound link."""

    @classmethod
    def build(cls, vault: VaultBuilder) -> FileSystemPageRepository:
        """Create the vault contents and return the repository."""
        vault.add_page("Projects/Roadmap")
        vault.add_page("Projects/Design/Notes")
        vault.add_attachment("Projects", "pic.png")
        vault.add_page(
            "Home",
            body="See [Roadmap](Projects/Roadmap.md) and [Notes](Projects/Design/Notes.md).",
        )
        return FileSystemPageRepository(vault.root)

    @classmethod
    def rename(cls, repository: FileSystemPageRepository) -> OperationSummary:
        """Rename Projects to Archive."""
        return RenameSection(repository, SourceSpanLinkScanner()).execute(
            VaultPath("Projects"),
            PageName("Archive"),
        )


class TestRenameSection:
    """A section rename moves its directory and rewrites links."""

    def test_moves_the_directory_and_descendants(self, vault: VaultBuilder) -> None:
        """Every descendant and asset moves together."""
        repository = Scenario.build(vault)
        summary = Scenario.rename(repository)
        assert (vault.root / "Archive" / "Roadmap.md").is_file()
        assert (vault.root / "Archive" / "Design" / "Notes.md").is_file()
        assert (vault.root / "Archive" / "pic.png").is_file()
        assert not (vault.root / "Projects").exists()
        assert summary.pages_moved == 2
        assert summary.files_moved == 3

    def test_preserves_page_h1s(self, vault: VaultBuilder) -> None:
        """Section renames never change page display names."""
        repository = Scenario.build(vault)
        Scenario.rename(repository)
        assert "# Roadmap\n" in repository.read_page(Slug("Archive/Roadmap")).body
        assert (
            "# Notes\n"
            in repository.read_page(
                Slug("Archive/Design/Notes"),
            ).body
        )

    def test_rewrites_inbound_links(self, vault: VaultBuilder) -> None:
        """Links to descendants point at the new paths."""
        repository = Scenario.build(vault)
        Scenario.rename(repository)
        home = repository.read_page(Slug("Home"))
        assert "Archive/Roadmap.md" in home.body
        assert "Archive/Design/Notes.md" in home.body

    def test_rejects_a_missing_source(self, vault: VaultBuilder) -> None:
        """Renaming a missing section fails."""
        repository = Scenario.build(vault)
        with pytest.raises(FileNotFoundError):
            RenameSection(repository, SourceSpanLinkScanner()).execute(
                VaultPath("Missing"),
                PageName("Other"),
            )

    def test_refuses_a_collision(self, vault: VaultBuilder) -> None:
        """An existing destination directory is refused."""
        repository = Scenario.build(vault)
        vault.add_section("Archive")
        with pytest.raises(CollisionError):
            Scenario.rename(repository)
        assert (vault.root / "Projects").is_dir()
