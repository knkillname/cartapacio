# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the vault link graph."""

from pathlib import Path

import pytest

from cartapacio.domain.links.graph import LinkGraph
from cartapacio.domain.pages.page import Page
from cartapacio.domain.pages.slug import Slug
from cartapacio.infrastructure.filesystem.repository import FileSystemPageRepository
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.unit


class GraphVault:
    """Build a small vault with links and return its graph."""

    def __init__(self, root: Path) -> None:
        """Write the pages."""
        self.builder = VaultBuilder(root / "vault")
        self.builder.add_page(
            "Alpha",
            "See [Beta](Beta.md) and [Missing](Gone.md).\n\nAlso [Alpha](Alpha.md) itself and ![pic](pic.png).\n",
        )
        self.builder.add_page("Beta", "[Alpha](Alpha.md) and [site](https://example.com).\n")
        self.builder.add_page("Orphan", "Nothing points here.\n")
        self.builder.add_page("GoneLink", "[Gone](Gone.md)\n")

    def graph(self) -> LinkGraph:
        """Scan the vault and return its graph."""
        return LinkGraph(FileSystemPageRepository(self.builder.root).scan())

    def read(self, slug: str) -> Page:
        """Read one page back from disk."""
        return FileSystemPageRepository(self.builder.root).read_page(Slug(slug))


class TestBacklinks:
    """Backlinks carry source, text, and context."""

    def test_lists_source_text_and_context(self, tmp_path: Path) -> None:
        """A page link becomes a backlink on its target."""
        graph = GraphVault(tmp_path).graph()
        entries = graph.backlinks(Slug("Beta"))
        assert [entry.source.text for entry in entries] == ["Alpha"]
        assert entries[0].text == "Beta"
        assert "Beta.md" in entries[0].context

    def test_excludes_self_links(self, tmp_path: Path) -> None:
        """A self-link is not a backlink while real inbound links remain."""
        graph = GraphVault(tmp_path).graph()
        entries = graph.backlinks(Slug("Alpha"))
        assert [entry.source.text for entry in entries] == ["Beta"]
        assert all(entry.source.text != "Alpha" for entry in entries)

    def test_ignores_images_and_external_links(self, tmp_path: Path) -> None:
        """Images and external destinations do not create graph nodes."""
        graph = GraphVault(tmp_path).graph()
        assert all("example.com" not in slug.text for slug in graph.pages)
        assert len(graph.backlinks(Slug("Beta"))) == 1
        assert all("pic.png" not in wanted.path for wanted in graph.wanted_pages())

    def test_order_is_deterministic(self, tmp_path: Path) -> None:
        """Repeated builds return the same order."""
        vault = GraphVault(tmp_path)
        first = vault.graph().backlinks(Slug("Beta"))
        second = vault.graph().backlinks(Slug("Beta"))
        assert first == second


class TestWantedPages:
    """Missing internal targets are grouped by path."""

    def test_groups_sources_by_missing_path(self, tmp_path: Path) -> None:
        """Both pages that want a missing path share one entry."""
        graph = GraphVault(tmp_path).graph()
        wanted = {entry.path: entry for entry in graph.wanted_pages()}
        assert sorted(wanted) == ["Gone.md"]
        assert [slug.text for slug in wanted["Gone.md"].sources] == ["Alpha", "GoneLink"]

    def test_ignores_external_targets(self, tmp_path: Path) -> None:
        """External destinations never become wanted pages."""
        graph = GraphVault(tmp_path).graph()
        assert all("example.com" not in entry.path for entry in graph.wanted_pages())


class TestOrphanedPages:
    """Pages without inbound links are reported."""

    def test_reports_unlinked_pages(self, tmp_path: Path) -> None:
        """A page nothing links to is orphaned."""
        graph = GraphVault(tmp_path).graph()
        orphans = {slug.text for slug in graph.orphaned_pages()}
        assert orphans == {"Orphan", "GoneLink"}


class TestPageRefresh:
    """Updating one page replaces only that page's contributions."""

    def test_update_replaces_links(self, tmp_path: Path) -> None:
        """A changed document updates backlinks and orphan status."""
        vault = GraphVault(tmp_path)
        graph = vault.graph()
        vault.builder.add_page("Orphan", "Now links to [Beta](Beta.md).\n")
        graph.update_page(vault.read("Orphan"))
        entries = graph.backlinks(Slug("Beta"))
        assert [entry.source.text for entry in entries] == ["Alpha", "Orphan"]
        assert "Beta" not in {slug.text for slug in graph.orphaned_pages()}

    def test_update_removes_stale_wanted_entries(self, tmp_path: Path) -> None:
        """Removing a link removes the wanted entry when no source remains."""
        vault = GraphVault(tmp_path)
        graph = vault.graph()
        vault.builder.add_page("GoneLink", "No link now.\n")
        graph.update_page(vault.read("GoneLink"))
        wanted = graph.wanted_pages()
        assert [entry.path for entry in wanted] == ["Gone.md"]
        assert [slug.text for slug in wanted[0].sources] == ["Alpha"]


class TestLinkCounts:
    """Page Information can report inbound and outbound link counts."""

    def test_counts_inbound_links(self, tmp_path: Path) -> None:
        """Inbound counts follow the deduplicated backlink list."""
        graph = GraphVault(tmp_path).graph()
        assert graph.inbound_count(Slug("Beta")) == 1
        assert graph.inbound_count(Slug("Alpha")) == 1
        assert graph.inbound_count(Slug("Orphan")) == 0

    def test_counts_outbound_links(self, tmp_path: Path) -> None:
        """Outbound counts include internal page and wanted-page links."""
        graph = GraphVault(tmp_path).graph()
        assert graph.outbound_count(Slug("Alpha")) == 2
        assert graph.outbound_count(Slug("Beta")) == 1
        assert graph.outbound_count(Slug("Orphan")) == 0
