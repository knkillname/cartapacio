# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Copy attachments into page namespaces and describe their Markdown links."""

from __future__ import annotations

from collections.abc import Callable  # noqa: TC003
from dataclasses import dataclass
from pathlib import Path, PurePosixPath

from cartapacio.domain.pages.repository import PageRepository  # noqa: TC001
from cartapacio.domain.pages.slug import Slug, VaultPath  # noqa: TC001

IMAGE_SUFFIXES = frozenset(
    {".avif", ".bmp", ".gif", ".jpeg", ".jpg", ".png", ".svg", ".webp"},
)
"""Suffixes the preview can render as images."""


@dataclass(frozen=True, slots=True)
class Attachment:
    """A file copied into a page namespace."""

    slug: Slug
    """Owning page slug."""

    source: Path
    """Original file path."""

    path: VaultPath
    """Vault-relative attachment path."""

    link: str
    """Markdown target relative to the page file."""

    @property
    def name(self) -> str:
        """Return the attachment file name."""
        return self.path.path.name

    @property
    def is_image(self) -> bool:
        """Return whether the preview renders this attachment as an image."""
        return self.path.path.suffix.casefold() in IMAGE_SUFFIXES

    def markdown(self, label: str | None = None) -> str:
        """Return the Markdown snippet that links this attachment."""
        text = label or self.name
        if self.is_image:
            return f"![{text}]({self.link})"
        return f"[{text}]({self.link})"


class AddAttachment:
    """Copy a file into a page namespace."""

    def __init__(self, repository: PageRepository) -> None:
        """Store the repository."""
        self._repository = repository

    @staticmethod
    def relative_link(slug: Slug, path: VaultPath) -> str:
        """Return a target relative to the page file's directory."""
        parent = PurePosixPath(slug.text).parent.as_posix()
        if parent == ".":
            return path.as_posix()
        prefix = f"{parent}/"
        return path.as_posix().removeprefix(prefix)

    def execute(
        self,
        slug: Slug,
        source: Path,
        filename: str | None = None,
        *,
        progress: Callable[[int, int], None] | None = None,
    ) -> Attachment:
        """Copy source into the page namespace and describe the result."""
        if not source.is_file():
            raise FileNotFoundError(source)
        path = self._repository.add_attachment(
            slug,
            source,
            filename,
            progress=progress,
        )
        return Attachment(
            slug=slug,
            source=source,
            path=path,
            link=self.relative_link(slug, path),
        )
