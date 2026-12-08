# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Find Markdown link destinations with exact source spans."""

from __future__ import annotations

import re

from cartapacio.domain.links.scanner import LinkKind, LinkOccurrence, LinkStyle

_FENCE = re.compile(r"^ {0,3}(?P<marker>`{3,}|~{3,})(?P<info>.*)$")
_CLOSING_FENCE = re.compile(r"^ {0,3}(?P<marker>`{3,}|~{3,})\s*$")
_COMMENT = re.compile(r"<!--.*?(?:-->|$)", re.DOTALL)
_CODE_RUN = re.compile(r"`+")
_INLINE = re.compile(
    r"(?P<image>!?)\[(?P<text>[^\]\n]*)\]"
    r"\(\s*(?P<destination><[^>\n]*>|[^)\s]+)"
    r"(?:\s+(?P<title>\"[^\"\n]*\"|'[^'\n]*'))?\s*\)",
)
_DEFINITION = re.compile(
    r"^ {0,3}\[(?P<label>[^\]\n]+)\]:\s*"
    r"(?P<destination><[^>\n]*>|\S+)"
    r"(?:\s+(?P<title>\"[^\"\n]*\"|'[^'\n]*'))?[ \t]*$",
    re.MULTILINE,
)
_REFERENCE_USE = re.compile(
    r"!?\[(?P<text>[^\]\n]*)\]\[(?P<label>[^\]\n]*)\]",
)
_TAG = re.compile(r"<(?P<name>a|img)\b(?P<attributes>[^>]*)>", re.IGNORECASE)
_ATTRIBUTE = re.compile(
    r"\b(?P<name>href|src)\s*=\s*(?P<quote>[\"'])"
    r"(?P<destination>.*?)(?P=quote)",
    re.IGNORECASE | re.DOTALL,
)

_MASKED = b"\x01"


