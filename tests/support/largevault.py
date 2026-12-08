# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Generate a deterministic large Wiki Folder for performance checks."""

from __future__ import annotations

import pathlib
import tempfile
from typing import Self

from tests.support.vault import VaultBuilder


class LargeVault:
    """A disposable 5,000-page Wiki Folder with sections, assets, and links."""

    PAGE_COUNT = 5000
    SECTION_COUNT = 50
    ASSET_COUNT = 50

    def __init__(self, root: pathlib.Path | None = None) -> None:
        """Create a temporary vault unless a root is supplied."""
        self._temporary: tempfile.TemporaryDirectory[str] | None = None
        if root is None:
            self._temporary = tempfile.TemporaryDirectory()
            self._root = pathlib.Path(self._temporary.name)
        else:
            self._root = root

    @property
    def root(self) -> pathlib.Path:
        """Return the vault root."""
        return self._root

    def build(self) -> None:
        """Write the sections, pages, assets, and hub links."""
        self._root.mkdir(parents=True, exist_ok=True)
        for section_index in range(self.SECTION_COUNT):
            section = self._root / self._section_name(section_index)
            section.mkdir(exist_ok=True)
            (section / f"notes{section_index:02d}.txt").write_text(
                f"Section {section_index} notes.\n",
                encoding="utf-8",
                newline="\n",
            )
        self._write_page("Hub", "The hub links the whole vault together.")
        for page_index in range(self.PAGE_COUNT - 1):
            section = self._section_name(page_index % self.SECTION_COUNT)
            slug = f"{section}/Page{page_index:05d}"
            link = "[Hub](../Hub.md)" if page_index % 2 == 0 else "[Hub](/Hub.md)"
            body = f"Body for page {page_index}. Follow the {link}."
            self._write_page(slug, body)

    def close(self) -> None:
        """Remove the temporary vault created by this instance."""
        if self._temporary is not None:
            self._temporary.cleanup()
            self._temporary = None

    def __enter__(self) -> Self:
        """Build the vault and return it."""
        self.build()
        return self

    def __exit__(
        self,
        _exc_type: object,
        _exc_value: object,
        _traceback: object,
    ) -> None:
        """Remove the temporary vault."""
        self.close()

    def _write_page(self, slug: str, body: str) -> pathlib.Path:
        """Write one valid page and return its path."""
        path = self._root / f"{slug}.md"
        path.parent.mkdir(parents=True, exist_ok=True)
        leaf = slug.rsplit("/", maxsplit=1)[-1]
        text = (
            "---\n"
            f"content-type: {VaultBuilder.CONTENT_TYPE}\n"
            f"schema-version: {VaultBuilder.SCHEMA_VERSION}\n"
            f'created: "{VaultBuilder.CREATED}"\n'
            "---\n"
            "\n"
            f"# {leaf}\n"
            "\n"
            f"{body}\n"
        )
        path.write_text(text, encoding="utf-8", newline="\n")
        return path

    @staticmethod
    def _section_name(index: int) -> str:
        """Return a stable section name."""
        return f"Section{index:02d}"
