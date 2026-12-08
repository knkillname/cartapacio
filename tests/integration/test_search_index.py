# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Tests for the SQLite full-text search index."""

import datetime
from pathlib import Path

import pytest

from cartapacio.domain.pages.page import Page
from cartapacio.domain.pages.slug import Slug
from cartapacio.infrastructure.sqlite.search import SqliteSearchIndex

pytestmark = pytest.mark.integration

CREATED = datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC)


class Pages:
    """Build pages for search tests."""

    @classmethod
    def page(cls, slug: str, body: str) -> Page:
        """Return a page with the supplied body."""
        page = Page.create(Slug(slug), CREATED)
        return Page.from_document(f"{slug}.md", f"{page.header.raw}{body}")

    @classmethod
    def metadata_page(cls, slug: str, extra: tuple[str, ...], body: str) -> Page:
        """Return a page whose header also carries metadata lines."""
        document = "\n".join(
            [
                "---",
                "content-type: text/vnd.cartapacio.page+markdown",
                "schema-version: 1",
                'created: "2026-01-01T00:00:00Z"',
                *extra,
                "---",
                "",
                body,
            ],
        )
        return Page.from_document(f"{slug}.md", document)


class TestIndexOperations:
    """Pages are indexed, replaced, removed, and rebuilt."""

    def test_indexes_and_queries_a_title(self, tmp_path: Path) -> None:
        """The display title is searchable."""
        index = SqliteSearchIndex(tmp_path / "vault", cache_dir=tmp_path / "cache")
        index.index(Pages.page("Roadmap", "\n# Roadmap\n\n"))
        results = index.query("Roadmap")
        assert [result.slug for result in results] == [Slug("Roadmap")]

    def test_searches_the_body_and_returns_a_snippet(self, tmp_path: Path) -> None:
        """A body match returns a snippet."""
        index = SqliteSearchIndex(tmp_path / "vault", cache_dir=tmp_path / "cache")
        index.index(Pages.page("Notes", "\n# Notes\n\nThe design notes are here.\n"))
        result = index.query("design")[0]
        assert result.slug == Slug("Notes")
        assert "design notes" in result.snippet

    def test_excludes_front_matter(self, tmp_path: Path) -> None:
        """Header fields never enter the index body."""
        index = SqliteSearchIndex(tmp_path / "vault", cache_dir=tmp_path / "cache")
        index.index(Pages.page("Notes", "\n# Notes\n\nBody text.\n"))
        assert index.query("schema") == ()

    def test_replaces_an_existing_entry(self, tmp_path: Path) -> None:
        """Indexing the same slug twice keeps one result."""
        index = SqliteSearchIndex(tmp_path / "vault", cache_dir=tmp_path / "cache")
        page = Pages.page("Notes", "\n# Notes\n\nBody text.\n")
        index.index(page)
        index.index(page)
        assert len(index.query("Notes")) == 1

    def test_removes_a_page(self, tmp_path: Path) -> None:
        """Removing a page makes it unsearchable."""
        index = SqliteSearchIndex(tmp_path / "vault", cache_dir=tmp_path / "cache")
        index.index(Pages.page("Notes", "\n# Notes\n\nBody text.\n"))
        index.remove(Slug("Notes"))
        assert index.query("Notes") == ()

    def test_rebuilds_from_scratch(self, tmp_path: Path) -> None:
        """Rebuild discards previous entries."""
        index = SqliteSearchIndex(tmp_path / "vault", cache_dir=tmp_path / "cache")
        index.index(Pages.page("Old", "\n# Old\n\nstale text\n"))
        index.rebuild([Pages.page("New", "\n# New\n\nfresh text\n")])
        assert index.query("stale") == ()
        assert [result.slug for result in index.query("fresh")] == [Slug("New")]

    def test_rebuild_creates_a_missing_index(self, tmp_path: Path) -> None:
        """A missing database is created by rebuilding."""
        index = SqliteSearchIndex(tmp_path / "vault", cache_dir=tmp_path / "cache")
        index.path.unlink()
        assert not index.path.exists()
        index.rebuild([Pages.page("Notes", "\n# Notes\n\nBody\n")])
        assert index.path.is_file()


class TestQueryBehavior:
    """Queries are sanitized and deterministic."""

    def test_rejects_an_empty_or_punctuation_query(self, tmp_path: Path) -> None:
        """A query with no terms returns no results."""
        index = SqliteSearchIndex(tmp_path / "vault", cache_dir=tmp_path / "cache")
        index.index(Pages.page("Notes", "\n# Notes\n\nBody\n"))
        assert index.query("") == ()
        assert index.query("!!!") == ()

    def test_orders_by_rank_then_slug(self, tmp_path: Path) -> None:
        """Results are deterministic and sorted."""
        index = SqliteSearchIndex(tmp_path / "vault", cache_dir=tmp_path / "cache")
        index.rebuild(
            [
                Pages.page("Alpha", "\n# Alpha\n\ndesign\n"),
                Pages.page("Beta", "\n# Beta\n\ndesign\n"),
            ],
        )
        results = index.query("design")
        assert [result.slug.text for result in results] == ["Alpha", "Beta"]
        assert results == index.query("design")

    def test_uses_a_cache_per_vault(self, tmp_path: Path) -> None:
        """Different vault roots use different databases."""
        first = SqliteSearchIndex(tmp_path / "one", cache_dir=tmp_path / "cache")
        second = SqliteSearchIndex(tmp_path / "two", cache_dir=tmp_path / "cache")
        assert first.path != second.path

    def test_never_writes_inside_the_vault(self, tmp_path: Path) -> None:
        """Indexing leaves the vault contents unchanged."""
        vault = tmp_path / "vault"
        vault.mkdir()
        (vault / "Notes.md").write_text("stays", encoding="utf-8")
        before = sorted(path.name for path in vault.iterdir())
        index = SqliteSearchIndex(vault, cache_dir=tmp_path / "cache")
        index.index(Pages.page("Notes", "\n# Notes\n\nBody\n"))
        assert sorted(path.name for path in vault.iterdir()) == before


class TestMetadataSearch:
    """Optional metadata text participates in search."""

    def test_matches_a_description_absent_from_the_body(self, tmp_path: Path) -> None:
        """A metadata-only word still returns the page."""
        index = SqliteSearchIndex(tmp_path / "vault", cache_dir=tmp_path / "cache")
        index.index(
            Pages.metadata_page(
                "Notes",
                ("description: Quantum entanglement",),
                "\n# Notes\n\nOrdinary body text.\n",
            ),
        )
        results = index.query("Quantum")
        assert [result.slug for result in results] == [Slug("Notes")]

    def test_matches_a_tag_absent_from_the_body(self, tmp_path: Path) -> None:
        """Tags are indexed alongside the body."""
        index = SqliteSearchIndex(tmp_path / "vault", cache_dir=tmp_path / "cache")
        index.index(
            Pages.metadata_page(
                "Notes",
                ("tags: [astrophysics]",),
                "\n# Notes\n\nOrdinary body text.\n",
            ),
        )
        assert [result.slug for result in index.query("astrophysics")] == [Slug("Notes")]

    def test_pages_without_metadata_still_index(self, tmp_path: Path) -> None:
        """The metadata-free index path is unchanged."""
        index = SqliteSearchIndex(tmp_path / "vault", cache_dir=tmp_path / "cache")
        index.index(Pages.page("Plain", "\n# Plain\n\nVisible word.\n"))
        assert [result.slug for result in index.query("Visible")] == [Slug("Plain")]
