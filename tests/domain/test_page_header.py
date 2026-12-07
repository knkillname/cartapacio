# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for the Cartapacio page header contract."""

import datetime

import pytest

import cartapacio.domain.pages.header
from cartapacio.domain.pages.header import HeaderProblem, PageHeader, PageHeaderError

pytestmark = pytest.mark.domain


class Header:
    """Build front-matter documents and inspect their rejection reason."""

    CREATED = '"2026-01-01T00:00:00Z"'

    @staticmethod
    def block(*lines: str) -> str:
        """Return a front-matter block from the given YAML lines."""
        return "---\n" + "".join(f"{line}\n" for line in lines) + "---\n"

    @classmethod
    def valid(
        cls,
        *extra: str,
        content_type: str = cartapacio.domain.pages.header.CONTENT_TYPE,
        schema_version: str = "1",
        created: str = CREATED,
    ) -> str:
        """Return a complete header with optional extra lines."""
        return cls.block(
            f"content-type: {content_type}",
            f"schema-version: {schema_version}",
            f"created: {created}",
            *extra,
        )

    @staticmethod
    def problem(document: str) -> HeaderProblem:
        """Return the typed problem raised while parsing a document."""
        with pytest.raises(PageHeaderError) as captured:
            PageHeader.parse(document)
        return captured.value.problem


class TestHeaderExtraction:
    """The parser reads exactly the first front-matter block."""

    def test_parses_the_header_block(self) -> None:
        """A valid document yields its fields and exact raw block."""
        block = Header.valid()
        header = PageHeader.parse(block + "\n# Page\n")
        assert header.content_type == cartapacio.domain.pages.header.CONTENT_TYPE
        assert header.schema_version == 1
        assert header.created == datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC)
        assert header.raw == block

    def test_ignores_later_fences(self) -> None:
        """A horizontal rule in the body does not extend the header."""
        block = Header.valid()
        header = PageHeader.parse(block + "\n---\n\nBody\n")
        assert header.raw == block

    def test_rejects_a_missing_opening_fence(self) -> None:
        """A document without front matter has no header."""
        assert Header.problem("# Page\n\nBody\n") is HeaderProblem.MISSING_HEADER

    def test_rejects_a_missing_closing_fence(self) -> None:
        """An unterminated front-matter block is malformed."""
        document = "---\ncontent-type: text/plain\n"
        assert Header.problem(document) is HeaderProblem.MALFORMED_HEADER

    def test_rejects_an_oversized_header(self) -> None:
        """A block over the byte limit is rejected before YAML loading."""
        document = Header.block("custom: " + "a" * cartapacio.domain.pages.header.MAX_HEADER_BYTES)
        assert Header.problem(document) is HeaderProblem.HEADER_TOO_LARGE


class TestHeaderFields:
    """Required fields are present, typed, and supported."""

    def test_reports_version_support(self) -> None:
        """Schema version 1 is supported and version 2 is newer."""
        assert PageHeader.parse(Header.valid()).is_supported
        assert not PageHeader.parse(Header.valid(schema_version="2")).is_supported

    def test_accepts_an_unquoted_yaml_timestamp(self) -> None:
        """A native YAML timestamp is accepted when it has a timezone."""
        header = PageHeader.parse(Header.valid(created="2026-01-01T00:00:00Z"))
        assert header.created.tzinfo is not None

    def test_rejects_a_wrong_content_type(self) -> None:
        """The content type must match the Cartapacio MIME exactly."""
        document = Header.valid(content_type="text/markdown")
        assert Header.problem(document) is HeaderProblem.WRONG_CONTENT_TYPE

    def test_rejects_a_missing_content_type(self) -> None:
        """The content type is required."""
        document = Header.block(
            "schema-version: 1",
            f"created: {Header.CREATED}",
        )
        assert Header.problem(document) is HeaderProblem.MISSING_FIELD

    def test_rejects_a_missing_schema_version(self) -> None:
        """The schema version is required."""
        document = Header.block(
            f"content-type: {cartapacio.domain.pages.header.CONTENT_TYPE}",
            f"created: {Header.CREATED}",
        )
        assert Header.problem(document) is HeaderProblem.MISSING_FIELD

    @pytest.mark.parametrize("schema_version", ["0", "true", '"1"', "1.5"])
    def test_rejects_an_invalid_schema_version(self, schema_version: str) -> None:
        """The schema version must be an integer of at least 1."""
        document = Header.valid(schema_version=schema_version)
        assert Header.problem(document) is HeaderProblem.INVALID_FIELD

    def test_rejects_a_missing_created_timestamp(self) -> None:
        """The created timestamp is required."""
        document = Header.block(
            f"content-type: {cartapacio.domain.pages.header.CONTENT_TYPE}",
            "schema-version: 1",
        )
        assert Header.problem(document) is HeaderProblem.MISSING_FIELD

    @pytest.mark.parametrize(
        "created",
        [
            '"2026-01-01T00:00:00"',
            "2026-01-01T00:00:00",
            '"not-a-date"',
            "2026",
        ],
    )
    def test_rejects_an_unsuitable_created_timestamp(self, created: str) -> None:
        """The timestamp must be ISO 8601 and timezone-aware."""
        document = Header.valid(created=created)
        assert Header.problem(document) is HeaderProblem.INVALID_FIELD


class TestHeaderSafety:
    """YAML loading is safe, bounded, and preserves unknown content."""

    def test_rejects_malformed_yaml(self) -> None:
        """A broken flow sequence is a malformed header."""
        document = Header.block(
            f"content-type: {cartapacio.domain.pages.header.CONTENT_TYPE}",
            "schema-version: [1",
            f"created: {Header.CREATED}",
        )
        assert Header.problem(document) is HeaderProblem.MALFORMED_HEADER

    def test_rejects_unsafe_yaml_tags(self) -> None:
        """Safe loading refuses arbitrary object construction."""
        document = Header.valid("evil: !!python/object:os.system {}")
        assert Header.problem(document) is HeaderProblem.MALFORMED_HEADER

    def test_rejects_a_non_mapping_header(self) -> None:
        """A YAML sequence is not a header mapping."""
        assert Header.problem(Header.block("- one", "- two")) is HeaderProblem.MALFORMED_HEADER

    def test_rejects_an_empty_header(self) -> None:
        """An empty block is missing every required field."""
        assert Header.problem(Header.block()) is HeaderProblem.MISSING_FIELD

    def test_preserves_unknown_keys_and_comments(self) -> None:
        """Unknown keys and comments stay in the raw block."""
        document = Header.valid("# note", "custom-key: value")
        header = PageHeader.parse(document)
        assert "# note" in header.raw
        assert "custom-key: value" in header.raw