class SourceSpanLinkScanner:
    """Conservative Markdown scanner that preserves source offsets."""

    def scan(self, document: str) -> tuple[LinkOccurrence, ...]:
        """Return managed and unmanaged occurrences ordered by source position."""
        mask = self._mask(document)
        labels = self._used_labels(document, mask)
        occurrences = [
            *self._inline(document, mask),
            *self._definitions(document, mask, labels),
            *self._html(document, mask),
        ]
        occurrences.sort(key=lambda occurrence: occurrence.destination_span)
        return tuple(occurrences)

    def _mask(self, document: str) -> bytearray:
        """Mark characters that cannot contain a link."""
        mask = bytearray(len(document))
        self._mask_blocks(document, mask)
        self._mask_comments(document, mask)
        self._mask_code_spans(document, mask)
        return mask

    def _mask_blocks(self, document: str, mask: bytearray) -> None:
        """Mask fenced and indented code blocks."""
        fence: tuple[str, int] | None = None
        offset = 0
        for line in document.splitlines(keepends=True):
            content = line.rstrip("\r\n")
            end = offset + len(line)
            if fence is not None:
                self._fill(mask, offset, end)
                closing = _CLOSING_FENCE.match(content)
                if (
                    closing is not None
                    and closing.group("marker")[0] == fence[0]
                    and len(closing.group("marker")) >= fence[1]
                ):
                    fence = None
            else:
                opening = _FENCE.match(content)
                if opening is not None:
                    marker = opening.group("marker")
                    fence = (marker[0], len(marker))
                    self._fill(mask, offset, end)
                elif content.startswith(("    ", "\t")):
                    self._fill(mask, offset, end)
            offset = end

    def _mask_comments(self, document: str, mask: bytearray) -> None:
        """Mask HTML comments, including an unterminated comment."""
        for match in _COMMENT.finditer(document):
            self._fill(mask, match.start(), match.end())

    def _mask_code_spans(self, document: str, mask: bytearray) -> None:
        """Mask matching inline code-span delimiters."""
        runs = list(_CODE_RUN.finditer(document))
        consumed_until = 0
        for index, opener in enumerate(runs):
            start = opener.start()
            if start < consumed_until or mask[start]:
                continue
            width = len(opener.group())
            closer = next(
                (run for run in runs[index + 1 :] if len(run.group()) == width and not mask[run.start()]),
                None,
            )
            if closer is None:
                continue
            end = closer.end()
            self._fill(mask, start, end)
            consumed_until = end

    def _inline(self, document: str, mask: bytearray) -> list[LinkOccurrence]:
        """Return inline links and images outside masked regions."""
        occurrences: list[LinkOccurrence] = []
        for match in _INLINE.finditer(document):
            if self._is_masked(mask, match.start(), match.end()):
                continue
            raw_destination = match.group("destination")
            destination, start, end = self._destination(
                raw_destination,
                match.start("destination"),
            )
            if not self._safe_destination(raw_destination, destination):
                continue
            occurrences.append(
                LinkOccurrence(
                    destination=destination,
                    destination_span=(start, end),
                    style=LinkStyle.INLINE,
                    kind=LinkKind.IMAGE if match.group("image") else LinkKind.LINK,
                    fragment=self._fragment(destination),
                    title=self._title(match.group("title")),
                    raw=match.group(0),
                    text=self._plain_text(match.group("text")),
                ),
            )
        return occurrences

    def _definitions(
        self,
        document: str,
        mask: bytearray,
        used_labels: set[str],
    ) -> list[LinkOccurrence]:
        """Return reference definitions with their used labels."""
        occurrences: list[LinkOccurrence] = []
        for match in _DEFINITION.finditer(document):
            if self._is_masked(mask, match.start(), match.end()):
                continue
            raw_destination = match.group("destination")
            destination, start, end = self._destination(
                raw_destination,
                match.start("destination"),
            )
            if not self._safe_destination(raw_destination, destination):
                continue
            label = self._normalize_label(match.group("label"))
            labels = (label,) if label in used_labels else ()
            occurrences.append(
                LinkOccurrence(
                    destination=destination,
                    destination_span=(start, end),
                    style=LinkStyle.REFERENCE,
                    kind=LinkKind.LINK,
                    fragment=self._fragment(destination),
                    title=self._title(match.group("title")),
                    raw=match.group(0),
                    text=label or None,
                    labels=labels,
                    definition=True,
                ),
            )
        return occurrences

    def _html(self, document: str, mask: bytearray) -> list[LinkOccurrence]:
        """Return unmanaged raw HTML anchor and image destinations."""
        occurrences: list[LinkOccurrence] = []
        for tag in _TAG.finditer(document):
            if self._is_masked(mask, tag.start(), tag.end()):
                continue
            name = tag.group("name").casefold()
            expected = "href" if name == "a" else "src"
            attributes = tag.group("attributes")
            attribute_offset = tag.start("attributes")
            for attribute in _ATTRIBUTE.finditer(attributes):
                if attribute.group("name").casefold() != expected:
                    continue
                destination = attribute.group("destination")
                if not destination:
                    continue
                start = attribute_offset + attribute.start("destination")
                occurrences.append(
                    LinkOccurrence(
                        destination=destination,
                        destination_span=(start, start + len(destination)),
                        style=LinkStyle.HTML,
                        kind=LinkKind.LINK if name == "a" else LinkKind.IMAGE,
                        fragment=self._fragment(destination),
                        title=None,
                        raw=tag.group(0),
                    ),
                )
                break
        return occurrences

    def _used_labels(self, document: str, mask: bytearray) -> set[str]:
        """Collect normalized labels used by full and collapsed references."""
        labels: set[str] = set()
        for match in _REFERENCE_USE.finditer(document):
            if self._is_masked(mask, match.start(), match.end()):
                continue
            label = match.group("label") or match.group("text")
            normalized = self._normalize_label(label)
            if normalized:
                labels.add(normalized)
        return labels

    @staticmethod
    def _destination(destination: str, offset: int) -> tuple[str, int, int]:
        """Strip angle brackets and return the destination and its span."""
        if destination.startswith("<") and destination.endswith(">"):
            return destination[1:-1], offset + 1, offset + len(destination) - 1
        return destination, offset, offset + len(destination)

    @staticmethod
    def _safe_destination(raw: str, destination: str) -> bool:
        """Reject ambiguous destinations instead of guessing their span."""
        if not destination:
            return False
        if raw.startswith("<") and raw.endswith(">"):
            return True
        return "(" not in destination and ")" not in destination

    @staticmethod
    def _title(title: str | None) -> str | None:
        """Strip title delimiters."""
        return title[1:-1] if title is not None else None

    @staticmethod
    def _normalize_label(label: str) -> str:
        """Normalize a reference label for case-insensitive matching."""
        return " ".join(label.split()).casefold()

    @staticmethod
    def _plain_text(text: str) -> str | None:
        """Strip common inline Markdown markers from link text."""
        plain = re.sub(r"[*_`~]+", "", text).strip()
        return plain or None

    @staticmethod
    def _fragment(destination: str) -> str | None:
        """Return the fragment after the first hash."""
        _, separator, fragment = destination.partition("#")
        return fragment or None if separator else None

    @staticmethod
    def _fill(mask: bytearray, start: int, end: int) -> None:
        """Mark a span as masked."""
        mask[start:end] = _MASKED * (end - start)

    @staticmethod
    def _is_masked(mask: bytearray, start: int, end: int) -> bool:
        """Return whether any byte in a span is masked."""
        return bool(any(mask[start:end]))
