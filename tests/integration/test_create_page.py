# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for creating pages."""

import datetime

import pytest

from cartapacio.application.vault_operations import CollisionError, CreatePage
from cartapacio.domain.slug import PageName, Slug
from cartapacio.infrastructure.filesystem_page_repository import (
    FileSystemPageRepository,
)
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration

CREATED = datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC)


class TestCreatePage:
    """CreatePage writes valid pages and refuses invalid destinations."""

    def test_creates_a_root_page(self, vault: VaultBuilder) -> None:
        """A root page gets the contract header and an H1."""
        page = CreatePage(FileSystemPageRepository(vault.root)).execute(
            None,
            PageName("Notes"),
            created=CREATED,
        )
        assert page.slug == Slug("Notes")
        text = (vault.root / "Notes.md").read_text(encoding="utf-8")
        assert "content-type: text/vnd.cartapacio.page+markdown" in text
        assert "schema-version: 1" in text
        assert "# Notes" in text

    def test_creates_a_page_in_a_section(self, vault: VaultBuilder) -> None:
        """A section parent places the page inside that section."""
        vault.add_section("Projects")
        CreatePage(FileSystemPageRepository(vault.root)).execute(
            Slug("Projects"),
            PageName("Notes"),
            created=CREATED,
        )
        assert (vault.root / "Projects" / "Notes.md").is_file()

    def test_creates_the_namespace_lazily(self, vault: VaultBuilder) -> None:
        """Creating a child page creates its missing namespace directory."""
        vault.add_page("w")
        assert not (vault.root / "w").exists()
        CreatePage(FileSystemPageRepository(vault.root)).execute(
            Slug("w"),
            PageName("Child"),
            created=CREATED,
        )
        assert (vault.root / "w" / "Child.md").is_file()

    def test_refuses_an_existing_page(self, vault: VaultBuilder) -> None:
        """A duplicate page is refused."""
        vault.add_page("Notes")
        with pytest.raises(CollisionError):
            CreatePage(FileSystemPageRepository(vault.root)).execute(
                None,
                PageName("Notes"),
                created=CREATED,
            )

    def test_refuses_a_case_insensitive_collision(self, vault: VaultBuilder) -> None:
        """Case-only differences collide."""
        vault.add_page("Notes")
        with pytest.raises(CollisionError):
            CreatePage(FileSystemPageRepository(vault.root)).execute(
                None,
                PageName("notes"),
                created=CREATED,
            )

    def test_refuses_an_existing_directory(self, vault: VaultBuilder) -> None:
        """A namespace directory blocks a same-named page."""
        vault.add_page("w/Child")
        with pytest.raises(CollisionError):
            CreatePage(FileSystemPageRepository(vault.root)).execute(
                None,
                PageName("w"),
                created=CREATED,
            )

    def test_refuses_a_missing_parent(self, vault: VaultBuilder) -> None:
        """A missing location fails with a not-found error."""
        with pytest.raises(FileNotFoundError):
            CreatePage(FileSystemPageRepository(vault.root)).execute(
                Slug("Missing"),
                PageName("Child"),
                created=CREATED,
            )
