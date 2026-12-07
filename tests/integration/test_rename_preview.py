# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for rename previews."""

import pytest

from cartapacio.application.vault_operations import CollisionError, RenamePage
from cartapacio.domain.slug import PageName, Slug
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
        vault.add_page("w")
        vault.add_page("w/Child")
        vault.add_page("Home", body="See [w](w.md) and [Child](w/Child.md).")
        return FileSystemPageRepository(vault.root)

    @classmethod
    def service(cls, repository: FileSystemPageRepository) -> RenamePage:
        """Return the rename service."""
        return RenamePage(repository, SourceSpanLinkScanner())


class TestRenamePreview:
    """The preview reports exactly what the rename changes."""

    def test_preview_matches_execute(self, vault: VaultBuilder) -> None:
        """The preview summary equals the executed summary."""
        repository = Scenario.build(vault)
        service = Scenario.service(repository)
        preview = service.preview(Slug("w"), PageName("W"))
        summary = service.execute(Slug("w"), PageName("W"))
        assert preview == summary
        assert preview.pages_moved == 2
        assert preview.links_updated == 2
        home = repository.read_page(Slug("Home"))
        assert "W.md" in home.body
        assert "W/Child.md" in home.body
        assert "# W" in repository.read_page(Slug("W")).body

    def test_preview_refuses_a_collision(self, vault: VaultBuilder) -> None:
        """A collision is refused before any filesystem change."""
        repository = Scenario.build(vault)
        vault.add_page("W")
        with pytest.raises(CollisionError):
            Scenario.service(repository).preview(Slug("w"), PageName("W"))
        assert (vault.root / "w.md").is_file()

    def test_preview_reports_unmanaged_html(self, vault: VaultBuilder) -> None:
        """Raw HTML links are counted as unmanaged."""
        vault.add_page("w")
        vault.add_page("Home", body='<a href="w.md">Raw</a>')
        preview = Scenario.service(
            FileSystemPageRepository(vault.root),
        ).preview(Slug("w"), PageName("W"))
        assert preview.unmanaged_links == 1
