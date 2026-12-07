# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for move previews."""

import pytest

from cartapacio.application.vault_operations import CollisionError, MovePage
from cartapacio.domain.slug import Slug
from cartapacio.infrastructure.filesystem_page_repository import (
    FileSystemPageRepository,
)
from cartapacio.infrastructure.markdown_link_scanner import SourceSpanLinkScanner
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration


class Scenario:
    """Build a page with a namespace and inbound links."""

    @classmethod
    def build(cls, vault: VaultBuilder) -> FileSystemPageRepository:
        """Create the vault contents and return the repository."""
        vault.add_page("Projects/Notes")
        vault.add_page("Projects/Notes/Child")
        vault.add_section("Archive")
        vault.add_page(
            "Home",
            body=("See [Notes](Projects/Notes.md) and [Child](Projects/Notes/Child.md)."),
        )
        return FileSystemPageRepository(vault.root)

    @classmethod
    def service(cls, repository: FileSystemPageRepository) -> MovePage:
        """Return the move service."""
        return MovePage(repository, SourceSpanLinkScanner())


class TestMovePreview:
    """The preview reports exactly what the move changes."""

    def test_preview_matches_execute(self, vault: VaultBuilder) -> None:
        """The preview summary equals the executed summary."""
        repository = Scenario.build(vault)
        service = Scenario.service(repository)
        preview = service.preview(Slug("Projects/Notes"), Slug("Archive"))
        summary = service.execute(Slug("Projects/Notes"), Slug("Archive"))
        assert preview == summary
        assert preview.pages_moved == 2
        assert preview.links_updated == 2
        assert "# Notes" in repository.read_page(Slug("Archive/Notes")).body
        assert (
            "# Child"
            in repository.read_page(
                Slug("Archive/Notes/Child"),
            ).body
        )
        home = repository.read_page(Slug("Home"))
        assert "Archive/Notes.md" in home.body
        assert "Archive/Notes/Child.md" in home.body

    def test_preview_refuses_a_collision(self, vault: VaultBuilder) -> None:
        """A collision is refused before any filesystem change."""
        repository = Scenario.build(vault)
        vault.add_page("Archive/Notes")
        with pytest.raises(CollisionError):
            Scenario.service(repository).preview(
                Slug("Projects/Notes"),
                Slug("Archive"),
            )
        assert (vault.root / "Projects" / "Notes.md").is_file()
