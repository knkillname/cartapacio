# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Session-scoped backups that make deleted content restorable."""

from __future__ import annotations

import shutil
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from pathlib import Path

    from cartapacio.domain.pages.slug import Slug, VaultPath


class DeletionBackup:
    """Copy deleted pages or sections to a temporary backup root."""

    def __init__(self, vault_root: Path, backup_root: Path) -> None:
        """Store the vault and backup roots."""
        self._vault = vault_root
        self._root = backup_root

    @property
    def root(self) -> Path:
        """Return the backup root."""
        return self._root

    def backup_page(self, slug: Slug) -> None:
        """Copy a page file and its namespace into the backup."""
        page = self._vault / f"{slug.text}.md"
        if page.is_file():
            target = self._root / f"{slug.text}.md"
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(page, target)
        namespace = self._vault / slug.text
        if namespace.is_dir():
            shutil.copytree(
                namespace,
                self._root / slug.text,
                dirs_exist_ok=True,
            )

    def backup_section(self, path: VaultPath) -> None:
        """Copy a section subtree into the backup."""
        source = self._vault / path.as_posix()
        if not source.is_dir():
            raise FileNotFoundError(source)
        shutil.copytree(
            source,
            self._root / path.as_posix(),
            dirs_exist_ok=True,
        )

    def restore_page(self, slug: Slug) -> None:
        """Restore a backed-up page file and namespace."""
        page = self._root / f"{slug.text}.md"
        if page.is_file():
            target = self._vault / f"{slug.text}.md"
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(page, target)
        namespace = self._root / slug.text
        if namespace.is_dir():
            shutil.copytree(
                namespace,
                self._vault / slug.text,
                dirs_exist_ok=True,
            )

    def restore_section(self, path: VaultPath) -> None:
        """Restore a backed-up section subtree."""
        source = self._root / path.as_posix()
        if not source.is_dir():
            raise FileNotFoundError(source)
        shutil.copytree(
            source,
            self._vault / path.as_posix(),
            dirs_exist_ok=True,
        )

    def cleanup(self) -> None:
        """Remove the backup root and everything under it."""
        shutil.rmtree(self._root, ignore_errors=True)
