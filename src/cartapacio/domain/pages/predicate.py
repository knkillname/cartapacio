# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Classify vault files as pages or ignored files."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum

from cartapacio.domain.pages.header import (
    HeaderProblem,
    PageHeader,
    PageHeaderError,
)
from cartapacio.domain.pages.slug import Slug


class PathProblem(StrEnum):
    """Reasons a path cannot identify a Cartapacio page."""

    NOT_MARKDOWN = "not-markdown"
    INVALID_SLUG = "invalid-slug"


class PageStatus(StrEnum):
    """Classification of a vault file."""

    PAGE = "page"
    UNSUPPORTED = "unsupported"
    IGNORED = "ignored"


@dataclass(frozen=True, slots=True)
class PageVerdict:
    """The result of classifying a vault-relative path and document."""

    status: PageStatus
    """Classification outcome."""

    slug: Slug | None = None
    """Page slug when the path is valid."""

    header: PageHeader | None = None
    """Parsed header when the document is valid."""

    problem: HeaderProblem | PathProblem | None = None
    """Reason the file is not a supported page."""

    def __post_init__(self) -> None:
        """Check that the verdict carries the data its status requires."""
        if self.status is PageStatus.IGNORED:
            if self.problem is None:
                msg = "an ignored verdict requires a problem"
                raise ValueError(msg)
            return
        if self.slug is None or self.header is None:
            msg = "a page verdict requires a slug and a header"
            raise ValueError(msg)
        if self.problem is not None:
            msg = "a page verdict must not carry a problem"
            raise ValueError(msg)
        if (self.status is PageStatus.PAGE) != self.header.is_supported:
            msg = "the verdict status must match the header schema support"
            raise ValueError(msg)

    @property
    def is_page(self) -> bool:
        """Return whether the file is a page, supported or not."""
        return self.status is not PageStatus.IGNORED

    @property
    def is_supported(self) -> bool:
        """Return whether the file is a page this application can edit."""
        return self.status is PageStatus.PAGE


class PagePredicate:
    """Decide whether a vault-relative path and document form a page."""

    @staticmethod
    def evaluate(relative_path: str, document: str) -> PageVerdict:
        """Classify a path and document without touching the filesystem."""
        if not relative_path.endswith(".md"):
            return PageVerdict(
                status=PageStatus.IGNORED,
                problem=PathProblem.NOT_MARKDOWN,
            )

        try:
            slug = Slug.from_page_path(relative_path)
        except ValueError:
            return PageVerdict(
                status=PageStatus.IGNORED,
                problem=PathProblem.INVALID_SLUG,
            )

        try:
            header = PageHeader.parse(document)
        except PageHeaderError as error:
            return PageVerdict(
                status=PageStatus.IGNORED,
                slug=slug,
                problem=error.problem,
            )

        status = PageStatus.PAGE if header.is_supported else PageStatus.UNSUPPORTED
        return PageVerdict(status=status, slug=slug, header=header)
