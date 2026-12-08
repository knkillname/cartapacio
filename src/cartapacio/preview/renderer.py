# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Render a Markdown page body to a self-contained preview document."""

from __future__ import annotations

import html
import posixpath
import re
from dataclasses import dataclass, replace
from typing import TYPE_CHECKING
from urllib.parse import urlsplit, urlunsplit

from markdown_it import MarkdownIt
from markdown_it.token import Token

from cartapacio.plugins.api import (
    Heading,
    LinkTarget,
    PluginContext,
    WidgetDefinition,
)
from cartapacio.plugins.host import PluginHost

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

    from markdown_it.renderer import RendererHTML
    from markdown_it.rules_core.state_core import StateCore
    from markdown_it.utils import EnvType, OptionsDict

_TASK_ITEM = re.compile(r"^\[([ xX])\]\s+")
_HTML_URL_ATTRIBUTE = re.compile(
    r'(?P<prefix>(?<=\s)(?:href|src)\s*=\s*)(?P<quote>["\'])(?P<url>.*?)(?P=quote)',
)
_PLUGIN_CONTEXT = "cartapacio_plugin_context"
_PLUGIN_WIDGETS = "cartapacio_plugin_widgets"
_PLUGIN_HEADINGS = "cartapacio_plugin_headings"
_PLUGIN_ANCHORS = "cartapacio_plugin_anchors"


@dataclass(frozen=True, slots=True)
class PreviewDocument:
    """A rendered page and the widgets it wants displayed."""

    html: str
    widgets: tuple[WidgetDefinition, ...] = ()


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


