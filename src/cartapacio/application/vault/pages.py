# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Page rename and move services."""

from __future__ import annotations

from typing import TYPE_CHECKING

from cartapacio.application.vault.common import OperationSummary  # noqa: TC001
from cartapacio.application.vault.engine import _OperationEngine
from cartapacio.domain.links.scanner import MarkdownLinkScanner  # noqa: TC001
from cartapacio.domain.pages.repository import PageRepository  # noqa: TC001
from cartapacio.domain.pages.slug import PageName, Slug

if TYPE_CHECKING:
    from collections.abc import Callable


class RenamePage:
    """Rename a page and update its H1 and links."""

    def __init__(
        self,
        repository: PageRepository,
        scanner: MarkdownLinkScanner,
    ) -> None:
        """Store the repository and scanner."""
        self._engine = _OperationEngine(repository, scanner)

    def execute(
        self,
        source: Slug,
        name: PageName,
        *,
        progress: Callable[[int, int], None] | None = None,
    ) -> OperationSummary:
        """Rename the page leaf while keeping its parent."""
        parent = source.parent
        destination = parent.child(name) if parent is not None else Slug(name.text)
        return self._engine.rename_page(source, destination, progress=progress)

    def preview(self, source: Slug, name: PageName) -> OperationSummary:
        """Return the rename summary without changing the vault."""
        parent = source.parent
        destination = parent.child(name) if parent is not None else Slug(name.text)
        return self._engine.preview_rename(source, destination)


class MovePage:
    """Move a page and its namespace without changing its H1."""

    def __init__(
        self,
        repository: PageRepository,
        scanner: MarkdownLinkScanner,
    ) -> None:
        """Store the repository and scanner."""
        self._engine = _OperationEngine(repository, scanner)

    def execute(
        self,
        source: Slug,
        destination_parent: Slug | None,
        *,
        progress: Callable[[int, int], None] | None = None,
    ) -> OperationSummary:
        """Move the page under another parent, or to the root."""
        destination = (
            destination_parent.child(source.leaf) if destination_parent is not None else Slug(source.leaf.text)
        )
        return self._engine.move_page(source, destination, progress=progress)

    def preview(
        self,
        source: Slug,
        destination_parent: Slug | None,
    ) -> OperationSummary:
        """Return the move summary without changing the vault."""
        destination = (
            destination_parent.child(source.leaf) if destination_parent is not None else Slug(source.leaf.text)
        )
        return self._engine.preview_move_page(source, destination)
