# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""SQLite FTS5 search index for a Cartapacio Wiki Folder."""

from __future__ import annotations

import contextlib
import hashlib
import os
import re
import sqlite3
from collections.abc import Iterable  # noqa: TC003
from pathlib import Path

from cartapacio.domain.pages.page import Page  # noqa: TC001
from cartapacio.domain.pages.slug import Slug
from cartapacio.domain.search.index import SearchResult

_TERM = re.compile(r"\w+", re.UNICODE)
_SNIPPET_LENGTH = 16


class SqliteSearchIndex:
    """Disposable full-text index stored outside the vault."""

    def __init__(
        self,
        vault_root: Path,
        *,
        cache_dir: Path | None = None,
    ) -> None:
        """Resolve the per-vault cache path and create the schema."""
        self._vault_root = vault_root.resolve()
        base = cache_dir if cache_dir is not None else self._default_cache_dir()
        digest = hashlib.sha256(str(self._vault_root).encode("utf-8")).hexdigest()
        self._path = base / f"{digest[:16]}.sqlite3"
        self._path.parent.mkdir(parents=True, exist_ok=True)
        self._connect().close()

    @property
    def path(self) -> Path:
        """Return the database path."""
        return self._path

    def index(self, page: Page) -> None:
        """Insert or replace one page."""
        with contextlib.closing(self._connect()) as connection, connection:
            connection.execute("DELETE FROM pages WHERE slug = ?", (page.slug.text,))
            connection.execute(
                "INSERT INTO pages(slug, title, body) VALUES (?, ?, ?)",
                (page.slug.text, page.slug.display_name.text, self._index_text(page)),
            )

    def remove(self, slug: Slug) -> None:
        """Remove one page."""
        with contextlib.closing(self._connect()) as connection, connection:
            connection.execute("DELETE FROM pages WHERE slug = ?", (slug.text,))

    def rebuild(self, pages: Iterable[Page]) -> None:
        """Discard existing entries and index the supplied pages."""
        with contextlib.closing(self._connect()) as connection, connection:
            connection.execute("DELETE FROM pages")
            connection.executemany(
                "INSERT INTO pages(slug, title, body) VALUES (?, ?, ?)",
                ((page.slug.text, page.slug.display_name.text, self._index_text(page)) for page in pages),
            )

    def query(self, text: str) -> tuple[SearchResult, ...]:
        """Return matches ordered by rank and slug."""
        terms = _TERM.findall(text)
        if not terms:
            return ()
        expression = " AND ".join(f'"{term}"*' for term in terms)
        with contextlib.closing(self._connect()) as connection:
            rows = connection.execute(
                "SELECT slug, title, "
                "snippet(pages, 2, '', '', '…', ?) AS snippet, "
                "bm25(pages) AS rank "
                "FROM pages WHERE pages MATCH ? ORDER BY rank, slug",
                (_SNIPPET_LENGTH, expression),
            ).fetchall()
        return tuple(
            SearchResult(
                slug=Slug(row[0]),
                title=row[1],
                snippet=row[2],
                rank=float(row[3]),
            )
            for row in rows
        )

    @staticmethod
    def _index_text(page: Page) -> str:
        """Return the body plus optional metadata text for the index."""
        metadata = page.header.metadata.search_text
        return page.body if not metadata else f"{page.body}\n{metadata}"

    def _connect(self) -> sqlite3.Connection:
        """Open the database and create the FTS5 table when missing."""
        connection = sqlite3.connect(self._path)
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute(
            "CREATE VIRTUAL TABLE IF NOT EXISTS pages USING fts5(slug UNINDEXED, title, body, tokenize = 'unicode61')",
        )
        return connection

    @staticmethod
    def _default_cache_dir() -> Path:
        """Return the XDG cache directory for search databases."""
        base = Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache"))
        return base / "cartapacio" / "search"
