# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Deterministic wiki-wide discovery views."""

from __future__ import annotations

import secrets
from dataclasses import replace
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable, Sequence

    from cartapacio.domain.links.graph import LinkGraph, WantedPage
    from cartapacio.domain.pages.categories import Category, CategoryIndex
    from cartapacio.domain.pages.page import Page
    from cartapacio.domain.pages.slug import Slug


class SpecialPages:
    """All, category, wanted, orphaned, and random views over one vault."""

    def __init__(
        self,
        pages: Iterable[Page],
        graph: LinkGraph,
        categories: CategoryIndex,
    ) -> None:
        """Build a snapshot from supported pages and current indexes."""
        supported = {page.slug.text: page.slug for page in pages if page.is_supported}
        self._all = tuple(supported[key] for key in sorted(supported))
        self._categories = categories.categories
        self._wanted = tuple(
            wanted
            for wanted in (self._supported_wanted(entry, supported) for entry in graph.wanted_pages())
            if wanted is not None
        )
        self._orphaned = tuple(slug for slug in graph.orphaned_pages() if slug.text in supported)

    @property
    def all_pages(self) -> tuple[Slug, ...]:
        """Return every supported page in slug order."""
        return self._all

    @property
    def categories(self) -> tuple[Category, ...]:
        """Return every category group with its page count."""
        return self._categories

    @property
    def wanted_pages(self) -> tuple[WantedPage, ...]:
        """Return missing paths that supported pages still link to."""
        return self._wanted

    @property
    def orphaned_pages(self) -> tuple[Slug, ...]:
        """Return supported pages with no inbound links."""
        return self._orphaned

    def random_page(self, chooser: Callable[[Sequence[Slug]], Slug] | None = None) -> Slug | None:
        """Return one supported page, or none when the vault is empty."""
        if not self._all:
            return None
        select = chooser if chooser is not None else secrets.choice
        return select(self._all)

    @staticmethod
    def _supported_wanted(
        wanted: WantedPage,
        supported: dict[str, Slug],
    ) -> WantedPage | None:
        """Drop sources that are not supported pages."""
        sources = tuple(slug for slug in wanted.sources if slug.text in supported)
        if not sources:
            return None
        return replace(wanted, sources=sources)
