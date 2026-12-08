# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for optional page metadata and its diagnostics."""

import dataclasses

import pytest

from cartapacio.domain.pages.header import HeaderProblem, PageHeader, PageHeaderError
from cartapacio.domain.pages.metadata import (
    FIELDS,
    MetadataField,
    MetadataKind,
    MetadataParser,
    PageMetadata,
)
from cartapacio.domain.pages.page import Page

pytestmark = pytest.mark.domain


class Documents:
    """Build page headers with optional metadata lines."""

    CREATED = '"2026-01-01T00:00:00Z"'

    @staticmethod
    def document(*extra: str) -> str:
        """Return a complete page document with the given metadata lines."""
        lines = [
            "---",
            "content-type: text/vnd.cartapacio.page+markdown",
            "schema-version: 1",
            f"created: {Documents.CREATED}",
            *extra,
            "---",
            "",
            "# Page",
            "",
        ]
        return "\n".join(lines)


class TestRegistry:
    """The registry names every supported field."""

    def test_registry_matches_metadata_fields(self) -> None:
        """Every registered field exists on the value object."""
        names = {field.name for field in FIELDS}
        assert names == {field.name for field in dataclasses.fields(PageMetadata)}

    def test_registry_declares_value_shapes(self) -> None:
        """List and boolean fields use the intended kinds."""
        kinds = {field.name: field.kind for field in FIELDS}
        assert kinds["description"] is MetadataKind.STRING
        assert kinds["categories"] is MetadataKind.STRING_LIST
        assert kinds["tags"] is MetadataKind.STRING_LIST
        assert kinds["aliases"] is MetadataKind.STRING_LIST
        assert kinds["toc"] is MetadataKind.BOOLEAN
        assert kinds["redirect"] is MetadataKind.STRING


class TestValidMetadata:
    """Valid values are exposed without diagnostics."""

    @pytest.mark.parametrize("field", FIELDS, ids=lambda item: item.name)
    def test_every_registered_field_is_parsed(self, field: MetadataField) -> None:
        """Adding a registry entry cannot silently skip the parser."""
        samples = {
            MetadataKind.STRING: "sample value",
            MetadataKind.STRING_LIST: "[one, two]",
            MetadataKind.BOOLEAN: "true",
        }
        name = field.name
        header = PageHeader.parse(Documents.document(f"{name}: {samples[field.kind]}"))
        value = getattr(header.metadata, name)
        assert value not in (None, ())
        assert header.metadata_diagnostics == ()

    def test_reads_every_field(self) -> None:
        """A fully populated header exposes each value."""
        header = PageHeader.parse(
            Documents.document(
                "description: A short summary",
                "categories: [Guides, How To]",
                "tags:",
                "  - python",
                "  - gtk",
                "aliases: [Start, Home]",
                "toc: true",
                "redirect: Guides/Index.md",
            ),
        )
        metadata = header.metadata
        assert metadata.description == "A short summary"
        assert metadata.categories == ("Guides", "How To")
        assert metadata.tags == ("python", "gtk")
        assert metadata.aliases == ("Start", "Home")
        assert metadata.toc is True
        assert metadata.redirect == "Guides/Index.md"
        assert header.toc is True
        assert header.metadata_diagnostics == ()

    def test_missing_metadata_uses_absent_defaults(self) -> None:
        """A page without optional metadata behaves as before."""
        header = PageHeader.parse(Documents.document())
        assert header.metadata == PageMetadata()
        assert header.metadata_diagnostics == ()
        assert header.toc is None

    def test_scalar_list_becomes_one_item(self) -> None:
        """A single string list field becomes a one-item tuple."""
        header = PageHeader.parse(Documents.document("categories: Guides"))
        assert header.metadata.categories == ("Guides",)

    def test_list_values_are_deduplicated_case_insensitively(self) -> None:
        """The first spelling wins for duplicate list values."""
        header = PageHeader.parse(
            Documents.document("tags: [Python, python, PYTHON, Gtk]"),
        )
        assert header.metadata.tags == ("Python", "Gtk")

    def test_search_text_includes_metadata_words(self) -> None:
        """Metadata words are available for the search document."""
        header = PageHeader.parse(
            Documents.document(
                "description: Quantum notes",
                "categories: [Physics]",
                "tags: [Entanglement]",
                "aliases: [Quanta]",
            ),
        )
        text = header.metadata.search_text
        for word in ("Quantum", "Physics", "Entanglement", "Quanta"):
            assert word in text


class TestInvalidMetadata:
    """Invalid optional values are ignored and reported."""

    def test_non_string_description_is_reported(self) -> None:
        """A numeric description is absent with one diagnostic."""
        header = PageHeader.parse(Documents.document("description: 42"))
        assert header.metadata.description is None
        assert [item.field for item in header.metadata_diagnostics] == ["description"]

    def test_empty_string_is_reported(self) -> None:
        """An empty string does not satisfy a string field."""
        header = PageHeader.parse(Documents.document('description: "   "'))
        assert header.metadata.description is None
        assert [item.field for item in header.metadata_diagnostics] == ["description"]

    def test_mixed_list_keeps_valid_entries(self) -> None:
        """Invalid list entries are dropped while valid ones survive."""
        header = PageHeader.parse(Documents.document("tags: [python, 7, '']"))
        assert header.metadata.tags == ("python",)
        assert [item.field for item in header.metadata_diagnostics] == ["tags"]

    def test_non_list_value_is_reported(self) -> None:
        """A mapping cannot satisfy a list field."""
        header = PageHeader.parse(Documents.document("categories: {name: Guides}"))
        assert header.metadata.categories == ()
        assert [item.field for item in header.metadata_diagnostics] == ["categories"]

    def test_non_boolean_toc_is_reported(self) -> None:
        """`toc` accepts only booleans."""
        header = PageHeader.parse(Documents.document('toc: "yes"'))
        assert header.metadata.toc is None
        assert header.toc is None
        assert [item.field for item in header.metadata_diagnostics] == ["toc"]

    def test_diagnostics_are_non_fatal(self) -> None:
        """Invalid metadata never rejects the page."""
        header = PageHeader.parse(
            Documents.document("description: 42", "toc: nope"),
        )
        assert header.is_supported
        assert {item.field for item in header.metadata_diagnostics} == {"description", "toc"}


class TestSourcePreservation:
    """Optional metadata never rewrites the document."""

    def test_unknown_keys_survive_the_round_trip(self) -> None:
        """Unknown keys stay in the exact raw header without diagnostics."""
        document = Documents.document("custom: value", "description: Kept")
        page = Page.from_document("Page.md", document)
        assert "custom: value" in page.header.raw
        assert page.header.metadata.description == "Kept"
        assert page.header.metadata_diagnostics == ()
        assert page.to_document() == document

    def test_required_fields_still_reject(self) -> None:
        """Optional metadata does not relax the required contract."""
        document = Documents.document("description: Fine").replace(
            'created: "2026-01-01T00:00:00Z"\n',
            "",
        )
        with pytest.raises(PageHeaderError) as captured:
            PageHeader.parse(document)
        assert captured.value.problem is HeaderProblem.MISSING_FIELD


class TestParserDirectly:
    """The parser is usable without a full header."""

    def test_unknown_mapping_keys_are_ignored(self) -> None:
        """Keys outside the registry do not produce diagnostics."""
        parsed = MetadataParser().parse({"custom": "value", "tags": ["a"]})
        assert parsed.metadata.tags == ("a",)
        assert parsed.diagnostics == ()
