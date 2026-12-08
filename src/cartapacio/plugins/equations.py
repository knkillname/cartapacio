# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
# ruff: noqa: RUF001
"""Render a bounded LaTeX subset as accessible MathML.

The converter never emits user-provided markup. Every text node is escaped and
every MathML tag comes from a fixed implementation.
"""

from __future__ import annotations

import html
import re
from dataclasses import dataclass
from enum import StrEnum
from typing import TYPE_CHECKING

from cartapacio.plugins.api import FencedBlock, HtmlFragment, Plugin, PluginContext, PluginManifest

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

    from markdown_it import MarkdownIt
    from markdown_it.renderer import RendererHTML
    from markdown_it.rules_inline.state_inline import StateInline
    from markdown_it.token import Token
    from markdown_it.utils import EnvType, OptionsDict

MAX_EQUATION_BYTES = 16 * 1024
"""Maximum equation source size in UTF-8 bytes."""

_SYMBOLS: dict[str, tuple[str, str]] = {
    "alpha": ("mi", "α"),
    "beta": ("mi", "β"),
    "gamma": ("mi", "γ"),
    "delta": ("mi", "δ"),
    "epsilon": ("mi", "ϵ"),
    "zeta": ("mi", "ζ"),
    "eta": ("mi", "η"),
    "theta": ("mi", "θ"),
    "iota": ("mi", "ι"),
    "kappa": ("mi", "κ"),
    "lambda": ("mi", "λ"),
    "mu": ("mi", "μ"),
    "nu": ("mi", "ν"),
    "xi": ("mi", "ξ"),
    "pi": ("mi", "π"),
    "rho": ("mi", "ρ"),
    "sigma": ("mi", "σ"),
    "tau": ("mi", "τ"),
    "upsilon": ("mi", "υ"),
    "phi": ("mi", "ϕ"),
    "chi": ("mi", "χ"),
    "psi": ("mi", "ψ"),
    "omega": ("mi", "ω"),
    "Gamma": ("mi", "Γ"),
    "Delta": ("mi", "Δ"),
    "Theta": ("mi", "Θ"),
    "Lambda": ("mi", "Λ"),
    "Xi": ("mi", "Ξ"),
    "Pi": ("mi", "Π"),
    "Sigma": ("mi", "Σ"),
    "Upsilon": ("mi", "Υ"),
    "Phi": ("mi", "Φ"),
    "Psi": ("mi", "Ψ"),
    "Omega": ("mi", "Ω"),
    "times": ("mo", "×"),
    "cdot": ("mo", "⋅"),
    "div": ("mo", "÷"),
    "pm": ("mo", "±"),
    "mp": ("mo", "∓"),
    "leq": ("mo", "≤"),
    "le": ("mo", "≤"),
    "geq": ("mo", "≥"),
    "ge": ("mo", "≥"),
    "neq": ("mo", "≠"),
    "ne": ("mo", "≠"),
    "approx": ("mo", "≈"),
    "equiv": ("mo", "≡"),
    "infty": ("mo", "∞"),
    "partial": ("mo", "∂"),
    "nabla": ("mo", "∇"),
    "sum": ("mo", "∑"),
    "prod": ("mo", "∏"),
    "int": ("mo", "∫"),
    "oint": ("mo", "∮"),
    "to": ("mo", "→"),
    "rightarrow": ("mo", "→"),
    "leftarrow": ("mo", "←"),
    "leftrightarrow": ("mo", "↔"),
    "cdots": ("mo", "⋯"),
    "ldots": ("mo", "…"),
    "dots": ("mo", "…"),
    "quad": ("mspace", "  "),
    "qquad": ("mspace", "    "),
    "percent": ("mo", "%"),
}
"""Allowlisted commands and the MathML element they become."""

_FUNCTIONS = frozenset(
    {
        "sin",
        "cos",
        "tan",
        "cot",
        "sec",
        "csc",
        "log",
        "ln",
        "exp",
        "lim",
        "max",
        "min",
        "det",
        "gcd",
    },
)
"""Allowlisted function names rendered as identifiers."""

_TEXT_COMMANDS = frozenset({"mathrm", "mathbf", "mathit", "operatorname"})
"""Allowlisted commands that wrap a group."""

_MATH_ELEMENT = re.compile(
    r"<(?P<tag>span|div)\b(?P<attrs>[^>]*)>(?P<body>.*?)</(?P=tag)\s*>",
    re.IGNORECASE | re.DOTALL,
)
_CLASS_ATTRIBUTE = re.compile(
    r'class\s*=\s*["\'][^"\']*\bmath\b[^"\']*["\']',
    re.IGNORECASE,
)

