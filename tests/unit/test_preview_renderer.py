# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the GTK-free Markdown preview renderer."""

import pytest

from cartapacio.preview_renderer import CONTENT_SECURITY_POLICY, PreviewRenderer

pytestmark = pytest.mark.unit


class TestGfmRendering:
    """The renderer supports the documented GFM constructs."""

    def test_renders_a_table(self) -> None:
        """A GFM table becomes an HTML table."""
        html = PreviewRenderer().render("| A | B |\n|---|---|\n| 1 | 2 |\n")
        assert "<table>" in html
        assert "<th>A</th>" in html
        assert "<td>1</td>" in html

    def test_renders_task_lists(self) -> None:
        """Task markers become disabled checkboxes."""
        html = PreviewRenderer().render("- [ ] todo\n- [x] done\n")
        assert 'type="checkbox"' in html
        assert "checked" in html
        assert "todo" in html
        assert "done" in html

    def test_renders_fenced_code(self) -> None:
        """Fenced code keeps its language class."""
        html = PreviewRenderer().render("```python\nprint(1)\n```\n")
        assert '<pre><code class="language-python">' in html
        assert "print(1)" in html

    def test_renders_strikethrough(self) -> None:
        """GFM strikethrough is enabled."""
        html = PreviewRenderer().render("~~gone~~\n")
        assert "<s>gone</s>" in html

    def test_preserves_raw_html(self) -> None:
        """Raw HTML is rendered as markup."""
        html = PreviewRenderer().render("<div>raw</div>\n")
        assert "<div>raw</div>" in html


class TestSandbox:
    """The rendered document is sandboxed and adaptable."""

    def test_includes_a_strict_csp(self) -> None:
        """The document carries the strict content security policy."""
        html = PreviewRenderer().render("# Title\n")
        assert CONTENT_SECURITY_POLICY in html
        assert "default-src 'none'" in html
        assert "default-src *" not in html

    def test_blocks_remote_images(self) -> None:
        """The CSP allows only local and data images."""
        html = PreviewRenderer().render("![remote](https://example.com/pic.png)\n")
        assert "img-src file: data:" in html
        assert "https://example.com/pic.png" in html

    def test_dark_and_high_contrast_classes(self) -> None:
        """Appearance flags become body classes."""
        html = PreviewRenderer().render(
            "# Title\n",
            dark=True,
            high_contrast=True,
        )
        assert 'class="markdown-body dark high-contrast"' in html
        assert "--bg: #000000" in html

    def test_default_appearance_is_light(self) -> None:
        """The default body has no dark or contrast class."""
        html = PreviewRenderer().render("# Title\n")
        assert 'class="markdown-body"' in html

    def test_keeps_internal_links_relative(self) -> None:
        """Internal destinations are left for WebKit to resolve."""
        html = PreviewRenderer().render("[Roadmap](Projects/Roadmap.md)\n")
        assert 'href="Projects/Roadmap.md"' in html

    def test_keeps_external_links(self) -> None:
        """External destinations remain absolute."""
        html = PreviewRenderer().render("[Example](https://example.com)\n")
        assert 'href="https://example.com"' in html

    def test_renders_an_empty_body(self) -> None:
        """An empty body still produces a valid document."""
        html = PreviewRenderer().render("")
        assert "<!DOCTYPE html>" in html
        assert "<main>" in html
