# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Represent, create, and serialize Cartapacio page documents."""

from __future__ import annotations

import dataclasses
import datetime
import typing
from dataclasses import dataclass

import cartapacio.domain.pages.header
from cartapacio.domain.pages.header import HeaderProblem, PageHeader
from cartapacio.domain.pages.predicate import PagePredicate, PathProblem
from cartapacio.domain.pages.slug import PageName, Slug


class PageDocumentError(ValueError):
    """A document or path cannot form a Cartapacio page."""

    def __init__(self, problem: HeaderProblem | PathProblem, message: str) -> None:
        """Store the machine-readable problem and the human-readable message."""
        super().__init__(message)
        self.problem = problem


@dataclass(frozen=True, slots=True)
class Page:
    """A page with its identity, validated header, and untouched body."""

    slug: Slug
    """Vault-relative page slug without the extension."""

    header: PageHeader
    """Validated page header, including the exact raw front-matter block."""

    body: str
    """Text that follows the closing front-matter fence, preserved exactly."""

    @property
    def is_supported(self) -> bool:
        """Return whether this application understands the page schema."""
        return self.header.is_supported

    def to_document(self) -> str:
        """Serialize the page by combining its raw header and untouched body."""
        return f"{self.header.raw}{self.body}"

    def rename_display(self, name: PageName) -> typing.Self:
        """Replace the first ATX H1 in the body with a new display name."""
        lines = self.body.splitlines(keepends=True)
        for index, line in enumerate(lines):
            if line.startswith("# "):
                content = line.rstrip("\r\n")
                ending = line[len(content) :]
                lines[index] = f"# {name}{ending}"
                break
        return dataclasses.replace(self, body="".join(lines))

    @classmethod
    def from_document(cls, relative_path: str, document: str) -> typing.Self:
        """Build a page through the page predicate or raise a typed rejection."""
        verdict = PagePredicate.evaluate(relative_path, document)
        if verdict.problem is not None:
            msg = f"{relative_path!r} is not a Cartapacio page: {verdict.problem.value}"
            raise PageDocumentError(verdict.problem, msg)
        header = typing.cast(PageHeader, verdict.header)  # noqa: TC006
        return cls(
            slug=typing.cast(Slug, verdict.slug),  # noqa: TC006
            header=header,
            body=document[len(header.raw) :],
        )

    @classmethod
    def create(cls, slug: Slug, created: datetime.datetime) -> typing.Self:
        """Create a page with the contract header and an H1 for its display name."""
        if created.tzinfo is None:
            msg = "page creation timestamp must include a timezone"
            raise ValueError(msg)
        created_text = created.astimezone(datetime.UTC).isoformat().replace("+00:00", "Z")
        template = (
            "---\n"
            f"content-type: {cartapacio.domain.pages.header.CONTENT_TYPE}\n"
            f"schema-version: {cartapacio.domain.pages.header.SUPPORTED_SCHEMA_VERSION}\n"
            f'created: "{created_text}"\n'
            "---\n"
            "\n"
            f"# {slug.display_name}\n"
            "\n"
        )
        return cls.from_document(f"{slug}.md", template)
