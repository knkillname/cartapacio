# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Resolve aliases and redirect chains for a scanned vault."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import TYPE_CHECKING

from cartapacio.domain.links.resolver import (
    AliasCollision,
    LinkProblem,
    LinkResolver,
    LinkTargetKind,
    VaultIndex,
)

if TYPE_CHECKING:
    from cartapacio.domain.pages.page import Page
    from cartapacio.domain.pages.slug import Slug
    from cartapacio.domain.vaults.tree import VaultTree

MAX_REDIRECTS = 32
"""Longest redirect chain the application follows."""


class RedirectProblem(StrEnum):
    """Reasons a redirect cannot reach a page."""

    MISSING = "missing"
    EXTERNAL = "external"
    NOT_A_PAGE = "not-a-page"
    CYCLE = "cycle"
    INVALID = "invalid"
    TOO_LONG = "too-long"


@dataclass(frozen=True, slots=True)
class Redirect:
    """The outcome of resolving one page's redirect chain."""

    source: Slug
    """Page that declares the first redirect."""

    target: Slug | None
    """Final page when the chain succeeds."""

    problem: RedirectProblem | None = None
    """Typed failure when the chain cannot finish."""

    chain: tuple[Slug, ...] = ()
    """Pages visited while following the chain, starting at the source."""

    destination: str | None = None
    """Last redirect value that could not be used."""

    def __post_init__(self) -> None:
        """Require exactly one of a target or a problem."""
        if (self.target is None) == (self.problem is None):
            msg = "a redirect requires either a target or a problem"
            raise ValueError(msg)


class NavigationIndex:
    """Alias and redirect lookups over one scanned vault tree."""

    def __init__(
        self,
        tree: VaultTree,
        *,
        index: VaultIndex | None = None,
        resolver: LinkResolver | None = None,
    ) -> None:
        """Build alias and redirect lookups for a tree."""
        self._index = index if index is not None else VaultIndex(tree)
        self._resolver = resolver if resolver is not None else LinkResolver(self._index)
        self._pages = {entry.page.slug.text: entry.page for entry in tree.iter_pages() if entry.page.is_supported}
        self._redirects = self._resolve_redirects()

    @property
    def alias_collisions(self) -> tuple[AliasCollision, ...]:
        """Return duplicate alias claims in stable order."""
        return self._index.alias_collisions

    def alias_target(self, name: str) -> Slug | None:
        """Return the page that owns an alias matching a name or path."""
        return self._index.alias_for(name)

    def alias_entries(self) -> tuple[tuple[str, Slug], ...]:
        """Return each winning alias and its page in stable order."""
        return self._index.alias_entries()

    def aliases_for(self, slug: Slug) -> tuple[str, ...]:
        """Return the aliases declared by one page."""
        page = self._pages.get(slug.text)
        return () if page is None else page.header.metadata.aliases

    def update_page(self, page: Page) -> None:
        """Replace one page's aliases and redirect after a save."""
        self._index.update_page(page)
        if page.is_supported:
            self._pages[page.slug.text] = page
        else:
            self._pages.pop(page.slug.text, None)
        self._redirects = self._resolve_redirects()

    def redirect_for(self, slug: Slug) -> Redirect | None:
        """Return the redirect record for a page, or none when it has none."""
        return self._redirects.get(slug.text)

    def redirects(self) -> tuple[Redirect, ...]:
        """Return every redirect record sorted by source slug."""
        return tuple(self._redirects[key] for key in sorted(self._redirects))

    def redirect_problems(self) -> tuple[Redirect, ...]:
        """Return redirect records that cannot reach a page."""
        return tuple(record for record in self.redirects() if record.problem is not None)

    def warnings_for(self, slug: Slug) -> tuple[str, ...]:
        """Return visible alias and redirect problems for one page."""
        warnings: list[str] = []
        for collision in self.alias_collisions:
            if slug in collision.slugs:
                others = ", ".join(other.text for other in collision.slugs if other != slug)
                warnings.append(f"Alias {collision.alias!r} is also claimed by {others}")
        redirect = self.redirect_for(slug)
        if redirect is not None and redirect.problem is not None:
            warnings.append(self.message_for(redirect))
        return tuple(warnings)

    def _resolve_redirects(self) -> dict[str, Redirect]:
        """Resolve every redirect page once."""
        records: dict[str, Redirect] = {}
        for key in sorted(self._pages):
            page = self._pages[key]
            if page.header.metadata.redirect is not None:
                records[key] = self._follow(page.slug)
        return records

    def _follow(self, source: Slug) -> Redirect:
        """Follow a redirect chain, stopping at a page or a problem."""
        chain: list[Slug] = [source]
        current = source
        while True:
            page = self._pages.get(current.text)
            if page is None:
                return Redirect(source, None, RedirectProblem.MISSING, tuple(chain))
            destination = page.header.metadata.redirect
            if destination is None:
                return Redirect(source, current, chain=tuple(chain))
            target = self._resolver.resolve(page.slug, destination)
            if target.kind is not LinkTargetKind.PAGE or target.slug is None:
                return Redirect(
                    source,
                    None,
                    self._problem_for(target.kind, target.problem),
                    tuple(chain),
                    destination,
                )
            if any(visited.text == target.slug.text for visited in chain):
                return Redirect(
                    source,
                    None,
                    RedirectProblem.CYCLE,
                    (*chain, target.slug),
                    destination,
                )
            chain.append(target.slug)
            if len(chain) > MAX_REDIRECTS:
                return Redirect(
                    source,
                    None,
                    RedirectProblem.TOO_LONG,
                    tuple(chain),
                    destination,
                )
            current = target.slug

    @staticmethod
    def _problem_for(kind: LinkTargetKind, problem: LinkProblem | None) -> RedirectProblem:
        """Map a failed link target to a redirect problem."""
        if kind is LinkTargetKind.EXTERNAL:
            return RedirectProblem.EXTERNAL
        if kind is LinkTargetKind.ASSET or kind is LinkTargetKind.DIRECTORY:
            return RedirectProblem.NOT_A_PAGE
        if problem is LinkProblem.MISSING:
            return RedirectProblem.MISSING
        return RedirectProblem.INVALID

    @staticmethod
    def message_for(redirect: Redirect) -> str:
        """Return a readable diagnostic for a failed redirect."""
        destination = redirect.destination or "the redirect target"
        messages = {
            RedirectProblem.MISSING: f"Redirect target {destination!r} does not exist",
            RedirectProblem.EXTERNAL: f"Redirect target {destination!r} must stay inside the Wiki Folder",
            RedirectProblem.NOT_A_PAGE: f"Redirect target {destination!r} is not a page",
            RedirectProblem.CYCLE: "Redirect loop: " + " -> ".join(page.text for page in redirect.chain),
            RedirectProblem.INVALID: f"Redirect target {destination!r} is not usable",
            RedirectProblem.TOO_LONG: f"Redirect chain is longer than {MAX_REDIRECTS} pages",
        }
        problem = redirect.problem
        return messages[problem] if problem is not None else "Redirect problem"
