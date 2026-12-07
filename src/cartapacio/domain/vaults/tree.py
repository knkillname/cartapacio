# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Value objects for the section, page, and asset tree of a Wiki Folder."""

from __future__ import annotations

import operator
from collections.abc import Iterator  # noqa: TC003
from dataclasses import dataclass
from enum import StrEnum

from cartapacio.domain.pages.header import HeaderProblem  # noqa: TC001
from cartapacio.domain.pages.page import Page  # noqa: TC001
from cartapacio.domain.pages.predicate import PathProblem  # noqa: TC001
from cartapacio.domain.pages.slug import Slug, VaultPath  # noqa: TC001
from cartapacio.domain.vaults.order import VaultOrdering

_MIN_COLLISION_SIZE = 2


class ScanProblem(StrEnum):
    """Reasons a Markdown file cannot be read into the vault tree."""

    INVALID_ENCODING = "invalid-encoding"
    UNREADABLE = "unreadable"


@dataclass(frozen=True, slots=True)
class VaultAsset:
    """A non-Markdown file inside a section or page namespace."""

    path: VaultPath
    """Vault-relative asset path."""

    @property
    def name(self) -> str:
        """Return the asset file name."""
        return self.path.path.name


@dataclass(frozen=True, slots=True)
class IgnoredFile:
    """A Markdown file that could not become a page."""

    path: VaultPath
    """Vault-relative path of the ignored file."""

    problem: HeaderProblem | PathProblem | ScanProblem
    """Typed reason the file is not a page."""

    @property
    def sort_key(self) -> str:
        """Return the path used to order the ignored report."""
        return self.path.as_posix()


@dataclass(frozen=True, slots=True)
class PageCollision:
    """Pages in one directory whose names differ only by case."""

    slugs: tuple[Slug, ...]
    """Every page slug in the collision group, in stable order."""

    def __post_init__(self) -> None:
        """Require at least two slugs in a stable order."""
        if len(self.slugs) < _MIN_COLLISION_SIZE:
            msg = "a page collision requires at least two slugs"
            raise ValueError(msg)
        if self.slugs != tuple(sorted(self.slugs, key=str)):
            msg = "page collision slugs must be sorted"
            raise ValueError(msg)

    @property
    def sort_key(self) -> str:
        """Return the first slug used to order the collision report."""
        return self.slugs[0].text


@dataclass(frozen=True, slots=True)
class VaultSection:
    """A directory that is not a page namespace."""

    name: str
    """Directory name shown in the tree."""

    path: VaultPath
    """Vault-relative directory path."""

    sections: tuple[VaultSection, ...] = ()
    """Ordered child sections."""

    pages: tuple[VaultPageEntry, ...] = ()
    """Ordered child pages."""

    assets: tuple[VaultAsset, ...] = ()
    """Ordered child assets."""

    def __post_init__(self) -> None:
        """Require non-empty names and ordered, unique child groups."""
        if not self.name:
            msg = "a vault section requires a name"
            raise ValueError(msg)
        VaultOrdering.validate(section.name for section in self.sections)
        VaultOrdering.validate(page.name for page in self.pages)
        VaultOrdering.validate(asset.name for asset in self.assets)

    def iter_pages(self) -> Iterator[VaultPageEntry]:
        """Yield pages in child sections and this section's pages."""
        for section in self.sections:
            yield from section.iter_pages()
        for page in self.pages:
            yield from page.iter_pages()


@dataclass(frozen=True, slots=True)
class VaultPageEntry:
    """A page, plus any namespace directory that shares its name."""

    page: Page
    """The page document."""

    has_namespace: bool = False
    """Whether a directory with the page stem exists."""

    sections: tuple[VaultSection, ...] = ()
    """Ordered sections inside the page namespace."""

    pages: tuple[VaultPageEntry, ...] = ()
    """Ordered pages inside the page namespace."""

    assets: tuple[VaultAsset, ...] = ()
    """Ordered assets inside the page namespace."""

    def __post_init__(self) -> None:
        """Require ordered, unique child groups."""
        VaultOrdering.validate(section.name for section in self.sections)
        VaultOrdering.validate(page.name for page in self.pages)
        VaultOrdering.validate(asset.name for asset in self.assets)

    @property
    def name(self) -> str:
        """Return the page display name."""
        return self.page.slug.leaf.text

    def iter_pages(self) -> Iterator[VaultPageEntry]:
        """Yield this page and every page below it."""
        yield self
        for section in self.sections:
            yield from section.iter_pages()
        for page in self.pages:
            yield from page.iter_pages()


@dataclass(frozen=True, slots=True)
class VaultTree:
    """A scanned Wiki Folder with its ignored files and collisions."""

    root: VaultSection
    """Root section of the tree."""

    ignored: tuple[IgnoredFile, ...] = ()
    """Markdown files that could not become pages, ordered by path."""

    collisions: tuple[PageCollision, ...] = ()
    """Case-insensitive page name collisions, ordered by first slug."""

    def __post_init__(self) -> None:
        """Require ordered ignored files and collisions."""
        ignored = tuple(sorted(self.ignored, key=operator.attrgetter("sort_key")))
        if ignored != self.ignored:
            msg = "ignored files must be sorted by path"
            raise ValueError(msg)
        collisions = tuple(
            sorted(self.collisions, key=operator.attrgetter("sort_key")),
        )
        if collisions != self.collisions:
            msg = "collisions must be sorted by first slug"
            raise ValueError(msg)

    def iter_pages(self) -> Iterator[VaultPageEntry]:
        """Yield every page in the tree."""
        yield from self.root.iter_pages()
