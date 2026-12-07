# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for supported and newer page schemas."""

from cartapacio.domain.pages.header import (
    SUPPORTED_SCHEMA_VERSION,
    PageHeader,
)
from cartapacio.domain.pages.page import Page

HEADER = (
    "---\n"
    "content-type: text/vnd.cartapacio.page+markdown\n"
    "schema-version: {version}\n"
    'created: "2026-01-01T00:00:00Z"\n'
    "---\n\n"
)


class TestSchemaVersions:
    """Supported schemas stay editable; newer schemas stay readable."""

    def test_supported_schema_is_editable(self) -> None:
        """The current schema version is supported."""
        document = HEADER.format(version=SUPPORTED_SCHEMA_VERSION) + "# Home\n"
        page = Page.from_document("Home.md", document)
        assert page.is_supported
        assert page.to_document() == document

    def test_newer_schema_is_readable_but_unsupported(self) -> None:
        """A newer schema parses and preserves the document unchanged."""
        document = HEADER.format(version=SUPPORTED_SCHEMA_VERSION + 1) + "# Future\n\nBody.\n"
        page = Page.from_document("Future.md", document)
        assert not page.is_supported
        assert page.body == "\n# Future\n\nBody.\n"
        assert page.to_document() == document

    def test_header_reports_supported_state(self) -> None:
        """The header exposes the schema decision."""
        document = HEADER.format(version=SUPPORTED_SCHEMA_VERSION + 5) + "# Future\n"
        header = PageHeader.parse(document)
        assert header.schema_version == SUPPORTED_SCHEMA_VERSION + 5
        assert not header.is_supported
