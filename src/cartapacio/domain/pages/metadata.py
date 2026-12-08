# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Validate optional page metadata from the existing front matter."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Mapping


class MetadataKind(StrEnum):
    """Supported value shapes for a metadata field."""

    STRING = "string"
    STRING_LIST = "string-list"
    BOOLEAN = "boolean"


@dataclass(frozen=True, slots=True)
class MetadataField:
    """One optional front-matter field and its value shape."""

    name: str
    """Front-matter key."""

    kind: MetadataKind
    """Value shape the parser accepts."""


FIELDS = (
    MetadataField("description", MetadataKind.STRING),
    MetadataField("categories", MetadataKind.STRING_LIST),
    MetadataField("tags", MetadataKind.STRING_LIST),
    MetadataField("aliases", MetadataKind.STRING_LIST),
    MetadataField("toc", MetadataKind.BOOLEAN),
    MetadataField("redirect", MetadataKind.STRING),
)
"""Optional metadata fields understood by schema version 1."""


@dataclass(frozen=True, slots=True)
class MetadataDiagnostic:
    """A non-fatal problem with one optional metadata value."""

    field: str
    """Front-matter key that could not be used."""

    message: str
    """Readable explanation for Page Information."""


@dataclass(frozen=True, slots=True)
class PageMetadata:
    """Validated optional metadata for one page."""

    description: str | None = None
    """Short page summary."""

    categories: tuple[str, ...] = ()
    """Category names in first-seen spelling."""

    tags: tuple[str, ...] = ()
    """Tag names in first-seen spelling."""

    aliases: tuple[str, ...] = ()
    """Alternate page names in first-seen spelling."""

    toc: bool | None = None
    """Whether the page opts into a table of contents."""

    redirect: str | None = None
    """Canonical destination for a redirect page."""

    @property
    def search_text(self) -> str:
        """Return metadata words that should be searchable."""
        parts = [
            self.description or "",
            *self.categories,
            *self.tags,
            *self.aliases,
            self.redirect or "",
        ]
        return " ".join(part for part in parts if part)


@dataclass(frozen=True, slots=True)
class ParsedMetadata:
    """Validated metadata plus every non-fatal diagnostic."""

    metadata: PageMetadata
    """Values that passed validation."""

    diagnostics: tuple[MetadataDiagnostic, ...] = ()
    """Problems that did not reject the page."""


class MetadataParser:
    """Read the optional metadata registry from a YAML mapping."""

    def parse(self, data: Mapping[str, object]) -> ParsedMetadata:
        """Return validated metadata and diagnostics for a header mapping."""
        diagnostics: list[MetadataDiagnostic] = []
        metadata = PageMetadata(
            description=self._string("description", data, diagnostics),
            categories=self._string_list("categories", data, diagnostics),
            tags=self._string_list("tags", data, diagnostics),
            aliases=self._string_list("aliases", data, diagnostics),
            toc=self._boolean("toc", data, diagnostics),
            redirect=self._string("redirect", data, diagnostics),
        )
        return ParsedMetadata(metadata=metadata, diagnostics=tuple(diagnostics))

    @staticmethod
    def _string(
        name: str,
        data: Mapping[str, object],
        diagnostics: list[MetadataDiagnostic],
    ) -> str | None:
        """Return a non-empty string, a diagnostic, or none when absent."""
        if name not in data:
            return None
        raw = data[name]
        if isinstance(raw, str) and raw.strip():
            return raw.strip()
        diagnostics.append(
            MetadataDiagnostic(name, f"{name} must be a non-empty text value"),
        )
        return None

    @staticmethod
    def _boolean(
        name: str,
        data: Mapping[str, object],
        diagnostics: list[MetadataDiagnostic],
    ) -> bool | None:
        """Return a boolean, a diagnostic, or none when absent."""
        if name not in data:
            return None
        raw = data[name]
        if isinstance(raw, bool):
            return raw
        diagnostics.append(
            MetadataDiagnostic(name, f"{name} must be true or false"),
        )
        return None

    @staticmethod
    def _string_list(
        name: str,
        data: Mapping[str, object],
        diagnostics: list[MetadataDiagnostic],
    ) -> tuple[str, ...]:
        """Return a deduplicated string list or an empty tuple when absent."""
        if name not in data:
            return ()
        raw = data[name]
        if isinstance(raw, str):
            candidates: list[object] = [raw]
        elif isinstance(raw, (list, tuple)):
            candidates = list(raw)
        else:
            diagnostics.append(
                MetadataDiagnostic(name, f"{name} must be text or a list of text values"),
            )
            return ()
        values: list[str] = []
        seen: set[str] = set()
        invalid = False
        for candidate in candidates:
            if not isinstance(candidate, str) or not candidate.strip():
                invalid = True
                continue
            text = candidate.strip()
            key = text.casefold()
            if key in seen:
                continue
            seen.add(key)
            values.append(text)
        if invalid:
            diagnostics.append(
                MetadataDiagnostic(name, f"{name} contains a value that is not non-empty text"),
            )
        return tuple(values)
