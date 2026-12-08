# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for the page outline summary."""

import pytest

from cartapacio.domain.pages.outline import PageOutline

pytestmark = pytest.mark.domain


class TestTitle:
    """The title prefers the first level-one heading."""

    def test_uses_the_first_h1(self) -> None:
        """The first H1 becomes the title."""
        outline = PageOutline.from_body("# Real Title\n\nBody\n", "Fallback")
        assert outline.title == "Real Title"

    def test_falls_back_to_the_first_heading(self) -> None:
        """Without an H1, the first heading becomes the title."""
        outline = PageOutline.from_body("## Section\n\nBody\n", "Fallback")
        assert outline.title == "Section"

    def test_falls_back_to_the_page_name(self) -> None:
        """Without headings, the page name becomes the title."""
        outline = PageOutline.from_body("Only prose.\n", "Fallback")
        assert outline.title == "Fallback"

    def test_strips_inline_markers_and_closing_hashes(self) -> None:
        """Inline emphasis and closing hashes do not leak into the title."""
        outline = PageOutline.from_body("# **Bold** heading ##\n", "Fallback")
        assert outline.title == "Bold heading"


class TestHeadings:
    """Headings are collected in source order with their level."""

    def test_records_levels_and_text(self) -> None:
        """Each ATX heading becomes a heading summary."""
        outline = PageOutline.from_body(
            "# One\n\n## Two\n\n#### Four\n",
            "Fallback",
        )
        assert [(item.level, item.text) for item in outline.headings] == [
            (1, "One"),
            (2, "Two"),
            (4, "Four"),
        ]

    def test_ignores_heading_like_lines_in_fences(self) -> None:
        """Fenced code does not contribute headings or words."""
        outline = PageOutline.from_body(
            "# Real\n\n```markdown\n# Not a heading\n```\n\n## Also real\n",
            "Fallback",
        )
        assert [item.text for item in outline.headings] == ["Real", "Also real"]

    def test_ignores_lines_without_a_space(self) -> None:
        """`#NotAHeading` is not an ATX heading."""
        outline = PageOutline.from_body("#NotAHeading\n\nBody\n", "Fallback")
        assert outline.headings == ()


class TestWordCount:
    """Words are counted outside fenced code only."""

    def test_counts_body_words(self) -> None:
        """Prose words are counted once."""
        outline = PageOutline.from_body("# Title\n\nThree simple words.\n", "Fallback")
        assert outline.word_count == 4

    def test_skips_fenced_blocks(self) -> None:
        """Fenced code does not add to the word count."""
        outline = PageOutline.from_body(
            "One two.\n\n```python\nprint('many hidden words')\n```\n",
            "Fallback",
        )
        assert outline.word_count == 2

    def test_tilde_fences_are_supported(self) -> None:
        """Tilde fences also hide their contents."""
        outline = PageOutline.from_body(
            "One.\n\n~~~\nhidden words\n~~~\n\nTwo.\n",
            "Fallback",
        )
        assert outline.word_count == 2

    def test_a_longer_fence_closes_the_block(self) -> None:
        """A longer run of the same marker closes the fence."""
        outline = PageOutline.from_body("```\nhidden\n````\n\nAfter.\n", "Fallback")
        assert outline.word_count == 1

    def test_a_shorter_or_different_fence_keeps_the_block_open(self) -> None:
        """A shorter run or another marker does not close the fence."""
        outline = PageOutline.from_body(
            "````\n```\n~~~\nstill hidden\n````\n\nAfter.\n",
            "Fallback",
        )
        assert outline.word_count == 1

    def test_empty_body_has_no_words(self) -> None:
        """An empty body has a fallback title and zero words."""
        outline = PageOutline.from_body("", "Fallback")
        assert outline == PageOutline(title="Fallback")
