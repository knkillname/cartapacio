# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit and preview tests for the equations plugin adapters."""

import pytest

from cartapacio.plugins.api import FencedBlock, HtmlFragment, PluginContext
from cartapacio.plugins.builtin import BuiltInPlugins
from cartapacio.plugins.equations import (
    EquationsPlugin,
    MathDelimiterExtension,
    MathFenceRenderer,
    MathHtmlTransformer,
)
from cartapacio.preview.renderer import CONTENT_SECURITY_POLICY, PreviewRenderer

pytestmark = pytest.mark.unit


class TestMathFence:
    """A math fence renders display MathML or a readable error."""

    def test_renders_display_math(self) -> None:
        """The renderer returns a block MathML expression."""
        output = MathFenceRenderer().render(
            FencedBlock(info="math", content="E = mc^2"),
            PluginContext(),
        )
        assert 'display="block"' in output
        assert "<math" in output

    def test_reports_bad_source(self) -> None:
        """A bad equation shows its source and an error."""
        output = MathFenceRenderer().render(
            FencedBlock(info="math", content=r"\unknown{x}"),
            PluginContext(),
        )
        assert 'class="math-error"' in output
        assert "Unsupported command" in output
        assert r"\unknown{x}" in output


class TestMathHtmlTransformer:
    """Raw HTML wrappers turn into inline or display MathML."""

    def test_transforms_inline_span(self) -> None:
        """A span.math with inline delimiters becomes inline MathML."""
        output = MathHtmlTransformer().transform(
            HtmlFragment(text='<span class="math">\\(E = mc^2\\)</span>'),
            PluginContext(),
        )
        assert output is not None
        assert 'display="inline"' in output
        assert "\\(" not in output

    def test_transforms_display_div(self) -> None:
        """A div.math becomes display MathML and strips display delimiters."""
        output = MathHtmlTransformer().transform(
            HtmlFragment(text='<div class="math">\\[x^2\\]</div>'),
            PluginContext(),
        )
        assert output is not None
        assert 'display="block"' in output

    def test_matches_extra_classes(self) -> None:
        """The math class can appear among other classes."""
        output = MathHtmlTransformer().transform(
            HtmlFragment(text="<span class='note math'>x</span>"),
            PluginContext(),
        )
        assert output is not None
        assert "<math" in output

    def test_leaves_unclaimed_html_alone(self) -> None:
        """Fragments without a math class return none."""
        assert (
            MathHtmlTransformer().transform(
                HtmlFragment(text='<span class="note">x</span>'),
                PluginContext(),
            )
            is None
        )

    def test_reports_bad_inline_source(self) -> None:
        """A bad inline equation shows an escaped source and error."""
        output = MathHtmlTransformer().transform(
            HtmlFragment(text='<span class="math">\\bad{x}</span>'),
            PluginContext(),
        )
        assert output is not None
        assert 'class="math-error"' in output
        assert "Unsupported command" in output