_STYLE = """
math { font-size: 1.08em; }
math[display="block"] {
  display: block;
  margin: 1em 0;
  overflow-x: auto;
  text-align: center;
}
.math-error {
  border: 1px solid #b3261e;
  border-radius: 6px;
  background: #fce8e6;
  color: #601410;
  padding: 0.6em 0.8em;
  margin: 0 0 1em;
  display: block;
}
.math-error strong { display: block; margin-bottom: 0.25em; }
.math-error code { display: block; margin-bottom: 0.25em; }
body.dark .math-error {
  border-color: #f2b8b5;
  background: #31111d;
  color: #f9dedc;
}
body.high-contrast .math-error {
  border-color: #ffffff;
  background: #000000;
  color: #ffffff;
}
"""


class MathSyntaxError(ValueError):
    """Raised when an equation is outside the supported subset."""


class MathTokenKind(StrEnum):
    """Kinds of token produced by the math lexer."""

    COMMAND = "command"
    TEXT = "text"
    NUMBER = "number"
    IDENT = "ident"
    SYMBOL = "symbol"
    LBRACE = "lbrace"
    RBRACE = "rbrace"
    CARET = "caret"
    UNDERSCORE = "underscore"


@dataclass(frozen=True, slots=True)
class MathToken:
    """One lexical unit in an equation."""

    kind: MathTokenKind
    value: str


class MathLexer:
    """Split a bounded LaTeX subset into tokens."""

    def tokenize(self, source: str) -> tuple[MathToken, ...]:
        """Return the tokens for an equation source."""
        tokens: list[MathToken] = []
        index = 0
        while index < len(source):
            character = source[index]
            if character.isspace():
                index += 1
                continue
            if character == "\\":
                index = self._command(source, index, tokens)
                continue
            if character == "{":
                tokens.append(MathToken(MathTokenKind.LBRACE, character))
                index += 1
                continue
            if character == "}":
                tokens.append(MathToken(MathTokenKind.RBRACE, character))
                index += 1
                continue
            if character == "^":
                tokens.append(MathToken(MathTokenKind.CARET, character))
                index += 1
                continue
            if character == "_":
                tokens.append(MathToken(MathTokenKind.UNDERSCORE, character))
                index += 1
                continue
            if character.isdigit() or (character == "." and self._next_is_digit(source, index)):
                index = self._number(source, index, tokens)
                continue
            if character.isalpha():
                tokens.append(MathToken(MathTokenKind.IDENT, character))
                index += 1
                continue
            tokens.append(MathToken(MathTokenKind.SYMBOL, character))
            index += 1
        return tuple(tokens)

    def _command(
        self,
        source: str,
        index: int,
        tokens: list[MathToken],
    ) -> int:
        if source.startswith("\\text", index) and source[index + 5 : index + 6] == "{":
            raw, next_index = self._raw_group(source, index + 6)
            tokens.append(MathToken(MathTokenKind.TEXT, raw))
            return next_index
        index += 1
        start = index
        while index < len(source) and source[index].isalpha():
            index += 1
        if start == index:
            if index >= len(source):
                message = "A trailing backslash is not a valid command."
                raise MathSyntaxError(message)
            tokens.append(MathToken(MathTokenKind.SYMBOL, source[index]))
            return index + 1
        tokens.append(MathToken(MathTokenKind.COMMAND, source[start:index]))
        return index

    @staticmethod
    def _raw_group(source: str, index: int) -> tuple[str, int]:
        depth = 1
        start = index
        while index < len(source):
            character = source[index]
            if character == "\\":
                index += 2
                continue
            if character == "{":
                depth += 1
            elif character == "}":
                depth -= 1
                if depth == 0:
                    return source[start:index], index + 1
            index += 1
        message = "Missing closing brace after \\text."
        raise MathSyntaxError(message)

    @staticmethod
    def _next_is_digit(source: str, index: int) -> bool:
        return index + 1 < len(source) and source[index + 1].isdigit()

    @staticmethod
    def _number(
        source: str,
        index: int,
        tokens: list[MathToken],
    ) -> int:
        start = index
        while index < len(source) and (source[index].isdigit() or source[index] == "."):
            index += 1
        tokens.append(MathToken(MathTokenKind.NUMBER, source[start:index]))
        return index