class MarkdownPipeline:
    """Build the Markdown parser and apply syntax-neutral plugin hooks."""

    def __init__(self, host: PluginHost | None = None) -> None:
        """Store the plugin host used by render rules."""
        self._host = host if host is not None else PluginHost()

    def build(self) -> MarkdownIt:
        """Build the Markdown parser with GFM features and plugin hooks."""
        markdown = MarkdownIt(
            "gfm-like",
            {"html": True, "linkify": True, "typographer": False},
        )
        if self._host.has_markdown_extensions:
            self._host.install_markdown_extensions(markdown)
        markdown.core.ruler.push("cartapacio_task_lists", self._task_list_rule)
        if self._host.has_fenced_blocks or self._host.has_widget_fences:
            markdown.add_render_rule("fence", self._fence_rule())
        if self._host.has_token_contributions:
            markdown.core.ruler.push("cartapacio_plugins", self._apply_plugin_tokens)
        markdown.core.ruler.push("cartapacio_urls", self._apply_url_resolution)
        return markdown

    @staticmethod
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

    @staticmethod
    def _plugin_context(env: EnvType) -> PluginContext:
        """Return the render context carried through the Markdown environment."""
        context = env.get(_PLUGIN_CONTEXT)
        return context if isinstance(context, PluginContext) else PluginContext()

    def _fence_rule(
        self,
    ) -> Callable[[RendererHTML, Sequence[Token], int, OptionsDict, EnvType], str]:
        """Build a fence renderer that defers unknown info strings to Markdown-it."""
        host = self._host

        def render_fence(
            renderer: RendererHTML,
            tokens: Sequence[Token],
            idx: int,
            options: OptionsDict,
            env: EnvType,
        ) -> str:
            token = tokens[idx]
            info = token.info.strip().split(maxsplit=1)[0] if token.info.strip() else ""
            context = self._plugin_context(env)
            widget = host.render_widget_fence(info, token.content, context)
            if widget is not None:
                widgets = env.get(_PLUGIN_WIDGETS)
                if isinstance(widgets, list):
                    widgets.append(widget)
                identifier = html.escape(widget.widget_id, quote=True)
                title = html.escape(widget.title)
                return (
                    f'<div class="widget-placeholder" data-widget-id="{identifier}">'
                    '<span class="widget-placeholder-text">'
                    f"<strong>{title}</strong>"
                    "<span>Opens in a larger view.</span>"
                    "</span>"
                    f'<a class="widget-placeholder-open" '
                    f'href="cartapacio-widget:{identifier}" '
                    f'aria-label="Open {title}">'
                    "Open diagram"
                    "</a>"
                    "</div>\n"
                )
            rendered = host.render_fence(
                info,
                token.content,
                context,
            )
            if rendered is not None:
                return rendered
            return renderer.fence(tokens, idx, options, env)

        return render_fence

    @staticmethod
    def _decorate_link(
        token: Token,
        host: PluginHost,
        context: PluginContext,
    ) -> None:
        """Merge link decorators into one link-open token."""
        target = LinkTarget(
            destination=str(token.attrGet("href") or ""),
            title=str(token.attrGet("title") or ""),
        )
        for name, value in host.decorate_link(target, context).items():
            token.attrSet(name, value)

    @staticmethod
    def _heading_text(source: Sequence[Token], index: int) -> str:
        """Return the inline source text for a heading-open token."""
        inline = source[index + 1] if index + 1 < len(source) else None
        return inline.content if inline is not None and inline.type == "inline" else ""

    @staticmethod
    def _anchor_text(text: str, ordinal: int) -> str:
        """Return a stable anchor base for a heading."""
        normalized = re.sub(r"[^\w\s-]", "", text, flags=re.UNICODE).strip().casefold()
        normalized = re.sub(r"[\s_]+", "-", normalized).strip("-")
        return normalized or f"section-{ordinal}"

    @classmethod
    def _unique_anchor(
        cls,
        text: str,
        ordinal: int,
        used: set[str],
    ) -> str:
        """Return a unique anchor for a heading."""
        base = cls._anchor_text(text, ordinal)
        candidate = base
        suffix = 2
        while candidate in used:
            candidate = f"{base}-{suffix}"
            suffix += 1
        used.add(candidate)
        return candidate

    @staticmethod
    def _decorate_heading(
        token: Token,
        heading: Heading,
        host: PluginHost,
        context: PluginContext,
    ) -> Heading:
        """Merge heading decorators and return the final heading entry."""
        for name, value in host.decorate_heading(heading, context).items():
            token.attrSet(name, value)
        anchor = str(token.attrGet("id") or heading.anchor)
        if anchor == heading.anchor:
            return heading
        return Heading(
            level=heading.level,
            text=heading.text,
            ordinal=heading.ordinal,
            anchor=anchor,
        )

    @classmethod
    def _apply_inline_children(
        cls,
        children: Sequence[Token],
        host: PluginHost,
        context: PluginContext,
    ) -> None:
        """Decorate standard links inside an inline token."""
        for child in children:
            if child.type == "link_open":
                cls._decorate_link(child, host, context)

    def _apply_plugin_tokens(self, state: StateCore) -> None:
        """Decorate existing parsed tokens without changing their parsing."""
        context = self._plugin_context(state.env)
        raw_headings = state.env.get(_PLUGIN_HEADINGS)
        headings: list[Heading] = raw_headings if isinstance(raw_headings, list) else []
        raw_anchors = state.env.get(_PLUGIN_ANCHORS)
        used: set[str] = raw_anchors if isinstance(raw_anchors, set) else set()
        heading_ordinal = 0
        for index, token in enumerate(state.tokens):
            if token.type == "inline" and token.children:
                self._apply_inline_children(token.children, self._host, context)
            elif token.type == "heading_open":
                text = self._heading_text(state.tokens, index)
                heading = Heading(
                    level=int(token.tag[1:]),
                    text=text,
                    ordinal=heading_ordinal,
                    anchor=self._unique_anchor(text, heading_ordinal, used),
                )
                headings.append(
                    self._decorate_heading(token, heading, self._host, context),
                )
                heading_ordinal += 1

    @classmethod
    def _apply_url_resolution(cls, state: StateCore) -> None:
        """Resolve relative link and image URLs against the page directory."""
        page_path = cls._plugin_context(state.env).page_path
        if not page_path:
            return
        for token in state.tokens:
            if token.type == "inline" and token.children:
                for child in token.children:
                    if child.type == "link_open":
                        cls._resolve_token_url(child, "href", page_path)
                    elif child.type == "image":
                        cls._resolve_token_url(child, "src", page_path)
                    elif child.type == "html_inline":
                        child.content = cls._resolve_html_urls(
                            child.content,
                            page_path,
                        )
            elif token.type == "html_block":
                token.content = cls._resolve_html_urls(token.content, page_path)

    @classmethod
    def _resolve_token_url(
        cls,
        token: Token,
        attribute: str,
        page_path: str,
    ) -> None:
        """Resolve one URL attribute on a token when it is relative."""
        url = token.attrGet(attribute)
        if isinstance(url, str):
            token.attrSet(attribute, cls._resolve_url(url, page_path))

    @classmethod
    def _resolve_html_urls(cls, content: str, page_path: str) -> str:
        """Resolve relative URLs in raw HTML attributes."""
        return _HTML_URL_ATTRIBUTE.sub(
            lambda match: (
                f"{match.group('prefix')}{match.group('quote')}"
                f"{cls._resolve_url(match.group('url'), page_path)}"
                f"{match.group('quote')}"
            ),
            content,
        )

    @staticmethod
    def _resolve_url(url: str, page_path: str) -> str:
        """Resolve a page-relative URL into a Wiki Folder relative URL."""
        if not url or url.startswith(("#", "//")):
            return url
        parts = urlsplit(url)
        if parts.scheme or not parts.path:
            return url
        if parts.path.startswith("/"):
            path = posixpath.normpath(parts.path.lstrip("/"))
        else:
            path = posixpath.normpath(
                posixpath.join(posixpath.dirname(page_path), parts.path),
            )
        if parts.path.endswith("/") and not path.endswith("/"):
            path = f"{path}/"
        return urlunsplit(("", "", path, parts.query, parts.fragment))


