# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Search result value object and index contract."""

from __future__ import annotations

from collections.abc import Iterable  # noqa: TC003
from dataclasses import dataclass
from typing import Protocol

from cartapacio.domain.pages.page import Page  # noqa: TC001
from cartapacio.domain.pages.slug import Slug  # noqa: TC001


@dataclass(frozen=True, slots=True)
class SearchResult:
    """One page matching a search query."""

    slug: Slug
    """Matching page slug."""

    title: str
    """Page display title."""

    snippet: str
    """Body excerpt around the match."""

    rank: float
    """Relevance rank; lower is better."""


class SearchIndex(Protocol):
    """Disposable full-text index over page titles and bodies."""

    def index(self, page: Page) -> None:
        """Insert or replace one page."""
        ...  # pragma: no cover

    def remove(self, slug: Slug) -> None:
        """Remove one page from the index."""
        ...  # pragma: no cover

    def rebuild(self, pages: Iterable[Page]) -> None:
        """Discard existing entries and index the supplied pages."""
        ...  # pragma: no cover

    def query(self, text: str) -> tuple[SearchResult, ...]:
        """Return matches ordered by rank and slug."""
        ...  # pragma: no cover
