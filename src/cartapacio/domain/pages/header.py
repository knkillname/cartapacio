# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Parse and validate the Cartapacio page front-matter contract."""

from __future__ import annotations

import datetime
from dataclasses import dataclass, field
from enum import StrEnum

import yaml

from cartapacio.domain.pages.metadata import (
    MetadataDiagnostic,
    MetadataParser,
    PageMetadata,
)

CONTENT_TYPE = "text/vnd.cartapacio.page+markdown"
"""Content type required in a Cartapacio page header."""

SUPPORTED_SCHEMA_VERSION = 1
"""Newest page schema version this application understands."""

MAX_HEADER_BYTES = 64 * 1024
"""Maximum size of a front-matter block in UTF-8 bytes."""

FENCE = "---"
"""Delimiter used by the first YAML front-matter block."""


class HeaderProblem(StrEnum):
    """Reasons a document does not carry a valid page header."""

    MISSING_HEADER = "missing-header"
    MALFORMED_HEADER = "malformed-header"
    HEADER_TOO_LARGE = "header-too-large"
    WRONG_CONTENT_TYPE = "wrong-content-type"
    MISSING_FIELD = "missing-field"
    INVALID_FIELD = "invalid-field"


class PageHeaderError(ValueError):
    """A document header failed validation for a specific reason."""

    def __init__(self, problem: HeaderProblem, message: str) -> None:
        """Store the machine-readable problem and the human-readable message."""
        super().__init__(message)
        self.problem = problem


@dataclass(frozen=True, slots=True)
class PageHeader:
    """A validated Cartapacio page header."""

    content_type: str
    """Declared content type."""

    schema_version: int
    """Declared page schema version."""

    created: datetime.datetime
    """Timezone-aware creation timestamp."""

    raw: str
    """Exact front-matter block, including both fences and original line endings."""

    toc: bool | None = None
    """Whether the page opts into a generated table of contents."""

    metadata: PageMetadata = field(default_factory=PageMetadata)
    """Validated optional metadata from the same front-matter block."""

    metadata_diagnostics: tuple[MetadataDiagnostic, ...] = ()
    """Non-fatal problems with optional metadata."""

    @property
    def is_supported(self) -> bool:
        """Return whether this application understands the schema version."""
        return self.schema_version <= SUPPORTED_SCHEMA_VERSION

    @classmethod
    def parse(cls, document: str) -> PageHeader:
        """Parse and validate the first front-matter block of a document."""
        raw, yaml_text = cls._extract(document)
        data = cls._load_mapping(yaml_text)

        content_type = data.get("content-type")
        if "content-type" not in data:
            msg = "front matter is missing required field 'content-type'"
            raise PageHeaderError(HeaderProblem.MISSING_FIELD, msg)
        if content_type != CONTENT_TYPE:
            msg = f"front matter content type must be {CONTENT_TYPE!r}"
            raise PageHeaderError(HeaderProblem.WRONG_CONTENT_TYPE, msg)

        schema_version = data.get("schema-version")
        if "schema-version" not in data:
            msg = "front matter is missing required field 'schema-version'"
            raise PageHeaderError(HeaderProblem.MISSING_FIELD, msg)
        if not isinstance(schema_version, int) or isinstance(schema_version, bool) or schema_version < 1:
            msg = "front matter 'schema-version' must be an integer of at least 1"
            raise PageHeaderError(HeaderProblem.INVALID_FIELD, msg)

        if "created" not in data:
            msg = "front matter is missing required field 'created'"
            raise PageHeaderError(HeaderProblem.MISSING_FIELD, msg)
        created = cls._parse_created(data["created"])
        parsed = MetadataParser().parse(data)

        return cls(
            content_type=CONTENT_TYPE,
            schema_version=schema_version,
            created=created,
            raw=raw,
            toc=parsed.metadata.toc,
            metadata=parsed.metadata,
            metadata_diagnostics=parsed.diagnostics,
        )

    @staticmethod
    def _extract(document: str) -> tuple[str, str]:
        """Return the exact front-matter block and its inner YAML text."""
        lines = document.splitlines(keepends=True)
        if not lines or lines[0].removesuffix("\n").removesuffix("\r") != FENCE:
            msg = "document does not start with a front-matter block"
            raise PageHeaderError(HeaderProblem.MISSING_HEADER, msg)

        total_bytes = len(lines[0].encode("utf-8"))
        for index, line in enumerate(lines[1:], start=1):
            total_bytes += len(line.encode("utf-8"))
            if total_bytes > MAX_HEADER_BYTES:
                msg = f"front-matter block exceeds {MAX_HEADER_BYTES} bytes"
                raise PageHeaderError(HeaderProblem.HEADER_TOO_LARGE, msg)
            if line.removesuffix("\n").removesuffix("\r") == FENCE:
                raw = "".join(lines[: index + 1])
                yaml_text = "".join(lines[1:index])
                return raw, yaml_text

        msg = "front-matter block has no closing '---'"
        raise PageHeaderError(HeaderProblem.MALFORMED_HEADER, msg)

    @staticmethod
    def _load_mapping(yaml_text: str) -> dict[str, object]:
        """Load safe YAML and require a mapping."""
        try:
            data = yaml.safe_load(yaml_text)
        except yaml.YAMLError as error:
            msg = "front matter is not valid YAML"
            raise PageHeaderError(HeaderProblem.MALFORMED_HEADER, msg) from error
        if data is None:
            return {}
        if not isinstance(data, dict):
            msg = "front matter must be a YAML mapping"
            raise PageHeaderError(HeaderProblem.MALFORMED_HEADER, msg)
        return data

    @staticmethod
    def _parse_created(value: object) -> datetime.datetime:
        """Return a timezone-aware timestamp from a YAML value."""
        msg = "front matter 'created' must be an ISO 8601 timestamp"
        if isinstance(value, datetime.datetime):
            created = value
        elif isinstance(value, str):
            try:
                created = datetime.datetime.fromisoformat(value)
            except ValueError as error:
                raise PageHeaderError(HeaderProblem.INVALID_FIELD, msg) from error
        else:
            raise PageHeaderError(HeaderProblem.INVALID_FIELD, msg)

        if created.tzinfo is None:
            msg = "front matter 'created' must include a timezone"
            raise PageHeaderError(HeaderProblem.INVALID_FIELD, msg)
        return created
