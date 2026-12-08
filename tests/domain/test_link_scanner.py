# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for the Markdown link scanner and its value objects."""

import pytest

from cartapacio.domain.links.scanner import LinkKind, LinkOccurrence, LinkStyle
from cartapacio.infrastructure.markdown.scanner import SourceSpanLinkScanner

pytestmark = pytest.mark.domain


class Scanner:
    """Run the scanner and expose concise occurrence tuples."""

    @staticmethod
    def scan(document: str) -> tuple[LinkOccurrence, ...]:
        """Return occurrences for a document."""
        return SourceSpanLinkScanner().scan(document)

    @classmethod
    def destinations(cls, document: str) -> list[str]:
        """Return occurrence destinations in source order."""
        return [occurrence.destination for occurrence in cls.scan(document)]


class TestLinkOccurrence:
    """The occurrence model validates spans and splices exactly."""

    def test_rejects_a_negative_span(self) -> None:
        """A span cannot start before the document."""
        with pytest.raises(ValueError, match="span"):
            LinkOccurrence(
                destination="Target.md",
                destination_span=(-1, 4),
                style=LinkStyle.INLINE,
                kind=LinkKind.LINK,
                fragment=None,
                title=None,
                raw="",
            )

    def test_rejects_a_reversed_span(self) -> None:
        """A span cannot end before it starts."""
        with pytest.raises(ValueError, match="span"):
            LinkOccurrence(
                destination="Target.md",
                destination_span=(4, 1),
                style=LinkStyle.INLINE,
                kind=LinkKind.LINK,
                fragment=None,
                title=None,
                raw="",
            )

    def test_rejects_a_definition_with_an_inline_style(self) -> None:
        """Definitions must carry the reference style."""
        with pytest.raises(ValueError, match="reference"):
            LinkOccurrence(
                destination="Target.md",
                destination_span=(0, 4),
                style=LinkStyle.INLINE,
                kind=LinkKind.LINK,
                fragment=None,
                title=None,
                raw="",
                definition=True,
            )

    def test_splices_only_the_destination(self) -> None:
        """Splicing preserves title, brackets, and CRLF bytes."""
        document = '[Target](Old.md "Title")\r\nNext\r\n'
        occurrence = Scanner.scan(document)[0]
        assert occurrence.splice(document, "New.md") == '[Target](New.md "Title")\r\nNext\r\n'

    def test_reports_unmanaged_html(self) -> None:
        """Raw HTML occurrences are not managed Markdown links."""
        occurrence = Scanner.scan('<a href="Target.md">Target</a>')[0]
        assert not occurrence.is_managed
        assert occurrence.style is LinkStyle.HTML


class TestInlineLinks:
    """Inline links, images, fragments, and titles are reported exactly."""

    def test_reports_an_inline_link(self) -> None:
        """The span covers exactly the destination bytes."""
        document = "[Target](Target.md)"
        occurrence = Scanner.scan(document)[0]
        start, end = occurrence.destination_span
        assert document[start:end] == "Target.md"
        assert occurrence.style is LinkStyle.INLINE
        assert occurrence.kind is LinkKind.LINK
        assert occurrence.raw == document

    def test_reports_fragment_and_title(self) -> None:
        """Fragment and title metadata are separated from the destination."""
        occurrence = Scanner.scan('[Titled](Target.md#part "Target title")')[0]
        assert occurrence.destination == "Target.md#part"
        assert occurrence.fragment == "part"
        assert occurrence.title == "Target title"

    def test_reports_an_image(self) -> None:
        """An image is reported with image kind."""
        occurrence = Scanner.scan("![Picture](assets/pic.png)")[0]
        assert occurrence.kind is LinkKind.IMAGE

    def test_reports_rendered_link_text(self) -> None:
        """Inline bracket text becomes plain link text."""
        occurrence = Scanner.scan("[**Bold** target](Target.md)")[0]
        assert occurrence.text == "Bold target"

    def test_reports_reference_label_as_text(self) -> None:
        """A reference definition falls back to its normalized label."""
        occurrence = Scanner.scan("[Target]: Target.md")[0]
        assert occurrence.text == "target"

    def test_excludes_angle_brackets(self) -> None:
        """Angle-bracket destinations exclude their delimiters."""
        document = "[Target](<Target.md>)"
        occurrence = Scanner.scan(document)[0]
        start, end = occurrence.destination_span
        assert occurrence.destination == "Target.md"
        assert document[start:end] == "Target.md"

    def test_skips_ambiguous_parentheses(self) -> None:
        """A bare destination with parentheses is left untouched."""
        assert Scanner.scan("[Target](foo(bar).md)") == ()

    def test_skips_an_empty_angle_destination(self) -> None:
        """An empty destination is not a link."""
        assert Scanner.scan("[Target](<>)") == ()

    def test_skips_an_unclosed_code_span(self) -> None:
        """An unmatched backtick is not a code span and hides nothing."""
        assert Scanner.destinations("` [Target](Target.md)") == ["Target.md"]

    def test_orders_by_source_position(self) -> None:
        """Occurrences are ordered by their destination spans."""
        document = "[B](B.md) and [A](A.md)"
        assert Scanner.destinations(document) == ["B.md", "A.md"]


