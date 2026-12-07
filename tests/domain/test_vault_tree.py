# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for vault tree value objects."""

import datetime

import pytest

from cartapacio.domain.pages.header import HeaderProblem
from cartapacio.domain.pages.page import Page
from cartapacio.domain.pages.predicate import PathProblem
from cartapacio.domain.pages.slug import Slug, VaultPath
from cartapacio.domain.vaults.tree import (
    IgnoredFile,
    PageCollision,
    ScanProblem,
    VaultAsset,
    VaultPageEntry,
    VaultSection,
    VaultTree,
)

pytestmark = pytest.mark.domain


class Pages:
    """Build page documents and tree entries for the tests."""

    CREATED = datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC)

    @classmethod
    def page(cls, slug: str) -> Page:
        """Return a created page for a slug."""
        return Page.create(Slug(slug), cls.CREATED)

    @classmethod
    def entry(cls, slug: str) -> VaultPageEntry:
        """Return a page entry for a slug."""
        return VaultPageEntry(page=cls.page(slug))


class TestVaultPageEntry:
    """A page entry owns ordered namespace children."""

    def test_accepts_ordered_children(self) -> None:
        """Sections, pages, and assets remain in their ordered groups."""
        entry = VaultPageEntry(
            page=Pages.page("w"),
            sections=(
                VaultSection(name="A", path=VaultPath("w/A")),
                VaultSection(name="B", path=VaultPath("w/B")),
            ),
            pages=(Pages.entry("w/Alpha"), Pages.entry("w/Beta")),
            assets=(
                VaultAsset(path=VaultPath("w/a.png")),
                VaultAsset(path=VaultPath("w/b.png")),
            ),
        )
        assert entry.name == "w"
        assert [section.name for section in entry.sections] == ["A", "B"]
        assert [page.name for page in entry.pages] == ["Alpha", "Beta"]
        assert [asset.name for asset in entry.assets] == ["a.png", "b.png"]

    def test_rejects_unsorted_pages(self) -> None:
        """Child pages must already be sorted."""
        with pytest.raises(ValueError, match="sorted"):
            VaultPageEntry(
                page=Pages.page("w"),
                pages=(Pages.entry("w/Beta"), Pages.entry("w/Alpha")),
            )

    def test_rejects_repeated_page_names(self) -> None:
        """Exact duplicate child names are rejected."""
        with pytest.raises(ValueError, match="repeat"):
            VaultPageEntry(
                page=Pages.page("w"),
                pages=(Pages.entry("w/Alpha"), Pages.entry("w/Alpha")),
            )


class TestVaultSection:
    """A section owns ordered child groups."""

    def test_rejects_an_empty_name(self) -> None:
        """A section must have a display name."""
        with pytest.raises(ValueError, match="name"):
            VaultSection(name="", path=VaultPath.root())


class TestReports:
    """Ignored files and collisions enforce their shape."""

    def test_collision_requires_two_slugs(self) -> None:
        """A collision report cannot describe a single page."""
        with pytest.raises(ValueError, match="two slugs"):
            PageCollision(slugs=(Slug("Roadmap"),))

    def test_collision_slugs_must_be_sorted(self) -> None:
        """Collision slugs use a stable order."""
        with pytest.raises(ValueError, match="sorted"):
            PageCollision(slugs=(Slug("roadmap"), Slug("Roadmap")))

    def test_tree_rejects_unsorted_ignored_files(self) -> None:
        """The ignored report is ordered by path."""
        with pytest.raises(ValueError, match="ignored files"):
            VaultTree(
                root=VaultSection(name="root", path=VaultPath.root()),
                ignored=(
                    IgnoredFile(
                        path=VaultPath("z.md"),
                        problem=HeaderProblem.MISSING_HEADER,
                    ),
                    IgnoredFile(
                        path=VaultPath("a.md"),
                        problem=PathProblem.INVALID_SLUG,
                    ),
                ),
            )

    def test_tree_rejects_unsorted_collisions(self) -> None:
        """The collision report is ordered by first slug."""
        with pytest.raises(ValueError, match="collisions"):
            VaultTree(
                root=VaultSection(name="root", path=VaultPath.root()),
                collisions=(
                    PageCollision(slugs=(Slug("B"), Slug("b"))),
                    PageCollision(slugs=(Slug("A"), Slug("a"))),
                ),
            )

    def test_tree_accepts_sorted_reports(self) -> None:
        """A tree with ordered reports is valid."""
        tree = VaultTree(
            root=VaultSection(name="root", path=VaultPath.root()),
            ignored=(
                IgnoredFile(
                    path=VaultPath("a.md"),
                    problem=ScanProblem.INVALID_ENCODING,
                ),
            ),
            collisions=(PageCollision(slugs=(Slug("Roadmap"), Slug("roadmap"))),),
        )
        assert tree.ignored[0].problem is ScanProblem.INVALID_ENCODING
        assert tree.collisions[0].slugs[0] == Slug("Roadmap")
