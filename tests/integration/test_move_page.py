# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for moving a page."""

import pytest

from cartapacio.application.vault_operations import MovePage, OperationSummary
from cartapacio.domain.page import Page
from cartapacio.domain.slug import Slug
from cartapacio.infrastructure.filesystem_page_repository import (
    FileSystemPageRepository,
)
from cartapacio.infrastructure.markdown_link_scanner import SourceSpanLinkScanner
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration


class WriteError(OSError):
    """Raised by the test double when a link write should fail."""

    def __init__(self) -> None:
        """Build the failure with its observable message."""
        super().__init__("write failed")


class Scenario:
    """Build a page with a namespace and an inbound link."""

    @classmethod
    def build(cls, vault: VaultBuilder) -> FileSystemPageRepository:
        """Create the vault contents and return the repository."""
        vault.add_section("Projects")
        vault.add_section("Archive")
        vault.add_page("Projects/Notes")
        vault.add_page("Projects/Notes/Child")
        vault.add_attachment("Projects/Notes", "pic.png")
        vault.add_page(
            "Home",
            body="See [Notes](Projects/Notes.md) and [Child](Projects/Notes/Child.md).",
        )
        return FileSystemPageRepository(vault.root)

    @classmethod
    def move(cls, repository: FileSystemPageRepository) -> OperationSummary:
        """Move Projects/Notes under Archive."""
        return MovePage(repository, SourceSpanLinkScanner()).execute(
            Slug("Projects/Notes"),
            Slug("Archive"),
        )


class TestMovePage:
    """A move relocates the page and namespace and rewrites links."""

    def test_moves_page_and_namespace(self, vault: VaultBuilder) -> None:
        """The page file, child page, and asset move together."""
        repository = Scenario.build(vault)
        summary = Scenario.move(repository)
        assert (vault.root / "Archive" / "Notes.md").is_file()
        assert (vault.root / "Archive" / "Notes" / "Child.md").is_file()
        assert (vault.root / "Archive" / "Notes" / "pic.png").is_file()
        assert not (vault.root / "Projects" / "Notes.md").exists()
        assert summary.pages_moved == 2
        assert summary.links_updated == 2

    def test_preserves_the_h1(self, vault: VaultBuilder) -> None:
        """Moving does not rename the page display."""
        repository = Scenario.build(vault)
        Scenario.move(repository)
        assert "# Notes\n" in repository.read_page(Slug("Archive/Notes")).body

    def test_rewrites_inbound_links(self, vault: VaultBuilder) -> None:
        """Links to the page and child point at the new paths."""
        repository = Scenario.build(vault)
        Scenario.move(repository)
        home = repository.read_page(Slug("Home"))
        assert "Archive/Notes.md" in home.body
        assert "Archive/Notes/Child.md" in home.body

    def test_moves_a_page_to_the_root(self, vault: VaultBuilder) -> None:
        """Moving with no parent lands the page at the root."""
        repository = Scenario.build(vault)
        MovePage(repository, SourceSpanLinkScanner()).execute(
            Slug("Projects/Notes"),
            None,
        )
        assert (vault.root / "Notes.md").is_file()
        assert "# Notes\n" in repository.read_page(Slug("Notes")).body

    def test_rejects_a_missing_parent(self, vault: VaultBuilder) -> None:
        """Moving into a missing section fails."""
        repository = Scenario.build(vault)
        with pytest.raises(FileNotFoundError):
            MovePage(repository, SourceSpanLinkScanner()).execute(
                Slug("Projects/Notes"),
                Slug("Missing"),
            )

    def test_rejects_a_missing_source(self, vault: VaultBuilder) -> None:
        """Moving a page that does not exist fails."""
        repository = Scenario.build(vault)
        with pytest.raises(FileNotFoundError):
            MovePage(repository, SourceSpanLinkScanner()).execute(
                Slug("Missing"),
                Slug("Archive"),
            )

    def test_injected_write_failure_rolls_back(
        self,
        vault: VaultBuilder,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed move restores the filesystem and links."""
        repository = Scenario.build(vault)
        home_before = repository.read_page(Slug("Home")).to_document()
        original_write = repository.write_page
        failed = False

        def fail_once(page: Page) -> None:
            nonlocal failed
            if not failed:
                failed = True
                raise WriteError
            original_write(page)

        monkeypatch.setattr(repository, "write_page", fail_once)
        with pytest.raises(WriteError):
            Scenario.move(repository)
        assert (vault.root / "Projects" / "Notes.md").is_file()
        assert (vault.root / "Projects" / "Notes" / "Child.md").is_file()
        assert (vault.root / "Home.md").read_text(encoding="utf-8") == home_before

    def test_refuses_a_collision(self, vault: VaultBuilder) -> None:
        """An existing destination page is refused."""
        repository = Scenario.build(vault)
        vault.add_page("Archive/Notes")
        with pytest.raises(ValueError, match="already exists"):
            Scenario.move(repository)
        assert (vault.root / "Projects" / "Notes.md").is_file()
