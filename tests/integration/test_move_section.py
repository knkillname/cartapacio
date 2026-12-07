# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for moving a section."""

import pytest

from cartapacio.application.vault_operations import MoveSection, OperationSummary
from cartapacio.domain.page import Page
from cartapacio.domain.slug import Slug, VaultPath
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
    """Build nested sections with inbound links."""

    @classmethod
    def build(cls, vault: VaultBuilder) -> FileSystemPageRepository:
        """Create the vault contents and return the repository."""
        vault.add_page("Projects/Design/Notes")
        vault.add_section("Archive")
        vault.add_page(
            "Home",
            body="See [Notes](Projects/Design/Notes.md).",
        )
        return FileSystemPageRepository(vault.root)

    @classmethod
    def move(cls, repository: FileSystemPageRepository) -> OperationSummary:
        """Move Projects/Design under Archive."""
        return MoveSection(repository, SourceSpanLinkScanner()).execute(
            VaultPath("Projects/Design"),
            VaultPath("Archive"),
        )


class TestMoveSection:
    """A section move relocates its directory and rewrites links."""

    def test_moves_the_directory(self, vault: VaultBuilder) -> None:
        """The section and its page move together."""
        repository = Scenario.build(vault)
        summary = Scenario.move(repository)
        assert (vault.root / "Archive" / "Design" / "Notes.md").is_file()
        assert not (vault.root / "Projects" / "Design").exists()
        assert summary.pages_moved == 1

    def test_preserves_the_h1(self, vault: VaultBuilder) -> None:
        """Moving a section does not rename its pages."""
        repository = Scenario.build(vault)
        Scenario.move(repository)
        assert (
            "# Notes\n"
            in repository.read_page(
                Slug("Archive/Design/Notes"),
            ).body
        )

    def test_rewrites_inbound_links(self, vault: VaultBuilder) -> None:
        """Links to the moved page point at the new path."""
        repository = Scenario.build(vault)
        Scenario.move(repository)
        assert "Archive/Design/Notes.md" in repository.read_page(Slug("Home")).body

    def test_rejects_a_missing_parent(self, vault: VaultBuilder) -> None:
        """Moving into a missing parent fails."""
        repository = Scenario.build(vault)
        with pytest.raises(FileNotFoundError):
            MoveSection(repository, SourceSpanLinkScanner()).execute(
                VaultPath("Projects/Design"),
                VaultPath("Missing"),
            )

    def test_rejects_a_missing_source(self, vault: VaultBuilder) -> None:
        """Moving a missing section fails."""
        repository = Scenario.build(vault)
        with pytest.raises(FileNotFoundError):
            MoveSection(repository, SourceSpanLinkScanner()).execute(
                VaultPath("Missing"),
                VaultPath("Archive"),
            )

    def test_injected_write_failure_rolls_back(
        self,
        vault: VaultBuilder,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed section move restores the filesystem and links."""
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
        assert (vault.root / "Projects" / "Design" / "Notes.md").is_file()
        assert (vault.root / "Home.md").read_text(encoding="utf-8") == home_before

    def test_refuses_a_collision(self, vault: VaultBuilder) -> None:
        """An existing destination directory is refused."""
        repository = Scenario.build(vault)
        vault.add_page("Archive/Design/Other")
        with pytest.raises(ValueError, match="already exists"):
            Scenario.move(repository)
        assert (vault.root / "Projects" / "Design").is_dir()
