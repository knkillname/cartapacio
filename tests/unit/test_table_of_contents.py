# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Tests for the opt-in table of contents."""

import pytest

from cartapacio.domain.pages.header import PageHeader
from cartapacio.plugins.builtin import BuiltInPlugins
from cartapacio.plugins.toc import TocPlugin
from cartapacio.preview.renderer import PreviewRenderer

pytestmark = pytest.mark.unit

HEADER = (
    '---\ncontent-type: text/vnd.cartapacio.page+markdown\nschema-version: 1\ncreated: "2026-01-01T00:00:00Z"\n---\n\n'
)

BODY = "# Title\n\n## Alpha\n\n### Beta\n\n## Alpha\n"


class TestTocFrontMatter:
    """The front matter switch is optional and lenient."""

    def test_toc_true(self) -> None:
        """A boolean true enables the TOC."""
        header = PageHeader.parse(HEADER.replace("---\n\n", "toc: true\n---\n\n"))
        assert header.toc is True

    def test_toc_false(self) -> None:
        """A boolean false disables the TOC."""
        header = PageHeader.parse(HEADER.replace("---\n\n", "toc: false\n---\n\n"))
        assert header.toc is False

    def test_toc_absent(self) -> None:
        """An absent key is not an error."""
        assert PageHeader.parse(HEADER).toc is None

    def test_toc_invalid_value_is_ignored(self) -> None:
        """A non-boolean value behaves as absent."""
        header = PageHeader.parse(HEADER.replace("---\n\n", "toc: maybe\n---\n\n"))
        assert header.toc is None


class TestTocRendering:
    """The generated nav matches headings and stays accessible."""

    def test_toc_matches_headings_and_anchors(self) -> None:
        """The TOC lists each heading and links to its anchor."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(BODY, toc=True)
        assert 'class="page-toc"' in html
        assert 'aria-labelledby="page-toc-title"' in html
        assert 'href="#title"' in html
        assert 'href="#alpha"' in html
        assert 'href="#beta"' in html
        assert 'id="alpha"' in html
        assert 'id="beta"' in html

    def test_duplicate_headings_get_unique_anchors(self) -> None:
        """Duplicate text receives a numeric suffix."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(BODY, toc=True)
        assert 'id="alpha"' in html
        assert 'id="alpha-2"' in html
        assert 'href="#alpha-2"' in html

    def test_toc_is_off_by_default(self) -> None:
        """No switch means no nav and no generated ids."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(BODY)
        assert 'class="page-toc"' not in html
        assert 'id="alpha"' not in html

    def test_toc_has_skip_link(self) -> None:
        """The skip link reaches the main content."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(BODY, toc=True)
        assert 'class="toc-skip" href="#main-content"' in html
        assert 'id="main-content"' in html

    def test_toc_labels_strip_inline_formatting(self) -> None:
        """Heading formatting is removed from the nav label."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(
            "# Title\n\n## A **bold** [link](Page.md)\n",
            toc=True,
        )
        assert "A bold link" in html
        assert "**bold**" not in html

    def test_toc_plugin_is_built_in(self) -> None:
        """The plugin ships enabled by default."""
        assert TocPlugin.create().manifest.plugin_id == "table-of-contents"
        assert "table-of-contents" in {plugin.manifest.plugin_id for plugin in BuiltInPlugins.plugins()}
