# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Build a deterministic graph of page links for a scanned vault."""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING

from cartapacio.domain.links.resolver import (
    LinkProblem,
    LinkResolver,
    LinkTargetKind,
    VaultIndex,
)
from cartapacio.domain.links.scanner import LinkKind, LinkOccurrence
from cartapacio.infrastructure.markdown.scanner import SourceSpanLinkScanner

if TYPE_CHECKING:
    from cartapacio.domain.pages.page import Page
    from cartapacio.domain.pages.slug import Slug
    from cartapacio.domain.vaults.tree import VaultTree

MAX_CONTEXT_LENGTH = 120
"""Longest source line kept for a backlink context."""

_CONTEXT_ELLIPSIS = "..."
"""Suffix used when a context line is shortened."""


@dataclass(frozen=True, slots=True)
class Backlink:
    """One link from a source page to a target page."""

    source: Slug
    """Page that contains the link."""

    text: str
    """Rendered link text or its destination."""

    context: str
    """Short source line that contains the link."""

    line: int
    """One-based line number in the source page body."""

    @property
    def sort_key(self) -> tuple[str, int, str]:
        """Return the stable ordering key for this backlink."""
        return (self.source.text, self.line, self.text)


@dataclass(frozen=True, slots=True)
class WantedPage:
    """A missing internal target and the pages that link to it."""

    path: str
    """Normalized vault path that does not exist."""

    sources: tuple[Slug, ...]
    """Pages that link to the missing path, in stable order."""


@dataclass(frozen=True, slots=True)
class _Outgoing:
    """One graph-relevant link from a page."""

    backlink: Backlink | None
    """Backlink entry added for a page target, or none."""

    target_key: str | None
    """Target page key for a page link, or none."""

    wanted_path: str | None
    """Missing path for a wanted link, or none."""


class LinkGraph:
    """Backlinks, wanted paths, and orphans for one scanned vault."""

    def __init__(
        self,
        tree: VaultTree,
        scanner: SourceSpanLinkScanner | None = None,
    ) -> None:
        """Build the graph from every supported page in a tree."""
        self._scanner = scanner if scanner is not None else SourceSpanLinkScanner()
        self._resolver = LinkResolver(VaultIndex(tree))
        self._pages: dict[str, Page] = {entry.page.slug.text: entry.page for entry in tree.iter_pages()}
        self._outgoing: dict[str, tuple[_Outgoing, ...]] = {}
        self._backlinks: dict[str, list[Backlink]] = {key: [] for key in self._pages}
        self._wanted: dict[str, set[str]] = {}
        for key in sorted(self._pages):
            self._add_page(self._pages[key])

    @property
    def pages(self) -> tuple[Slug, ...]:
        """Return every page slug in stable order."""
        return tuple(self._pages[key].slug for key in sorted(self._pages))

    def backlinks(self, target: Slug) -> tuple[Backlink, ...]:
        """Return inbound links to a page, excluding self-links."""
        entries = self._backlinks.get(target.text, ())
        return tuple(sorted(entries, key=lambda entry: entry.sort_key))

    def inbound_count(self, target: Slug) -> int:
        """Return the number of pages that link to a page."""
        return len(self._backlinks.get(target.text, ()))

    def outbound_count(self, source: Slug) -> int:
        """Return the number of graph links that start at a page."""
        return len(self._outgoing.get(source.text, ()))

    def wanted_pages(self) -> tuple[WantedPage, ...]:
        """Return missing internal targets grouped by normalized path."""
        return tuple(
            WantedPage(
                path=path,
                sources=tuple(sorted(self._pages[key].slug for key in self._wanted[path])),
            )
            for path in sorted(self._wanted)
        )

    def orphaned_pages(self) -> tuple[Slug, ...]:
        """Return pages with no inbound links from other pages."""
        return tuple(self._pages[key].slug for key in sorted(self._pages) if not self._backlinks.get(key))

    def update_page(self, page: Page) -> None:
        """Replace one page's previous links with its current links."""
        if page.slug.text not in self._pages:
            self._pages[page.slug.text] = page
            self._backlinks[page.slug.text] = []
        else:
            self._remove_page(page.slug.text)
            self._pages[page.slug.text] = page
        self._add_page(page)

    def _add_page(self, page: Page) -> None:
        """Scan one page and record its graph-relevant links."""
        records: list[_Outgoing] = []
        seen: set[str] = set()
        for occurrence in self._scanner.scan(page.body):
            record = self._record(page, occurrence, seen)
            if record is not None:
                records.append(record)
        self._outgoing[page.slug.text] = tuple(records)

    def _remove_page(self, key: str) -> None:
        """Remove one page's links from backlinks and wanted paths."""
        for record in self._outgoing.pop(key, ()):
            if record.backlink is not None and record.target_key is not None:
                entries = self._backlinks[record.target_key]
                if record.backlink in entries:
                    entries.remove(record.backlink)
            if record.wanted_path is not None:
                sources = self._wanted[record.wanted_path]
                sources.discard(key)
                if not sources:
                    del self._wanted[record.wanted_path]

    def _record(
        self,
        page: Page,
        occurrence: LinkOccurrence,
        seen: set[str],
    ) -> _Outgoing | None:
        """Classify one occurrence into a page link or a wanted path."""
        if occurrence.kind is LinkKind.IMAGE:
            return None
        if occurrence.definition and not occurrence.labels:
            return None
        target = self._resolver.resolve(page.slug, occurrence.destination)
        if target.kind is LinkTargetKind.PAGE and target.slug is not None:
            if target.slug.text == page.slug.text or target.slug.text in seen:
                return None
            seen.add(target.slug.text)
            backlink = Backlink(
                source=page.slug,
                text=occurrence.text or occurrence.destination,
                context=self._context(page.body, occurrence),
                line=self._line(page.body, occurrence),
            )
            self._backlinks[target.slug.text].append(backlink)
            return _Outgoing(backlink=backlink, target_key=target.slug.text, wanted_path=None)
        if (
            target.kind is LinkTargetKind.BROKEN
            and target.problem is LinkProblem.MISSING
            and target.vault_path is not None
        ):
            path = target.vault_path.as_posix()
            self._wanted.setdefault(path, set()).add(page.slug.text)
            return _Outgoing(backlink=None, target_key=None, wanted_path=path)
        return None

    @staticmethod
    def _line(body: str, occurrence: LinkOccurrence) -> int:
        """Return the one-based line that contains an occurrence."""
        return body.count("\n", 0, occurrence.destination_span[0]) + 1

    @classmethod
    def _context(cls, body: str, occurrence: LinkOccurrence) -> str:
        """Return a short, whitespace-collapsed source line for an occurrence."""
        start = body.rfind("\n", 0, occurrence.destination_span[0]) + 1
        end = body.find("\n", occurrence.destination_span[1])
        if end == -1:
            end = len(body)
        line = " ".join(body[start:end].split())
        return cls._shorten(line)

    @staticmethod
    def _shorten(line: str) -> str:
        """Cap a context line without splitting a word when possible."""
        if len(line) <= MAX_CONTEXT_LENGTH:
            return line
        limit = MAX_CONTEXT_LENGTH - len(_CONTEXT_ELLIPSIS)
        return f"{line[:limit].rstrip()}{_CONTEXT_ELLIPSIS}"