class TestMaskedRegions:
    """Links inside code and comments never appear."""

    @pytest.mark.parametrize(
        "document",
        [
            "```text\n[Hidden](Hidden.md)\n```\n",
            "~~~\n[Hidden](Hidden.md)\n~~~\n",
            "    [Hidden](Hidden.md)\n",
            "`[Hidden](Hidden.md)`\n",
            "<!-- [Hidden](Hidden.md) -->\n",
        ],
    )
    def test_ignores_hidden_links(self, document: str) -> None:
        """Every masked region yields no occurrence."""
        assert Scanner.scan(document) == ()

    def test_reports_links_after_a_fence(self) -> None:
        """Masking ends when the fence closes."""
        document = "```\n[Hidden](Hidden.md)\n```\n[Shown](Shown.md)\n"
        assert Scanner.destinations(document) == ["Shown.md"]


class TestReferences:
    """Reference definitions carry destinations and used labels."""

    def test_reports_a_definition_with_a_title(self) -> None:
        """A definition reports its destination, title, and label."""
        occurrence = Scanner.scan('[target]: Target.md "Target title"')[0]
        assert occurrence.destination == "Target.md"
        assert occurrence.title == "Target title"
        assert occurrence.definition
        assert occurrence.labels == ()

    def test_associates_a_full_reference(self) -> None:
        """A full reference labels its definition."""
        document = "[Reference][target]\n\n[target]: Target.md\n"
        occurrence = Scanner.scan(document)[0]
        assert occurrence.labels == ("target",)

    def test_associates_a_collapsed_reference(self) -> None:
        """A collapsed reference uses its text as the label."""
        document = "[Collapsed][]\n\n[collapsed]: Nested/Child.md\n"
        occurrence = Scanner.scan(document)[0]
        assert occurrence.labels == ("collapsed",)

    def test_keeps_an_unused_definition(self) -> None:
        """A definition without a use is still reported."""
        assert Scanner.destinations("[unused]: Target.md\n") == ["Target.md"]

    def test_skips_a_definition_inside_code(self) -> None:
        """A definition-shaped line inside a fence is not a definition."""
        document = "```\n[target]: Target.md\n```\n"
        assert Scanner.scan(document) == ()

    def test_skips_an_ambiguous_definition(self) -> None:
        """A definition destination containing parentheses is skipped."""
        assert Scanner.scan("[target]: foo(bar).md\n") == ()

    def test_ignores_a_reference_use_inside_a_comment(self) -> None:
        """A masked reference use does not label a definition."""
        document = "<!-- [Reference][target] -->\n\n[target]: Target.md\n"
        assert Scanner.scan(document)[0].labels == ()

    def test_ignores_an_empty_reference_label(self) -> None:
        """An empty reference label is not a usable label."""
        assert Scanner.scan("[][]") == ()


class TestRawHtml:
    """Raw HTML destinations are reported but unmanaged."""

    def test_reports_an_anchor_and_image(self) -> None:
        """Both HTML tags report their destination spans."""
        document = '<a href="Target.md">Raw link</a> <img src="assets/pic.png" alt="Raw image">'
        occurrences = Scanner.scan(document)
        assert [occurrence.destination for occurrence in occurrences] == [
            "Target.md",
            "assets/pic.png",
        ]
        assert all(occurrence.style is LinkStyle.HTML for occurrence in occurrences)
        assert [occurrence.kind for occurrence in occurrences] == [
            LinkKind.LINK,
            LinkKind.IMAGE,
        ]

    def test_ignores_html_inside_a_comment(self) -> None:
        """Raw HTML inside a comment is masked."""
        assert Scanner.scan('<!-- <a href="Target.md"> -->') == ()

    def test_ignores_a_tag_with_the_wrong_attribute(self) -> None:
        """An anchor without href and an image without src are skipped."""
        document = '<a src="Target.md"> <img href="assets/pic.png">'
        assert Scanner.scan(document) == ()

    def test_ignores_an_empty_attribute_value(self) -> None:
        """An empty src or href is not a destination."""
        assert Scanner.scan('<img src="">') == ()
