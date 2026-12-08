# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Performance budgets for a 5,000-page Wiki Folder."""

from __future__ import annotations

import time
from typing import TYPE_CHECKING

import pytest

from cartapacio.application.vault.pages import RenamePage
from cartapacio.domain.links.graph import LinkGraph
from cartapacio.domain.pages.page import Page
from cartapacio.domain.pages.slug import PageName, Slug
from cartapacio.infrastructure.filesystem.repository import FileSystemPageRepository
from cartapacio.infrastructure.markdown.scanner import SourceSpanLinkScanner
from cartapacio.infrastructure.sqlite.search import SqliteSearchIndex
from cartapacio.preview.renderer import PreviewRenderer
from tests.support.largevault import LargeVault

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Iterator

pytestmark = pytest.mark.performance

SCAN_BUDGET = 3.0
SEARCH_BUDGET = 0.3
PREVIEW_BUDGET = 0.15
REWRITE_BUDGET = 30.0


@pytest.fixture(scope="module", name="large_vault")
def large_vault_fixture() -> Iterator[LargeVault]:
    """Build one large vault for the performance module."""
    with LargeVault() as vault:
        yield vault


def test_scan_budget(large_vault: LargeVault) -> None:
    """Scanning 5,000 pages stays within the cold-open budget."""
    start = time.perf_counter()
    tree = FileSystemPageRepository(large_vault.root).scan()
    elapsed = time.perf_counter() - start
    pages = tuple(tree.iter_pages())
    assets = sum(len(section.assets) for section in tree.root.sections)
    print(f"scan: {elapsed:.3f}s (budget {SCAN_BUDGET:.1f}s)")  # noqa: T201
    assert len(pages) == LargeVault.PAGE_COUNT
    assert len(tree.root.sections) == LargeVault.SECTION_COUNT
    assert assets == LargeVault.ASSET_COUNT
    assert tree.ignored == ()
    assert elapsed < SCAN_BUDGET


def test_link_graph_budget(large_vault: LargeVault) -> None:
    """Building the link graph for 5,000 pages stays within the scan budget."""
    tree = FileSystemPageRepository(large_vault.root).scan()
    start = time.perf_counter()
    graph = LinkGraph(tree)
    elapsed = time.perf_counter() - start
    print(f"graph: {elapsed:.3f}s (budget {SCAN_BUDGET:.1f}s)")  # noqa: T201
    assert len(graph.pages) == LargeVault.PAGE_COUNT
    assert graph.backlinks(Slug("Hub"))
    assert elapsed < SCAN_BUDGET


def test_search_budget(large_vault: LargeVault, tmp_path: pathlib.Path) -> None:
    """Indexing and querying the large vault stays responsive."""
    tree = FileSystemPageRepository(large_vault.root).scan()
    index = SqliteSearchIndex(large_vault.root, cache_dir=tmp_path / "cache")
    rebuild_start = time.perf_counter()
    index.rebuild(entry.page for entry in tree.iter_pages())
    rebuild_elapsed = time.perf_counter() - rebuild_start
    query_start = time.perf_counter()
    results = index.query("Page04998")
    query_elapsed = time.perf_counter() - query_start
    print(  # noqa: T201
        f"search: rebuild {rebuild_elapsed:.3f}s, query {query_elapsed:.3f}s (budget {SEARCH_BUDGET:.2f}s)",
    )
    assert results
    assert results[0].slug.text == "Section48/Page04998"
    assert rebuild_elapsed < SCAN_BUDGET
    assert query_elapsed < SEARCH_BUDGET


def test_preview_budget(large_vault: LargeVault) -> None:
    """Rendering one representative page body stays under the budget."""
    path = large_vault.root / "Section00" / "Page00000.md"
    page = Page.from_document("Section00/Page00000.md", path.read_text(encoding="utf-8"))
    renderer = PreviewRenderer()
    assert renderer.render(page.body)
    start = time.perf_counter()
    html = renderer.render(page.body)
    elapsed = time.perf_counter() - start
    print(f"preview: {elapsed * 1000:.1f}ms (budget {PREVIEW_BUDGET * 1000:.0f}ms)")  # noqa: T201
    assert "Body for page 0" in html
    assert elapsed < PREVIEW_BUDGET


def test_bulk_rewrite_budget(large_vault: LargeVault) -> None:
    """Renaming a hub linked from every page stays within the bulk budget."""
    repository = FileSystemPageRepository(large_vault.root)
    operation = RenamePage(repository, SourceSpanLinkScanner())
    start = time.perf_counter()
    summary = operation.execute(Slug("Hub"), PageName("Center"))
    elapsed = time.perf_counter() - start
    print(f"bulk rewrite: {elapsed:.3f}s (budget {REWRITE_BUDGET:.1f}s)")  # noqa: T201
    assert summary.pages_moved == 1
    assert (large_vault.root / "Center.md").is_file()
    assert not (large_vault.root / "Hub.md").exists()
    updated = (large_vault.root / "Section00" / "Page00000.md").read_text(encoding="utf-8")
    assert "../Center.md" in updated
    assert elapsed < REWRITE_BUDGET
