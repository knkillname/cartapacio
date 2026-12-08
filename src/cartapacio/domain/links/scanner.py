# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Link occurrences and the Markdown scanner contract."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import Protocol


class LinkStyle(StrEnum):
    """How a link destination appears in Markdown."""

    INLINE = "inline"
    REFERENCE = "reference"
    HTML = "html"


class LinkKind(StrEnum):
    """The rendered kind of a link occurrence."""

    LINK = "link"
    IMAGE = "image"


@dataclass(frozen=True, slots=True)
class LinkOccurrence:
    """A link destination and the exact bytes that contain it."""

    destination: str
    """Destination text, including any fragment or query suffix."""

    destination_span: tuple[int, int]
    """Half-open source span covering only the destination text."""

    style: LinkStyle
    """Markdown form that carries the destination."""

    kind: LinkKind
    """Whether the occurrence is a link or an image."""

    fragment: str | None
    """Text after the first `#`, or none."""

    title: str | None
    """Optional title text without its delimiters."""

    raw: str
    """Exact source form of the occurrence."""

    text: str | None = None
    """Rendered link text, when the source form provides one."""

    labels: tuple[str, ...] = ()
    """Normalized reference labels that use this definition."""

    definition: bool = False
    """Whether this occurrence is a reference definition."""

    def __post_init__(self) -> None:
        """Require a valid span and consistent reference metadata."""
        start, end = self.destination_span
        if start < 0 or end < start:
            msg = "a link destination span must be a non-negative half-open range"
            raise ValueError(msg)
        if self.definition and self.style is not LinkStyle.REFERENCE:
            msg = "a definition occurrence must use the reference style"
            raise ValueError(msg)

    @property
    def is_managed(self) -> bool:
        """Return whether Cartapacio may rewrite this occurrence."""
        return self.style is not LinkStyle.HTML

    def splice(self, document: str, replacement: str) -> str:
        """Replace only the destination bytes in a document."""
        start, end = self.destination_span
        return f"{document[:start]}{replacement}{document[end:]}"


class MarkdownLinkScanner(Protocol):
    """Find link destinations in Markdown source."""

    def scan(self, document: str) -> tuple[LinkOccurrence, ...]:
        """Return occurrences ordered by source position."""
        ...  # pragma: no cover