class MathParser:
    """Parse math tokens into MathML with an allowlisted tag set."""

    def __init__(self, tokens: tuple[MathToken, ...]) -> None:
        """Store the tokens and start at the beginning."""
        self._tokens = tokens
        self._index = 0

    def parse(self) -> str:
        """Return the MathML body for the token stream."""
        body = self._row(stop=None)
        if self._peek() is not None:
            message = "Unexpected closing brace."
            raise MathSyntaxError(message)
        return body

    def _row(self, stop: MathTokenKind | None) -> str:
        parts: list[str] = []
        while (token := self._peek()) is not None and token.kind is not stop:
            parts.append(self._scripts(self._atom()))
        return "".join(parts)

    def _atom(self) -> str:
        token = self._advance()
        if token is None:
            message = "Expected an expression."
            raise MathSyntaxError(message)
        if token.kind is MathTokenKind.LBRACE:
            body = self._row(MathTokenKind.RBRACE)
            self._expect(MathTokenKind.RBRACE)
            return f"<mrow>{body}</mrow>"
        if token.kind is MathTokenKind.RBRACE:
            message = "Unexpected closing brace."
            raise MathSyntaxError(message)
        if token.kind is MathTokenKind.COMMAND:
            return self._command(token.value)
        if token.kind is MathTokenKind.TEXT:
            return f"<mtext>{html.escape(token.value)}</mtext>"
        if token.kind is MathTokenKind.NUMBER:
            return f"<mn>{html.escape(token.value)}</mn>"
        if token.kind is MathTokenKind.IDENT:
            return f"<mi>{html.escape(token.value)}</mi>"
        if token.kind is MathTokenKind.SYMBOL:
            return f"<mo>{html.escape(token.value)}</mo>"
        message = "A superscript or subscript needs a base."
        raise MathSyntaxError(message)

    def _command(self, name: str) -> str:
        if name in {"left", "right"}:
            return ""
        if name in {"frac", "dfrac", "tfrac"}:
            return self._fraction()
        if name == "sqrt":
            return self._root()
        if name == "text" or name in _TEXT_COMMANDS:
            return self._text_command(name)
        if name in _SYMBOLS or name in _FUNCTIONS:
            return self._symbol_command(name)
        message = f"Unsupported command: \\{name}"
        raise MathSyntaxError(message)

    def _fraction(self) -> str:
        numerator = self._group()
        denominator = self._group()
        return f"<mfrac>{numerator}{denominator}</mfrac>"

    def _root(self) -> str:
        return f"<msqrt>{self._group()}</msqrt>"

    def _text_command(self, name: str) -> str:
        if name == "text":
            token = self._advance()
            if token is None or token.kind is not MathTokenKind.TEXT:
                message = "\\text needs a braced value."
                raise MathSyntaxError(message)
            return f"<mtext>{html.escape(token.value)}</mtext>"
        body = self._group()
        variant = {
            "mathrm": "normal",
            "mathbf": "bold",
            "mathit": "italic",
        }.get(name)
        if variant is None:
            return body
        return f'<mstyle mathvariant="{variant}">{body}</mstyle>'

    @staticmethod
    def _symbol_command(name: str) -> str:
        if name in _FUNCTIONS:
            return f"<mi>{html.escape(name)}</mi>"
        element, value = _SYMBOLS[name]
        if element == "mspace":
            return f'<mspace width="{len(value)}em"></mspace>'
        return f"<{element}>{html.escape(value)}</{element}>"

    def _group(self) -> str:
        token = self._advance()
        if token is None or token.kind is not MathTokenKind.LBRACE:
            message = "Expected a braced group."
            raise MathSyntaxError(message)
        body = self._row(MathTokenKind.RBRACE)
        self._expect(MathTokenKind.RBRACE)
        return f"<mrow>{body}</mrow>"

    def _scripts(self, base: str) -> str:
        subscript: str | None = None
        superscript: str | None = None
        while (token := self._peek()) is not None and token.kind in {
            MathTokenKind.CARET,
            MathTokenKind.UNDERSCORE,
        }:
            marker = self._advance()
            if marker is None:
                break
            operand = self._script_operand()
            if marker.kind is MathTokenKind.CARET:
                if superscript is not None:
                    message = "A base can have only one superscript."
                    raise MathSyntaxError(message)
                superscript = operand
            else:
                if subscript is not None:
                    message = "A base can have only one subscript."
                    raise MathSyntaxError(message)
                subscript = operand
        if subscript is not None and superscript is not None:
            return f"<msubsup>{base}{subscript}{superscript}</msubsup>"
        if subscript is not None:
            return f"<msub>{base}{subscript}</msub>"
        if superscript is not None:
            return f"<msup>{base}{superscript}</msup>"
        return base

    def _script_operand(self) -> str:
        token = self._peek()
        if token is None:
            message = "A superscript or subscript needs a value."
            raise MathSyntaxError(message)
        if token.kind is MathTokenKind.LBRACE:
            return self._group()
        return self._atom()

    def _peek(self) -> MathToken | None:
        if self._index >= len(self._tokens):
            return None
        return self._tokens[self._index]

    def _advance(self) -> MathToken | None:
        token = self._peek()
        if token is not None:
            self._index += 1
        return token

    def _expect(self, kind: MathTokenKind) -> None:
        token = self._advance()
        if token is None or token.kind is not kind:
            message = f"Expected {kind.value}."
            raise MathSyntaxError(message)


