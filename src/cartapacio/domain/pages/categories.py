# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Group pages by the categories in their front matter."""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING

from cartapacio.domain.pages.slug import Slug

if TYPE_CHECKING:
    from collections.abc import Iterable

    from cartapacio.domain.pages.page import Page


@dataclass(frozen=True, slots=True)
class Category:
    """One case-insensitive category and the pages that belong to it."""

    key: str
    """Normalized lookup key."""

    name: str
    """Stable display spelling."""

    pages: tuple[Slug, ...]
    """Member pages ordered by slug."""

    @property
    def count(self) -> int:
        """Return the number of member pages."""
        return len(self.pages)


class CategoryIndex:
    """Deterministic category groups over the pages of one vault."""

    def __init__(self, pages: Iterable[Page] = ()) -> None:
        """Build groups from the supplied pages."""
        self._claims: dict[str, dict[str, str]] = {}
        for page in pages:
            self._claim(page)
        self._categories = self._build()

    @staticmethod
    def normalize(name: str) -> str:
        """Return a stable lookup key for a category name."""
        return " ".join(name.split()).casefold()

    @property
    def categories(self) -> tuple[Category, ...]:
        """Return every non-empty category ordered by display name."""
        return self._categories

    def get(self, name: str) -> Category | None:
        """Return one category by name or key, ignoring case."""
        key = self.normalize(name)
        return next((item for item in self._categories if item.key == key), None)

    def for_page(self, slug: Slug) -> tuple[Category, ...]:
        """Return the categories of one page in category order."""
        return tuple(item for item in self._categories if any(page.text == slug.text for page in item.pages))

    def update_page(self, page: Page) -> None:
        """Replace one page's category claims after a save or reload."""
        self.remove_page(page.slug)
        self._claim(page)
        self._categories = self._build()

    def remove_page(self, slug: Slug) -> None:
        """Drop a page from every category after a delete or move."""
        for key in list(self._claims):
            self._claims[key].pop(slug.text, None)
            if not self._claims[key]:
                del self._claims[key]
        self._categories = self._build()

    def _claim(self, page: Page) -> None:
        """Record one page's validated category claims."""
        if not page.is_supported:
            return
        for name in page.header.metadata.categories:
            key = self.normalize(name)
            if key:
                self._claims.setdefault(key, {})[page.slug.text] = name

    def _build(self) -> tuple[Category, ...]:
        """Return sorted categories with stable spellings and ordered pages."""
        categories: list[Category] = []
        for key in sorted(self._claims):
            claims = self._claims[key]
            ordered = sorted(claims)
            categories.append(
                Category(
                    key=key,
                    name=claims[ordered[0]],
                    pages=tuple(Slug(text) for text in ordered),
                ),
            )
        return tuple(sorted(categories, key=lambda item: (item.name.casefold(), item.name)))
