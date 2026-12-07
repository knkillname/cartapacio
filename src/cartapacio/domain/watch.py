# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Filesystem change events and the watcher contract."""

from __future__ import annotations

from collections.abc import Callable  # noqa: TC003
from dataclasses import dataclass
from enum import StrEnum
from typing import Protocol

from cartapacio.domain.pages.slug import VaultPath  # noqa: TC001


class FileEventKind(StrEnum):
    """What happened to a watched path."""

    CREATED = "created"
    MODIFIED = "modified"
    DELETED = "deleted"
    MOVED = "moved"


@dataclass(frozen=True, slots=True)
class FileEvent:
    """One filesystem change inside the vault."""

    kind: FileEventKind
    """Change classification."""

    path: VaultPath
    """Vault-relative path that changed."""


class FileWatcher(Protocol):
    """Watch a Wiki Folder for external changes."""

    def start(
        self,
        callback: Callable[[tuple[FileEvent, ...]], None] | None = None,
    ) -> None:
        """Begin watching and optionally deliver debounced batches."""
        ...  # pragma: no cover

    def stop(self) -> None:
        """Stop watching and release monitors."""
        ...  # pragma: no cover

    def drain(self) -> tuple[FileEvent, ...]:
        """Flush pending events and return everything not yet drained."""
        ...  # pragma: no cover

    def suppress(self, path: VaultPath) -> None:
        """Ignore the next event for a path written by the application."""
        ...  # pragma: no cover
