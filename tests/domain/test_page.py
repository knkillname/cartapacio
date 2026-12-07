# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for the Cartapacio page document model."""

import dataclasses
import datetime

import pytest

import cartapacio.domain.pages.header
from cartapacio.domain.pages.header import HeaderProblem
from cartapacio.domain.pages.page import Page, PageDocumentError
from cartapacio.domain.pages.predicate import PathProblem
from cartapacio.domain.pages.slug import PageName, Slug

pytestmark = pytest.mark.domain


class Document:
    """Build page documents with the contract header."""

    CREATED = '"2026-01-01T00:00:00Z"'

    @classmethod
    def header(
        cls,
        *extra: str,
        schema_version: str = "1",
        created: str | None = None,
        newline: str = "\n",
    ) -> str:
        """Return a complete front-matter block with optional extra lines."""
        if created is None:
            created = cls.CREATED
        lines = [
            "---",
            f"content-type: {cartapacio.domain.pages.header.CONTENT_TYPE}",
            f"schema-version: {schema_version}",
            f"created: {created}",
            *extra,
            "---",
        ]
        return newline.join(lines) + newline


class TestPageReading:
    """Pages are read through the predicate and split after the header."""

    def test_reads_a_supported_page(self) -> None:
        """A valid document yields its slug, header, body, and support state."""
        header = Document.header()
        document = header + "\n# Notes\n\nBody\n"
        page = Page.from_document("Projects/Notes.md", document)
        assert page.slug == Slug("Projects/Notes")
        assert page.header.raw == header
        assert page.body == "\n# Notes\n\nBody\n"
        assert page.is_supported
        assert page.to_document() == document

    def test_treats_the_h1_as_body_content(self) -> None:
        """A differing H1 does not change page identity."""
        document = Document.header() + "\n# Different Title\n\n"
        page = Page.from_document("Notes.md", document)
        assert str(page.slug.display_name) == "Notes"
        assert "# Different Title" in page.body

    def test_retains_an_unsupported_page(self) -> None:
        """A newer schema is represented but reports itself unsupported."""
        document = Document.header(schema_version="2") + "\n# Notes\n\n"
        page = Page.from_document("Notes.md", document)
        assert page.header.schema_version == 2
        assert not page.is_supported

    @pytest.mark.parametrize(
        ("path", "document", "problem"),
        [
            ("Notes.md", "# No front matter\n", HeaderProblem.MISSING_HEADER),
            ("My Page.md", Document.header() + "\n# Notes\n", PathProblem.INVALID_SLUG),
            ("w/diagram.png", Document.header() + "\n", PathProblem.NOT_MARKDOWN),
        ],
    )
    def test_rejects_ignored_documents(
        self,
        path: str,
        document: str,
        problem: HeaderProblem | PathProblem,
    ) -> None:
        """Ignored inputs raise the predicate's typed reason."""
        with pytest.raises(PageDocumentError) as captured:
            Page.from_document(path, document)
        assert captured.value.problem is problem


class TestPageSerialization:
    """Serialization preserves the header and body exactly."""

    def test_preserves_comments_and_unknown_keys(self) -> None:
        """Comments and unknown keys survive an unchanged round trip."""
        header = Document.header("# note", "custom-key: value")
        document = header + "\n# Notes\n\nBody\n"
        assert Page.from_document("Notes.md", document).to_document() == document

    def test_preserves_crlf_line_endings(self) -> None:
        """CRLF line endings are not translated during serialization."""
        header = Document.header(newline="\r\n")
        document = header + "\r\n# Notes\r\n\r\nBody\r\n"
        assert Page.from_document("Notes.md", document).to_document() == document

    def test_preserves_a_body_without_a_trailing_newline(self) -> None:
        """The body is not given a newline the source did not have."""
        document = Document.header() + "\n# Notes"
        assert Page.from_document("Notes.md", document).to_document() == document


class TestPageDisplayRename:
    """Renaming the display updates only the first H1."""

    def test_replaces_the_first_h1(self) -> None:
        """The H1 text changes while the rest of the body is preserved."""
        page = Page.create(Slug("Notes"), datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC))
        renamed = page.rename_display(PageName("Ideas"))
        assert "# Ideas\n" in renamed.body
        assert "# Notes\n" not in renamed.body

    def test_leaves_a_body_without_an_h1(self) -> None:
        """A body without an H1 is unchanged."""
        page = Page.create(Slug("Notes"), datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC))
        without_h1 = dataclasses.replace(page, body="Just text\n")
        assert without_h1.rename_display(PageName("Ideas")).body == "Just text\n"


class TestPageCreation:
    """Creation writes the exact contract template and H1."""

    CREATED = datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC)

    def test_creates_a_top_level_page(self) -> None:
        """A new page has the contract header, H1, and trailing blank line."""
        page = Page.create(Slug("Roadmap"), self.CREATED)
        expected = (
            "---\n"
            f"content-type: {cartapacio.domain.pages.header.CONTENT_TYPE}\n"
            "schema-version: 1\n"
            'created: "2026-01-01T00:00:00Z"\n'
            "---\n"
            "\n"
            "# Roadmap\n"
            "\n"
        )
        assert page.to_document() == expected
        assert page.body == "\n# Roadmap\n\n"
        assert page.slug == Slug("Roadmap")
        assert page.is_supported

    def test_creates_a_nested_page_with_a_leaf_h1(self) -> None:
        """The H1 uses the leaf name while the slug keeps the section path."""
        page = Page.create(Slug("Projects/Notes"), self.CREATED)
        assert page.slug == Slug("Projects/Notes")
        assert page.to_document().endswith("\n# Notes\n\n")

    def test_converts_the_creation_timestamp_to_utc(self) -> None:
        """A non-UTC timestamp is written as the same instant in UTC."""
        zone = datetime.timezone(datetime.timedelta(hours=2))
        page = Page.create(Slug("Roadmap"), datetime.datetime(2026, 1, 1, 2, tzinfo=zone))
        assert 'created: "2026-01-01T00:00:00Z"' in page.to_document()

    def test_rejects_a_naive_creation_timestamp(self) -> None:
        """A timestamp without a timezone cannot create a page."""
        naive = datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC).replace(tzinfo=None)
        with pytest.raises(ValueError, match="timezone"):
            Page.create(Slug("Roadmap"), naive)