class MathConverter:
    """Convert LaTeX source to a MathML expression."""

    def __init__(self, max_bytes: int = MAX_EQUATION_BYTES) -> None:
        """Store the source size limit."""
        self._max_bytes = max_bytes

    def convert(self, source: str, *, display: bool) -> str:
        """Return MathML for a source equation."""
        trimmed = source.strip()
        if not trimmed:
            message = "The equation is empty."
            raise MathSyntaxError(message)
        if len(trimmed.encode("utf-8")) > self._max_bytes:
            message = f"The equation exceeds {self._max_bytes} bytes."
            raise MathSyntaxError(message)
        tokens = MathLexer().tokenize(trimmed)
        body = MathParser(tokens).parse()
        mode = "block" if display else "inline"
        escaped_source = html.escape(trimmed, quote=True)
        return (
            f'<math xmlns="http://www.w3.org/1998/Math/MathML" '
            f'display="{mode}" alttext="{escaped_source}">'
            f"<semantics><mrow>{body}</mrow>"
            f'<annotation encoding="application/x-tex">{html.escape(trimmed)}</annotation>'
            "</semantics></math>"
        )


class MathErrorRenderer:
    """Render a readable error with the original equation source."""

    @staticmethod
    def render(source: str, error: MathSyntaxError, *, display: bool) -> str:
        """Return an error callout for one equation."""
        tag = "div" if display else "span"
        escaped_source = html.escape(source.strip())
        escaped_error = html.escape(str(error))
        return (
            f'<{tag} class="math-error" role="alert" data-plugin="equations">'
            "<strong>Equation error</strong>"
            f"<code>{escaped_source}</code>"
            f"<span>{escaped_error}</span>"
            f"</{tag}>"
        )


class MathDelimiterExtension:
    r"""Claim inline and display math delimiters before CommonMark consumes them.

    The inline rule runs before the backslash escape rule, so `\(...\)` and
    `\[...\]` survive as equation delimiters. Code spans are consumed by the
    backtick rule first, so their contents never become equations.
    """

    name = "math-delimiters"

    def __init__(self) -> None:
        """Create the converter and error renderer."""
        self._converter = MathConverter()
        self._errors = MathErrorRenderer()

    def install(self, markdown: MarkdownIt) -> None:
        """Register the math inline rule and its render rules."""
        markdown.inline.ruler.before("escape", self.name, self._parse)
        markdown.add_render_rule("math_inline", self._render_rule(display=False))
        markdown.add_render_rule("math_display", self._render_rule(display=True))

    def _parse(self, state: StateInline, silent: bool) -> bool:  # noqa: FBT001
        """Create a math token when the next characters start an equation."""
        match = self._match(state.src, state.pos, state.posMax)
        if match is None:
            return False
        source, delimiter, display, end = match
        if not silent:
            token = state.push(
                "math_display" if display else "math_inline",
                "math",
                0,
            )
            token.content = source
            token.markup = delimiter
        state.pos = end
        return True

    @classmethod
    def _match(
        cls,
        source: str,
        start: int,
        limit: int,
    ) -> tuple[str, str, bool, int] | None:
        """Return the equation body, delimiter, display mode, and end index."""
        if start >= limit:
            return None
        if source[start] == "$":
            return cls._dollar(source, start, limit)
        if source[start] == "\\" and start + 1 < limit and source[start + 1] in "([":
            return cls._backslash(source, start, limit)
        return None

    @classmethod
    def _dollar(
        cls,
        source: str,
        start: int,
        limit: int,
    ) -> tuple[str, str, bool, int] | None:
        """Match `$$...$$` or `$...$` with simple currency guards."""
        if source.startswith("$$", start):
            closing = source.find("$$", start + 2, limit)
            if closing == -1:
                return None
            return source[start + 2 : closing], "$$", True, closing + 2
        content_start = start + 1
        closing = cls._closing_dollar(source, content_start, limit)
        if closing is None:
            return None
        content = source[content_start:closing]
        if not content or content[0].isspace() or content[-1].isspace():
            return None
        return content, "$", False, closing + 1

    @classmethod
    def _closing_dollar(
        cls,
        source: str,
        start: int,
        limit: int,
    ) -> int | None:
        """Find the first unescaped single dollar sign."""
        index = start
        while index < limit:
            found = source.find("$", index, limit)
            if found == -1:
                return None
            if not cls._escaped(source, found):
                return found
            index = found + 1
        return None

    @staticmethod
    def _escaped(source: str, index: int) -> bool:
        """Return whether the character at an index has an odd backslash run."""
        backslashes = 0
        index -= 1
        while index >= 0 and source[index] == "\\":
            backslashes += 1
            index -= 1
        return backslashes % 2 == 1

    @staticmethod
    def _backslash(
        source: str,
        start: int,
        limit: int,
    ) -> tuple[str, str, bool, int] | None:
        r"""Match `\(...\)` or `\[...\]`."""
        closing = "\\)" if source[start + 1] == "(" else "\\]"
        end = source.find(closing, start + 2, limit)
        if end == -1:
            return None
        return (
            source[start + 2 : end],
            source[start : start + 2],
            source[start + 1] == "[",
            end + 2,
        )

    def _render_rule(
        self,
        *,
        display: bool,
    ) -> Callable[[RendererHTML, Sequence[Token], int, OptionsDict, EnvType], str]:
        """Return a Markdown-it render rule for one display mode."""

        def render(
            renderer: RendererHTML,
            tokens: Sequence[Token],
            idx: int,
            options: OptionsDict,
            env: EnvType,
        ) -> str:
            del renderer, options, env
            return self._render(tokens[idx].content, display=display)

        return render

    def _render(self, source: str, *, display: bool) -> str:
        """Convert one equation or return its readable error."""
        try:
            return self._converter.convert(source, display=display)
        except MathSyntaxError as error:
            return self._errors.render(source, error, display=display)


