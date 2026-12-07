# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Port and failures for reading and writing pages in a Wiki Folder."""

from __future__ import annotations

from typing import TYPE_CHECKING, Protocol

from cartapacio.domain.pages.page import Page  # noqa: TC001
from cartapacio.domain.pages.slug import Slug, VaultPath  # noqa: TC001
from cartapacio.domain.vaults.tree import VaultTree  # noqa: TC001

if TYPE_CHECKING:
    from collections.abc import Callable
    from pathlib import Path


class RepositoryError(Exception):
    """Base class for repository failures that are not page errors."""


class VaultError(RepositoryError):
    """The configured vault root is not a usable directory."""


class DestinationExistsError(RepositoryError):
    """A move would overwrite an existing page."""


class PageRepository(Protocol):
    """Primitive page operations over a Wiki Folder."""

    def scan(self) -> VaultTree:
        """Return the section, page, and asset tree."""
        ...  # pragma: no cover

    def read_page(self, slug: Slug) -> Page:
        """Return the page stored at a slug."""
        ...  # pragma: no cover

    def write_page(self, page: Page) -> None:
        """Atomically replace or create the page's Markdown file."""
        ...  # pragma: no cover

    def create_page(self, page: Page) -> None:
        """Create a page, including missing namespace directories."""
        ...  # pragma: no cover

    def move_page(self, source: Slug, destination: Slug) -> None:
        """Move only the source page's Markdown file."""
        ...  # pragma: no cover

    def delete_page(self, slug: Slug) -> None:
        """Delete only the page's Markdown file."""
        ...  # pragma: no cover

    def attachment_destination(self, slug: Slug, filename: str) -> VaultPath:
        """Return a collision-safe attachment path inside a page namespace."""
        ...  # pragma: no cover

    def add_attachment(
        self,
        slug: Slug,
        source: Path,
        filename: str | None = None,
        *,
        progress: Callable[[int, int], None] | None = None,
    ) -> VaultPath:
        """Copy an attachment into a page namespace and return its path."""
        ...  # pragma: no cover

    def trash_page(self, slug: Slug) -> None:
        """Move a page file and its namespace directory to the trash."""
        ...  # pragma: no cover

    def trash_section(self, path: VaultPath) -> None:
        """Move a section directory and its subtree to the trash."""
        ...  # pragma: no cover

    def move_namespace(self, source: Slug, destination: Slug) -> None:
        """Move a page file and its same-named namespace directory."""
        ...  # pragma: no cover

    def move_section(self, source: VaultPath, destination: VaultPath) -> None:
        """Move a section directory."""
        ...  # pragma: no cover
