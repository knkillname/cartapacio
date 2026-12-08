# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
# ruff: noqa: RUF001
"""Unit tests for the bounded LaTeX-to-MathML converter."""

import pytest

from cartapacio.plugins.equations import MathConverter, MathSyntaxError

pytestmark = pytest.mark.unit


class TestMathConversion:
    """The converter handles the documented subset."""

    def test_renders_numbers_identifiers_and_scripts(self) -> None:
        """Digits, letters, and superscripts become MathML."""
        output = MathConverter().convert("E = mc^2", display=True)
        assert 'display="block"' in output
        assert "<mi>E</mi>" in output
        assert "<mo>=</mo>" in output
        assert "<msup><mi>c</mi><mn>2</mn></msup>" in output

    def test_renders_fractions_and_roots(self) -> None:
        """Fractions and square roots use structural MathML."""
        output = MathConverter().convert(r"\frac{1}{2} + \sqrt{x}", display=False)
        assert "<mfrac>" in output
        assert "<msqrt>" in output
        assert "<mn>1</mn>" in output
        assert "<mi>x</mi>" in output

    def test_renders_subscripts_and_superscripts(self) -> None:
        """A base can carry both scripts."""
        output = MathConverter().convert("x_i^2", display=False)
        assert "<msubsup><mi>x</mi><mi>i</mi><mn>2</mn></msubsup>" in output

    def test_renders_greek_letters_and_operators(self) -> None:
        """Allowlisted Greek letters and operators become symbols."""
        output = MathConverter().convert(r"\alpha \times \beta", display=False)
        assert "<mi>α</mi>" in output
        assert "<mo>×</mo>" in output
        assert "<mi>β</mi>" in output

    def test_renders_text_and_functions(self) -> None:
        """Text and common functions stay readable."""
        output = MathConverter().convert(r"\sin x + \text{speed}", display=False)
        assert "<mi>sin</mi>" in output
        assert "<mtext>speed</mtext>" in output

    def test_includes_accessibility_metadata(self) -> None:
        """The MathML carries fallback text and the original TeX."""
        output = MathConverter().convert("a < b", display=False)
        assert 'xmlns="http://www.w3.org/1998/Math/MathML"' in output
        assert 'alttext="a &lt; b"' in output
        assert 'encoding="application/x-tex"' in output

    def test_rejects_an_empty_equation(self) -> None:
        """An empty source is an error."""
        with pytest.raises(MathSyntaxError, match="empty"):
            MathConverter().convert("  ", display=False)

    def test_rejects_oversized_source(self) -> None:
        """A source over the byte limit is an error."""
        with pytest.raises(MathSyntaxError, match="exceeds"):
            MathConverter(max_bytes=4).convert("12345", display=False)


class TestMathSafety:
    """Unsafe commands fail closed and user text is escaped."""

    @pytest.mark.parametrize(
        "source",
        [
            r"\href{https://example.com}{link}",
            r"\includegraphics{remote.png}",
            r"\style{color:red}{x}",
            r"\html{<script>alert(1)</script>}",
            r"\unknowncommand{x}",
        ],
    )
    def test_rejects_unsafe_or_unknown_commands(self, source: str) -> None:
        """Commands outside the allowlist raise a readable error."""
        with pytest.raises(MathSyntaxError, match="Unsupported command"):
            MathConverter().convert(source, display=False)

    def test_escapes_raw_markup(self) -> None:
        """Angle brackets and ampersands cannot become real markup."""
        output = MathConverter().convert("<script>&</script>", display=False)
        assert "<script>" not in output
        assert "&lt;" in output
        assert "&amp;" in output
        assert "&gt;" in output

    def test_rejects_a_sole_script_without_a_base(self) -> None:
        """A script marker cannot start an expression."""
        with pytest.raises(MathSyntaxError):
            MathConverter().convert("^2", display=False)