class PreviewRenderer:
    """Render page bodies to a sandboxed HTML preview document."""

    def __init__(self, host: PluginHost | None = None) -> None:
        """Build the Markdown parser once for an optional plugin host."""
        self._host = host if host is not None else PluginHost()
        self._markdown = MarkdownPipeline(self._host).build()

    @property
    def plugin_host(self) -> PluginHost:
        """Return the plugin host used by this renderer."""
        return self._host

    def render(
        self,
        body: str,
        *,
        dark: bool = False,
        high_contrast: bool = False,
        page_path: str = "",
        toc: bool = False,
    ) -> str:
        """Return a complete HTML document for one page body."""
        return self.render_document(
            body,
            dark=dark,
            high_contrast=high_contrast,
            page_path=page_path,
            toc=toc,
        ).html

    def render_document(
        self,
        body: str,
        *,
        dark: bool = False,
        high_contrast: bool = False,
        page_path: str = "",
        toc: bool = False,
    ) -> PreviewDocument:
        """Return the rendered page and any widgets it requests."""
        context = PluginContext(
            page_path=page_path,
            dark=dark,
            high_contrast=high_contrast,
            toc_requested=toc,
        )
        widgets: list[WidgetDefinition] = []
        headings: list[Heading] = []
        content = self._markdown.render(
            body,
            {
                _PLUGIN_CONTEXT: context,
                _PLUGIN_WIDGETS: widgets,
                _PLUGIN_HEADINGS: headings,
                _PLUGIN_ANCHORS: set(),
            },
        )
        final_context = replace(context, headings=tuple(headings))
        content = self._host.transform_html(content, final_context)
        content = self._host.decorate_document(content, final_context)
        return PreviewDocument(
            html=self._document_html(content, dark=dark, high_contrast=high_contrast),
            widgets=tuple(widgets),
        )

    def _document_html(
        self,
        content: str,
        *,
        dark: bool,
        high_contrast: bool,
    ) -> str:
        classes = ["markdown-body"]
        if dark:
            classes.append("dark")
        if high_contrast:
            classes.append("high-contrast")
        class_attribute = " ".join(classes)
        plugin_styles = self._host.style_sheet()
        styles = _STYLE if not plugin_styles else f"{_STYLE}{plugin_styles}"
        return (
            "<!DOCTYPE html>\n"
            '<html lang="en">\n'
            "<head>\n"
            '<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            f'<meta http-equiv="Content-Security-Policy" content="{CONTENT_SECURITY_POLICY}">\n'
            "<style>\n"
            f"{styles}"
            "</style>\n"
            "</head>\n"
            f'<body class="{class_attribute}">\n'
            f'<main id="main-content">\n{content}</main>\n'
            "</body>\n"
            "</html>\n"
        )
