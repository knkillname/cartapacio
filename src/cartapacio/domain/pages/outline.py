# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Summarize a page body for the read-only Page Information surface."""

from __future__ import annotations

import re
from dataclasses import dataclass

_FENCE = re.compile(r"^\s{0,3}(?P<marker>`{3,}|~{3,})")
_HEADING = re.compile(r"^\s{0,3}(?P<marks>#{1,6})\s+(?P<text>.+?)\s*$")
_WORD = re.compile(r"\w+", re.UNICODE)
_INLINE = re.compile(r"[*_`~]+")


@dataclass(frozen=True, slots=True)
class HeadingSummary:
    """One ATX heading in a page body."""

    level: int
    """Heading level from 1 to 6."""

    text: str
    """Plain heading text without inline markers."""


@dataclass(frozen=True, slots=True)
class PageOutline:
    """Title, headings, and word count derived from a page body."""

    title: str
    """First level-one heading, first heading, or the fallback name."""

    headings: tuple[HeadingSummary, ...] = ()
    """Headings in source order."""

    word_count: int = 0
    """Words outside fenced code blocks."""

    @classmethod
    def from_body(cls, body: str, fallback_title: str) -> PageOutline:
        """Scan a body once for headings and words."""
        headings: list[HeadingSummary] = []
        word_count = 0
        fence: str | None = None
        for line in body.splitlines():
            marker = _FENCE.match(line)
            if fence is None and marker is not None:
                fence = marker.group("marker")
                continue
            if fence is not None:
                if marker is not None and cls._closes(marker.group("marker"), fence):
                    fence = None
                continue
            word_count += len(_WORD.findall(line))
            heading = _HEADING.match(line)
            if heading is not None:
                headings.append(
                    HeadingSummary(
                        level=len(heading.group("marks")),
                        text=cls._plain(heading.group("text")),
                    ),
                )
        title = cls._title(headings) or fallback_title
        return cls(title=title, headings=tuple(headings), word_count=word_count)

    @staticmethod
    def _closes(marker: str, fence: str) -> bool:
        """Return whether a fence marker closes the open fence."""
        return marker[0] == fence[0] and len(marker) >= len(fence)

    @staticmethod
    def _title(headings: list[HeadingSummary]) -> str:
        """Return the first level-one heading, else the first heading."""
        for heading in headings:
            if heading.level == 1:
                return heading.text
        return headings[0].text if headings else ""

    @staticmethod
    def _plain(text: str) -> str:
        """Strip common inline Markdown markers from heading text."""
        return _INLINE.sub("", text).strip().rstrip("#").strip()