class MathFenceRenderer:
    """Render a `math` fenced block as a display equation."""

    info_strings = frozenset({"math"})

    def __init__(self) -> None:
        """Create the converter and error renderer."""
        self._converter = MathConverter()
        self._errors = MathErrorRenderer()

    def render(self, block: FencedBlock, context: PluginContext) -> str:
        """Return display MathML or a readable error."""
        del context
        try:
            return self._converter.convert(block.content, display=True)
        except MathSyntaxError as error:
            return self._errors.render(block.content, error, display=True)


class MathHtmlTransformer:
    """Replace `span.math` and `div.math` raw HTML with MathML."""

    class_names = frozenset({"math"})

    def __init__(self) -> None:
        """Create the converter and error renderer."""
        self._converter = MathConverter()
        self._errors = MathErrorRenderer()

    def transform(
        self,
        fragment: HtmlFragment,
        context: PluginContext,
    ) -> str | None:
        """Replace claimed wrappers and leave the rest of the fragment alone."""
        del context
        if "math" not in fragment.text.casefold():
            return None
        changed = False

        def replace(match: re.Match[str]) -> str:
            nonlocal changed
            if _CLASS_ATTRIBUTE.search(match.group("attrs")) is None:
                return match.group(0)
            body = html.unescape(match.group("body"))
            if "<math" in body or 'class="math-error"' in body:
                return match.group(0)
            changed = True
            source, display = self._unwrap(body, match.group("tag").casefold())
            try:
                return self._converter.convert(source, display=display)
            except MathSyntaxError as error:
                return self._errors.render(source, error, display=display)

        result = _MATH_ELEMENT.sub(replace, fragment.text)
        return result if changed else None

    @staticmethod
    def _unwrap(body: str, tag: str) -> tuple[str, bool]:
        text = body.strip()
        for opener, closer, display in (
            ("$$", "$$", True),
            ("\\[", "\\]", True),
            ("\\(", "\\)", False),
            ("$", "$", False),
        ):
            has_delimiters = text.startswith(opener) and text.endswith(closer)
            if has_delimiters and len(text) > len(opener) + len(closer):
                return text[len(opener) : -len(closer)], display
        return text, tag == "div"


class EquationsPlugin:
    """Factory for the built-in equations plugin."""

    @classmethod
    def create(cls) -> Plugin:
        """Return the plugin manifest and contributions."""
        return Plugin(
            manifest=PluginManifest(
                plugin_id="equations",
                name="Equations",
                version="1.0",
                description="Render a bounded LaTeX subset as accessible MathML.",
                capabilities=frozenset({"preview"}),
            ),
            markdown_extensions=(MathDelimiterExtension(),),
            fenced_blocks=(MathFenceRenderer(),),
            html_classes=(MathHtmlTransformer(),),
            styles=(_STYLE,),
        )
