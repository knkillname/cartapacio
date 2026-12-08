# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the Special pages snapshot."""

from collections.abc import Sequence
from pathlib import Path

import pytest

from cartapacio.domain.links.graph import LinkGraph
from cartapacio.domain.pages.categories import CategoryIndex
from cartapacio.domain.pages.slug import Slug
from cartapacio.domain.pages.special import SpecialPages
from cartapacio.infrastructure.filesystem.repository import FileSystemPageRepository
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.unit


class SpecialVault:
    """Build a vault with links, categories, an unsupported page, and garbage."""

    def __init__(self, root: Path) -> None:
        """Write the pages."""
        self.builder = VaultBuilder(root / "vault")
        self.builder.add_page(
            "Alpha",
            "See [Beta](Beta.md) and [Missing](Gone.md).\n",
            extra=("categories: [Science]",),
        )
        self.builder.add_page(
            "Beta",
            "[Alpha](Alpha.md)\n",
            extra=("categories: [science]",),
        )
        self.builder.add_page("Orphan", "Nothing points here.\n")
        self.builder.add_page("GoneLink", "[Gone](Gone.md)\n")
        self.builder.add_page(
            "Future",
            "[Missing](FutureGone.md)\n",
            schema_version=2,
        )
        self.builder.add_raw("Bad.md", "not a Cartapacio page")

    def snapshot(self) -> SpecialPages:
        """Scan the vault and return a Special pages snapshot."""
        tree = FileSystemPageRepository(self.builder.root).scan()
        pages = [entry.page for entry in tree.iter_pages()]
        return SpecialPages(
            pages,
            LinkGraph(tree),
            CategoryIndex(pages),
        )

    def close(self) -> None:
        """Remove the temporary vault."""
        self.builder.close()


class TestAllPages:
    """All pages contain every supported page exactly once."""

    def test_lists_supported_pages_in_slug_order(self, tmp_path: Path) -> None:
        """Supported pages are sorted and unsupported pages are excluded."""
        vault = SpecialVault(tmp_path)
        try:
            snapshot = vault.snapshot()
            assert [slug.text for slug in snapshot.all_pages] == [
                "Alpha",
                "Beta",
                "GoneLink",
                "Orphan",
            ]
        finally:
            vault.close()

    def test_never_lists_ignored_files(self, tmp_path: Path) -> None:
        """An ignored Markdown file is not a page."""
        vault = SpecialVault(tmp_path)
        try:
            snapshot = vault.snapshot()
            assert all(slug.text != "Bad" for slug in snapshot.all_pages)
        finally:
            vault.close()


class TestCategories:
    """Category groups come from the category index unchanged."""

    def test_exposes_groups_and_counts(self, tmp_path: Path) -> None:
        """The snapshot reuses the stable category spelling and count."""
        vault = SpecialVault(tmp_path)
        try:
            snapshot = vault.snapshot()
            assert len(snapshot.categories) == 1
            category = snapshot.categories[0]
            assert category.name == "Science"
            assert category.count == 2
        finally:
            vault.close()

    def test_empty_categories(self, tmp_path: Path) -> None:
        """A vault without categories exposes no groups."""
        builder = VaultBuilder(tmp_path / "vault")
        try:
            builder.add_page("Plain")
            tree = FileSystemPageRepository(builder.root).scan()
            pages = [entry.page for entry in tree.iter_pages()]
            snapshot = SpecialPages(pages, LinkGraph(tree), CategoryIndex(pages))
            assert snapshot.categories == ()
        finally:
            builder.close()


class TestWantedPages:
    """Wanted paths come from supported pages only."""

    def test_lists_supported_missing_paths(self, tmp_path: Path) -> None:
        """A missing path linked from supported pages is listed."""
        vault = SpecialVault(tmp_path)
        try:
            snapshot = vault.snapshot()
            wanted = {entry.path: entry for entry in snapshot.wanted_pages}
            assert sorted(wanted) == ["Gone.md"]
            assert [slug.text for slug in wanted["Gone.md"].sources] == [
                "Alpha",
                "GoneLink",
            ]
        finally:
            vault.close()

    def test_drops_paths_wanted_only_by_unsupported_pages(self, tmp_path: Path) -> None:
        """A link from an unsupported page does not create a wanted entry."""
        vault = SpecialVault(tmp_path)
        try:
            snapshot = vault.snapshot()
            assert all(entry.path != "FutureGone.md" for entry in snapshot.wanted_pages)
        finally:
            vault.close()


class TestOrphanedPages:
    """Orphaned pages are supported pages with no inbound links."""

    def test_lists_only_supported_orphans(self, tmp_path: Path) -> None:
        """Unsupported pages never appear as orphans."""
        vault = SpecialVault(tmp_path)
        try:
            snapshot = vault.snapshot()
            assert [slug.text for slug in snapshot.orphaned_pages] == [
                "GoneLink",
                "Orphan",
            ]
        finally:
            vault.close()


class TestRandomPage:
    """Random selection is supported-only and deterministic for tests."""

    def test_uses_the_supplied_chooser(self, tmp_path: Path) -> None:
        """The chooser sees the supported candidate tuple."""
        vault = SpecialVault(tmp_path)
        try:
            snapshot = vault.snapshot()
            seen: list[tuple[Slug, ...]] = []

            def choose(pages: Sequence[Slug]) -> Slug:
                seen.append(tuple(pages))
                return pages[-1]

            chosen = snapshot.random_page(choose)
            assert chosen == Slug("Orphan")
            assert seen == [snapshot.all_pages]
        finally:
            vault.close()

    def test_default_chooser_selects_a_supported_page(self, tmp_path: Path) -> None:
        """Repeated default choices stay inside the supported set."""
        vault = SpecialVault(tmp_path)
        try:
            snapshot = vault.snapshot()
            choices = {snapshot.random_page() for _ in range(20)}
            assert choices
            assert choices.issubset(set(snapshot.all_pages))
        finally:
            vault.close()

    def test_empty_vault_returns_none(self, tmp_path: Path) -> None:
        """An empty vault reports no random page."""
        builder = VaultBuilder(tmp_path / "vault")
        try:
            builder.root.mkdir(parents=True, exist_ok=True)
            tree = FileSystemPageRepository(builder.root).scan()
            pages = [entry.page for entry in tree.iter_pages()]
            snapshot = SpecialPages(pages, LinkGraph(tree), CategoryIndex(pages))
            assert snapshot.all_pages == ()
            assert snapshot.random_page() is None
        finally:
            builder.close()
