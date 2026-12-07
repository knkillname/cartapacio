# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for page classification."""

import pytest

import cartapacio.domain.pages.header
from cartapacio.domain.pages.header import HeaderProblem, PageHeader
from cartapacio.domain.pages.predicate import (
    PagePredicate,
    PageStatus,
    PageVerdict,
    PathProblem,
)
from cartapacio.domain.pages.slug import Slug

pytestmark = pytest.mark.domain


class Document:
    """Build documents that exercise page classification."""

    CREATED = '"2026-01-01T00:00:00Z"'

    @staticmethod
    def block(*lines: str) -> str:
        """Return a front-matter block from the given YAML lines."""
        return "---\n" + "".join(f"{line}\n" for line in lines) + "---\n"

    @classmethod
    def valid(cls, schema_version: str = "1") -> str:
        """Return a complete page document."""
        block = cls.block(
            f"content-type: {cartapacio.domain.pages.header.CONTENT_TYPE}",
            f"schema-version: {schema_version}",
            f"created: {cls.CREATED}",
        )
        return block + "\n# Page\n"


class TestPageVerdicts:
    """The predicate distinguishes supported, newer, and ignored files."""

    def test_accepts_a_nested_page(self) -> None:
        """A valid nested document is a supported page."""
        verdict = PagePredicate.evaluate("Projects/Design/Notes.md", Document.valid())
        assert verdict.status is PageStatus.PAGE
        assert verdict.slug == Slug("Projects/Design/Notes")
        assert verdict.header is not None
        assert verdict.problem is None
        assert verdict.is_page
        assert verdict.is_supported

    def test_accepts_a_newer_page_as_unsupported(self) -> None:
        """A newer schema is still a page but not editable by this version."""
        verdict = PagePredicate.evaluate("Notes.md", Document.valid(schema_version="2"))
        assert verdict.status is PageStatus.UNSUPPORTED
        assert verdict.is_page
        assert not verdict.is_supported
        assert verdict.problem is None

    def test_rejects_an_invalid_slug(self) -> None:
        """A valid header does not rescue an invalid path."""
        verdict = PagePredicate.evaluate("My Page.md", Document.valid())
        assert verdict.status is PageStatus.IGNORED
        assert verdict.problem is PathProblem.INVALID_SLUG
        assert not verdict.is_page
        assert not verdict.is_supported

    def test_rejects_a_non_markdown_file(self) -> None:
        """Attachments are not pages."""
        verdict = PagePredicate.evaluate("w/diagram.png", Document.valid())
        assert verdict.status is PageStatus.IGNORED
        assert verdict.problem is PathProblem.NOT_MARKDOWN

    @pytest.mark.parametrize(
        ("document", "problem"),
        [
            ("# No Header\n", HeaderProblem.MISSING_HEADER),
            (
                Document.block(
                    f"content-type: {cartapacio.domain.pages.header.CONTENT_TYPE}",
                    "schema-version: [1",
                    f"created: {Document.CREATED}",
                ),
                HeaderProblem.MALFORMED_HEADER,
            ),
            (
                Document.block(
                    "content-type: text/markdown",
                    "schema-version: 1",
                    f"created: {Document.CREATED}",
                ),
                HeaderProblem.WRONG_CONTENT_TYPE,
            ),
            (
                Document.block(f"content-type: {cartapacio.domain.pages.header.CONTENT_TYPE}"),
                HeaderProblem.MISSING_FIELD,
            ),
            (
                Document.block("custom: " + "a" * cartapacio.domain.pages.header.MAX_HEADER_BYTES),
                HeaderProblem.HEADER_TOO_LARGE,
            ),
        ],
    )
    def test_preserves_header_problems(
        self,
        document: str,
        problem: HeaderProblem,
    ) -> None:
        """A valid slug does not change why a header was rejected."""
        verdict = PagePredicate.evaluate("Notes.md", document)
        assert verdict.status is PageStatus.IGNORED
        assert verdict.slug == Slug("Notes")
        assert verdict.problem is problem


class TestVerdictInvariants:
    """A verdict never carries data that contradicts its status."""

    def test_ignored_requires_a_problem(self) -> None:
        """An ignored file must explain why."""
        with pytest.raises(ValueError, match="ignored verdict"):
            PageVerdict(status=PageStatus.IGNORED)

    def test_page_requires_a_slug_and_header(self) -> None:
        """A page verdict must carry parsed identity."""
        with pytest.raises(ValueError, match="slug and a header"):
            PageVerdict(status=PageStatus.PAGE)

    def test_page_rejects_a_problem(self) -> None:
        """A page verdict must not look like a rejection."""
        header = PageHeader.parse(Document.valid())
        with pytest.raises(ValueError, match="must not carry"):
            PageVerdict(
                status=PageStatus.PAGE,
                slug=Slug("Notes"),
                header=header,
                problem=PathProblem.INVALID_SLUG,
            )

    def test_status_must_match_header_support(self) -> None:
        """A page cannot claim support that the header lacks, or the reverse."""
        supported = PageHeader.parse(Document.valid())
        newer = PageHeader.parse(Document.valid(schema_version="2"))
        with pytest.raises(ValueError, match="match the header"):
            PageVerdict(status=PageStatus.PAGE, slug=Slug("Notes"), header=newer)
        with pytest.raises(ValueError, match="match the header"):
            PageVerdict(
                status=PageStatus.UNSUPPORTED,
                slug=Slug("Notes"),
                header=supported,
            )
