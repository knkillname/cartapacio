# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Golden test for scanning the checked-in links fixture."""

import json
import pathlib

import pytest

from cartapacio.infrastructure.markdown_link_scanner import SourceSpanLinkScanner
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.integration

GOLDEN = pathlib.Path(__file__).resolve().parents[1] / "fixtures" / "golden" / "source_links.json"


class TestSourceLinksGolden:
    """The scanner matches the documented occurrence set for Source.md."""

    def test_matches_the_golden_file(self) -> None:
        """Every supported form and every intentionally skipped form matches."""
        document = (FixtureVaults.path("links") / "Source.md").read_text(
            encoding="utf-8",
        )
        expected = json.loads(GOLDEN.read_text(encoding="utf-8"))
        actual = [
            {
                "destination": occurrence.destination,
                "style": occurrence.style.value,
                "kind": occurrence.kind.value,
                "fragment": occurrence.fragment,
                "title": occurrence.title,
                "definition": occurrence.definition,
                "labels": list(occurrence.labels),
                "raw": occurrence.raw,
            }
            for occurrence in SourceSpanLinkScanner().scan(document)
        ]
        assert actual == expected

    def test_every_span_slices_its_destination(self) -> None:
        """A destination span always addresses the destination text exactly."""
        document = (FixtureVaults.path("links") / "Source.md").read_text(
            encoding="utf-8",
        )
        for occurrence in SourceSpanLinkScanner().scan(document):
            start, end = occurrence.destination_span
            assert document[start:end] == occurrence.destination
