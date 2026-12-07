# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Render a Markdown page body to a self-contained preview document."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

from markdown_it import MarkdownIt
from markdown_it.token import Token

if TYPE_CHECKING:
    from markdown_it.rules_core.state_core import StateCore

_TASK_ITEM = re.compile(r"^\[([ xX])\]\s+")

CONTENT_SECURITY_POLICY = (
    "default-src 'none'; "
    "img-src file: data:; "
    "style-src 'unsafe-inline'; "
    "font-src data:; "
    "base-uri 'none'; "
    "form-action 'none'"
)

_STYLE = """
:root {
  color-scheme: light dark;
  --bg: #fafafa;
  --fg: #1d1d1d;
  --muted: #5e5e5e;
  --border: #d4d4d4;
  --accent: #1c5fb8;
  --code-bg: #f0f0f0;
  --quote-bg: #f4f4f4;
}
body.dark {
  --bg: #1e1e1e;
  --fg: #f2f2f2;
  --muted: #b8b8b8;
  --border: #454545;
  --accent: #8ab4f8;
  --code-bg: #2c2c2c;
  --quote-bg: #292929;
}
body.high-contrast {
  --bg: #000000;
  --fg: #ffffff;
  --muted: #ffffff;
  --border: #ffffff;
  --accent: #ffff00;
  --code-bg: #000000;
  --quote-bg: #000000;
}
html, body {
  margin: 0;
  padding: 0;
  background: var(--bg);
  color: var(--fg);
}
body {
  font-family: system-ui, -apple-system, "Cantarell", "Noto Sans", sans-serif;
  font-size: 16px;
  line-height: 1.65;
}
main {
  max-width: 78ch;
  margin: 0 auto;
  padding: 2rem 2.5rem 4rem;
}
h1, h2, h3, h4, h5, h6 {
  line-height: 1.25;
  margin: 1.6em 0 0.6em;
}
h1 { font-size: 2rem; }
h2 { font-size: 1.55rem; border-bottom: 1px solid var(--border); padding-bottom: 0.2em; }
h3 { font-size: 1.25rem; }
a {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 0.15em;
}
a:focus { outline: 2px solid var(--accent); outline-offset: 2px; }
p, ul, ol, blockquote, pre, table { margin: 0 0 1em; }
code, pre {
  font-family: "Source Code Pro", "Noto Sans Mono", monospace;
  font-size: 0.92em;
}
code { background: var(--code-bg); padding: 0.15em 0.35em; border-radius: 4px; }
pre { background: var(--code-bg); padding: 1em; overflow-x: auto; border-radius: 6px; }
pre code { background: none; padding: 0; }
blockquote {
  margin-left: 0;
  padding: 0.4em 1em;
  border-left: 4px solid var(--border);
  background: var(--quote-bg);
  color: var(--muted);
}
img { max-width: 100%; height: auto; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid var(--border); padding: 0.4em 0.7em; text-align: left; }
th { background: var(--quote-bg); }
input.task { margin-right: 0.5em; }
hr { border: 0; border-top: 1px solid var(--border); margin: 2em 0; }
@media (prefers-reduced-motion: reduce) {
  * { scroll-behavior: auto !important; }
}
@media (prefers-contrast: more) {
  body { --border: currentColor; }
}
"""


def _task_list_rule(state: StateCore) -> None:
    """Turn GFM task-list markers into disabled checkboxes."""
    for token in state.tokens:
        if token.type != "inline" or not token.children:
            continue
        first = token.children[0]
        if first.type != "text":
            continue
        match = _TASK_ITEM.match(first.content)
        if match is None:
            continue
        checked = match.group(1).lower() == "x"
        first.content = first.content[match.end() :]
        checkbox = Token("html_inline", "", 0)
        suffix = " checked" if checked else ""
        checkbox.content = f'<input class="task" type="checkbox" disabled{suffix}>'
        token.children.insert(0, checkbox)


def build_markdown() -> MarkdownIt:
    """Build the Markdown parser with GFM features and task lists."""
    markdown = MarkdownIt(
        "gfm-like",
        {"html": True, "linkify": True, "typographer": False},
    )
    markdown.core.ruler.push("cartapacio_task_lists", _task_list_rule)
    return markdown


class PreviewRenderer:
    """Render page bodies to a sandboxed HTML preview document."""

    def __init__(self) -> None:
        """Build the Markdown parser once."""
        self._markdown = build_markdown()

    def render(
        self,
        body: str,
        *,
        dark: bool = False,
        high_contrast: bool = False,
    ) -> str:
        """Return a complete HTML document for one page body."""
        content = self._markdown.render(body)
        classes = ["markdown-body"]
        if dark:
            classes.append("dark")
        if high_contrast:
            classes.append("high-contrast")
        class_attribute = " ".join(classes)
        return (
            "<!DOCTYPE html>\n"
            '<html lang="en">\n'
            "<head>\n"
            '<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            f'<meta http-equiv="Content-Security-Policy" content="{CONTENT_SECURITY_POLICY}">\n'
            "<style>\n"
            f"{_STYLE}"
            "</style>\n"
            "</head>\n"
            f'<body class="{class_attribute}">\n'
            f"<main>\n{content}</main>\n"
            "</body>\n"
            "</html>\n"
        )