class TestMathDelimiters:
    """Google Colaboratory-style delimiters render without HTML wrappers."""

    def test_renders_inline_dollar_math(self) -> None:
        """A dollar-delimited expression becomes inline MathML."""
        html = PreviewRenderer(BuiltInPlugins.host()).render("Mass is $E = mc^2$.\n")
        assert "<math" in html
        assert 'display="inline"' in html
        assert "$E = mc^2$" not in html

    def test_renders_inline_backslash_math(self) -> None:
        """A backslash-delimited expression becomes inline MathML."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(r"Mass is \(E = mc^2\)." + "\n")
        assert "<math" in html
        assert 'display="inline"' in html
        assert "\\(" not in html

    def test_renders_display_dollar_math(self) -> None:
        """A double-dollar expression becomes block MathML."""
        html = PreviewRenderer(BuiltInPlugins.host()).render("$$x^2$$\n")
        assert "<math" in html
        assert 'display="block"' in html
        assert "$$" not in html

    def test_renders_display_backslash_math(self) -> None:
        """A bracket-delimited expression becomes block MathML."""
        html = PreviewRenderer(BuiltInPlugins.host()).render("\\[x^2\\]\n")
        assert "<math" in html
        assert 'display="block"' in html
        assert "\\[" not in html

    def test_leaves_code_alone(self) -> None:
        """Inline code and fenced code keep their literal delimiters."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(
            "`$x$` and `\\(y\\)`\n\n```text\n$$z$$\n```\n",
        )
        assert "<math" not in html
        assert "$x$" in html
        assert "$$z$$" in html

    def test_leaves_currency_alone(self) -> None:
        """A dollar amount without a closing delimiter stays text."""
        html = PreviewRenderer(BuiltInPlugins.host()).render("It costs $5 today.\n")
        assert "<math" not in html
        assert "$5" in html

    def test_leaves_whitespace_padded_dollars_alone(self) -> None:
        """A single-dollar span cannot start or end with whitespace."""
        html = PreviewRenderer(BuiltInPlugins.host()).render("$ x$ and $x $\n")
        assert "<math" not in html
        assert "$ x$" in html
        assert "$x $" in html

    def test_leaves_unclosed_delimiters_alone(self) -> None:
        """An unmatched display or backslash delimiter stays text."""
        html = PreviewRenderer(BuiltInPlugins.host()).render("$$x and \\(y\n")
        assert "<math" not in html
        assert "$$x" in html

    def test_renders_math_inside_link_text(self) -> None:
        """Inline math works in a link label without breaking the link."""
        html = PreviewRenderer(BuiltInPlugins.host()).render("[link $x$](https://example.com)\n")
        assert '<a href="https://example.com">' in html
        assert 'display="inline"' in html

    def test_skips_escaped_closing_dollar(self) -> None:
        """An escaped dollar inside math does not close the expression."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(r"$a\$b$" + "\n")
        assert "<math" in html
        assert "<mo>$</mo>" in html

    def test_leaves_escaped_dollars_alone(self) -> None:
        """Escaped dollar signs render as literal text."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(r"Literal \$x\$ here." + "\n")
        assert "<math" not in html
        assert "$x$" in html

    def test_reports_bad_delimited_source(self) -> None:
        """A bad delimited equation shows a readable error in place."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(r"$\unknown{x}$" + "\n")
        assert "<math" not in html
        assert 'class="math-error"' in html
        assert "Unsupported command" in html

    def test_wrapper_with_delimiters_is_not_converted_twice(self) -> None:
        """The inline rule and the HTML wrapper cooperate without an error."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(
            '<span class="math">\\(E = mc^2\\)</span>\n',
        )
        assert html.count("<math") == 1
        assert 'class="math-error"' not in html


class TestEquationsPlugin:
    """The plugin is registered and works through the preview pipeline."""

    def test_built_in_registry_contains_equations(self) -> None:
        """The equations plugin ships enabled by default."""
        assert tuple(plugin.manifest.plugin_id for plugin in BuiltInPlugins.plugins()) == (
            "equations",
            "mermaid",
            "table-of-contents",
        )

    def test_package_creates_contributions(self) -> None:
        """The factory returns the parser extension, adapters, and a stylesheet."""
        plugin = EquationsPlugin.create()
        assert isinstance(plugin.markdown_extensions[0], MathDelimiterExtension)
        assert plugin.fenced_blocks
        assert plugin.html_classes
        assert plugin.styles

    def test_preview_renders_fenced_math(self) -> None:
        """The preview pipeline renders a math fence as MathML."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(
            "```math\nE = mc^2\n```\n",
        )
        assert "<math" in html
        assert 'display="block"' in html
        assert CONTENT_SECURITY_POLICY in html

    def test_preview_renders_inline_math(self) -> None:
        """The preview pipeline transforms span.math."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(
            '<span class="math">\\(x^2\\)</span>\n',
        )
        assert "<math" in html
        assert 'display="inline"' in html

    def test_preview_renders_display_wrapper(self) -> None:
        """The preview pipeline transforms div.math into display MathML."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(
            '<div class="math">\\[x^2\\]</div>\n',
        )
        assert "<math" in html
        assert 'display="block"' in html

    def test_preview_rejects_unsafe_math(self) -> None:
        """An unsafe command becomes an error, not MathML or a script."""
        html = PreviewRenderer(BuiltInPlugins.host()).render(
            "```math\n\\href{https://example.com}{x}\n```\n",
        )
        assert "<math" not in html
        assert 'class="math-error"' in html
        assert "Unsupported command" in html
        assert "<script>" not in html

    def test_preview_keeps_other_fences_as_code(self) -> None:
        """Other fenced info strings still render as code."""
        html = PreviewRenderer(BuiltInPlugins.host()).render("```python\nprint(1)\n```\n")
        assert 'class="language-python"' in html
