# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Section rename and move services."""

from __future__ import annotations

from typing import TYPE_CHECKING

from cartapacio.application.vault.common import OperationSummary  # noqa: TC001
from cartapacio.application.vault.engine import _OperationEngine
from cartapacio.domain.links.scanner import MarkdownLinkScanner  # noqa: TC001
from cartapacio.domain.pages.repository import PageRepository  # noqa: TC001
from cartapacio.domain.pages.slug import PageName, VaultPath

if TYPE_CHECKING:
    from collections.abc import Callable


class RenameSection:
    """Rename a section directory and update links to its contents."""

    def __init__(
        self,
        repository: PageRepository,
        scanner: MarkdownLinkScanner,
    ) -> None:
        """Store the repository and scanner."""
        self._engine = _OperationEngine(repository, scanner)

    def execute(
        self,
        source: VaultPath,
        name: PageName,
        *,
        progress: Callable[[int, int], None] | None = None,
    ) -> OperationSummary:
        """Rename the section leaf while keeping its parent."""
        parent = source.parent
        destination = parent.child(name.text) if parent is not None else VaultPath(name.text)
        return self._engine.move_section(source, destination, progress=progress)

    def preview(self, source: VaultPath, name: PageName) -> OperationSummary:
        """Return the section rename summary without changing the vault."""
        parent = source.parent
        destination = parent.child(name.text) if parent is not None else VaultPath(name.text)
        return self._engine.preview_section(source, destination)


class MoveSection:
    """Move a section directory and update links to its contents."""

    def __init__(
        self,
        repository: PageRepository,
        scanner: MarkdownLinkScanner,
    ) -> None:
        """Store the repository and scanner."""
        self._engine = _OperationEngine(repository, scanner)

    def execute(
        self,
        source: VaultPath,
        destination_parent: VaultPath | None,
        *,
        progress: Callable[[int, int], None] | None = None,
    ) -> OperationSummary:
        """Move the section under another parent, or to the root."""
        name = source.path.name
        destination = destination_parent.child(name) if destination_parent is not None else VaultPath(name)
        return self._engine.move_section(source, destination, progress=progress)

    def preview(
        self,
        source: VaultPath,
        destination_parent: VaultPath | None,
    ) -> OperationSummary:
        """Return the section move summary without changing the vault."""
        name = source.path.name
        destination = destination_parent.child(name) if destination_parent is not None else VaultPath(name)
        return self._engine.preview_section(source, destination)
