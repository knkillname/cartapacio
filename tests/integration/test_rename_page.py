# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for renaming a page."""

import pytest

from cartapacio.application.vault_operations import (
    CollisionError,
    OperationSummary,
    RenamePage,
)
from cartapacio.domain.page import Page
from cartapacio.domain.slug import PageName, Slug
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
        vault.add_page("w")
        vault.add_page("w/Child")
        vault.add_page("w/Sub/Nested")
        vault.add_attachment("w", "pic.png")
        vault.add_page("Home", body="See [w](w.md) and [Child](w/Child.md).")
        return FileSystemPageRepository(vault.root)

    @classmethod
    def rename(cls, repository: FileSystemPageRepository) -> OperationSummary:
        """Rename w to W."""
        return RenamePage(repository, SourceSpanLinkScanner()).execute(
            Slug("w"),
            PageName("W"),
        )


class TestRenamePage:
    """A rename moves the page and namespace and rewrites links."""

    def test_moves_page_namespace_and_assets(self, vault: VaultBuilder) -> None:
        """The page file, child page, and asset move together."""
        repository = Scenario.build(vault)
        summary = Scenario.rename(repository)
        assert (vault.root / "W.md").is_file()
        assert (vault.root / "W" / "Child.md").is_file()
        assert (vault.root / "W" / "Sub" / "Nested.md").is_file()
        assert (vault.root / "W" / "pic.png").is_file()
        assert not (vault.root / "w.md").exists()
        assert not (vault.root / "w").exists()
        assert summary.pages_moved == 3
        assert summary.files_moved == 4
        assert summary.links_updated == 2

    def test_updates_h1_and_preserves_created(self, vault: VaultBuilder) -> None:
        """The moved page H1 changes while its header timestamp is preserved."""
        repository = Scenario.build(vault)
        before = repository.read_page(Slug("w"))
        Scenario.rename(repository)
        after = repository.read_page(Slug("W"))
        assert "# W\n" in after.body
        assert after.header.created == before.header.created

    def test_rewrites_inbound_links(self, vault: VaultBuilder) -> None:
        """Links to the page and its child point at the new paths."""
        repository = Scenario.build(vault)
        Scenario.rename(repository)
        home = repository.read_page(Slug("Home"))
        assert "See [w](W.md) and [Child](W/Child.md)." in home.body

    def test_renames_a_page_without_a_namespace(self, vault: VaultBuilder) -> None:
        """A page with no directory moves only its file."""
        vault.add_page("Notes")
        repository = FileSystemPageRepository(vault.root)
        RenamePage(repository, SourceSpanLinkScanner()).execute(
            Slug("Notes"),
            PageName("Ideas"),
        )
        assert (vault.root / "Ideas.md").is_file()
        assert not (vault.root / "Notes.md").exists()

    def test_counts_unmanaged_html(self, vault: VaultBuilder) -> None:
        """Raw HTML is reported but not rewritten."""
        vault.add_page("w")
        vault.add_page("Home", body='<a href="w.md">Raw</a>')
        repository = FileSystemPageRepository(vault.root)
        summary = RenamePage(repository, SourceSpanLinkScanner()).execute(
            Slug("w"),
            PageName("W"),
        )
        assert summary.unmanaged_links == 1
        assert '<a href="w.md">' in repository.read_page(Slug("Home")).body

    def test_rejects_a_missing_source(self, vault: VaultBuilder) -> None:
        """Renaming a page that does not exist fails."""
        repository = Scenario.build(vault)
        with pytest.raises(FileNotFoundError):
            RenamePage(repository, SourceSpanLinkScanner()).execute(
                Slug("Missing"),
                PageName("Other"),
            )

    def test_refuses_a_collision(self, vault: VaultBuilder) -> None:
        """An existing destination page is refused without changes."""
        repository = Scenario.build(vault)
        with pytest.raises(CollisionError):
            RenamePage(repository, SourceSpanLinkScanner()).execute(
                Slug("w"),
                PageName("Home"),
            )
        assert (vault.root / "w.md").is_file()
        assert (vault.root / "Home.md").is_file()

    def test_injected_write_failure_rolls_back(
        self,
        vault: VaultBuilder,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed rewrite restores files and links."""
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
        with pytest.raises(OSError, match="write failed"):
            Scenario.rename(repository)
        assert (vault.root / "w.md").is_file()
        assert (vault.root / "w" / "Child.md").is_file()
        assert (vault.root / "Home.md").read_text(encoding="utf-8") == home_before
