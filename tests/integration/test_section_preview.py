# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for section previews."""

import pytest

from cartapacio.application.vault_operations import (
    CollisionError,
    MoveSection,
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
    """Build nested sections with inbound links."""

    @classmethod
    def build(cls, vault: VaultBuilder) -> FileSystemPageRepository:
        """Create the vault contents and return the repository."""
        vault.add_page("Projects/Roadmap")
        vault.add_page("Projects/Design/Notes")
        vault.add_section("Archive")
        vault.add_page(
            "Home",
            body=("See [Roadmap](Projects/Roadmap.md) and [Notes](Projects/Design/Notes.md)."),
        )
        return FileSystemPageRepository(vault.root)


class TestRenameSectionPreview:
    """The preview reports exactly what the section rename changes."""

    def test_preview_matches_execute(self, vault: VaultBuilder) -> None:
        """The preview summary equals the executed summary."""
        repository = Scenario.build(vault)
        service = RenameSection(repository, SourceSpanLinkScanner())
        preview = service.preview(VaultPath("Projects"), PageName("Renamed"))
        summary = service.execute(VaultPath("Projects"), PageName("Renamed"))
        assert preview == summary
        assert preview.pages_moved == 2
        assert preview.links_updated == 2
        assert (
            "# Roadmap"
            in repository.read_page(
                Slug("Renamed/Roadmap"),
            ).body
        )
        home = repository.read_page(Slug("Home"))
        assert "Renamed/Roadmap.md" in home.body
        assert "Renamed/Design/Notes.md" in home.body

    def test_preview_refuses_a_collision(self, vault: VaultBuilder) -> None:
        """A collision is refused before any filesystem change."""
        repository = Scenario.build(vault)
        vault.add_section("Renamed")
        with pytest.raises(CollisionError):
            RenameSection(repository, SourceSpanLinkScanner()).preview(
                VaultPath("Projects"),
                PageName("Renamed"),
            )
        assert (vault.root / "Projects").is_dir()


class TestMoveSectionPreview:
    """The preview reports exactly what the section move changes."""

    def test_preview_matches_execute(self, vault: VaultBuilder) -> None:
        """The preview summary equals the executed summary."""
        repository = Scenario.build(vault)
        service = MoveSection(repository, SourceSpanLinkScanner())
        preview = service.preview(
            VaultPath("Projects/Design"),
            VaultPath("Archive"),
        )
        summary = service.execute(
            VaultPath("Projects/Design"),
            VaultPath("Archive"),
        )
        assert preview == summary
        assert preview.pages_moved == 1
        assert preview.links_updated == 1
        assert (
            "# Notes"
            in repository.read_page(
                Slug("Archive/Design/Notes"),
            ).body
        )
        home = repository.read_page(Slug("Home"))
        assert "Archive/Design/Notes.md" in home.body
