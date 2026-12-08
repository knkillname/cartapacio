# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit and preview tests for the equations plugin adapters."""

import pytest

from cartapacio.plugins.api import FencedBlock, HtmlFragment, PluginContext
from cartapacio.plugins.builtin import BuiltInPlugins
from cartapacio.plugins.equations import (
    EquationsPlugin,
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
        """The factory returns both adapters and a stylesheet."""
        plugin = EquationsPlugin.create()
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
