# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Generate an opt-in table of contents from standard Markdown headings."""

from __future__ import annotations

import html
import re

from cartapacio.plugins.api import (
    Heading,
    Plugin,
    PluginContext,
    PluginManifest,
)

_TOC_STYLE = """
.toc-skip {
  position: absolute;
  left: -9999px;
  top: 0;
  background: var(--bg);
  color: var(--fg);
  padding: 0.5em 0.75em;
  border: 1px solid var(--border);
  border-radius: 4px;
  z-index: 10;
}
.toc-skip:focus { left: 0.5em; }
.page-toc {
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--quote-bg);
  padding: 0.75em 1em;
  margin: 0 0 1.5em;
}
.page-toc h2 {
  font-size: 1.1rem;
  margin: 0 0 0.5em;
  border: 0;
  padding: 0;
}
.toc-list { margin: 0; padding-left: 1.2em; }
.toc-list li { margin: 0.2em 0; }
.toc-level-2 { margin-left: 0.5em; }
.toc-level-3 { margin-left: 1.2em; }
.toc-level-4, .toc-level-5, .toc-level-6 { margin-left: 2em; }
"""


class TocHeadingDecorator:
    """Add stable anchors to headings when the page opts into a TOC."""

    def decorate(
        self,
        heading: Heading,
        context: PluginContext,
    ) -> dict[str, str]:
        """Return the heading id only for an enabled TOC."""
        if not context.toc_requested or not heading.anchor:
            return {}
        return {"id": heading.anchor}


class TocDocumentDecorator:
    """Prepend the generated navigation block to the rendered content."""

    def decorate(self, content: str, context: PluginContext) -> str:
        """Return the content with a TOC when requested."""
        if not context.toc_requested:
            return content
        navigation = self._navigation(context.headings)
        return content if not navigation else f"{navigation}{content}"

    @classmethod
    def _navigation(cls, headings: tuple[Heading, ...]) -> str:
        items: list[str] = []
        for heading in headings:
            label = cls._label(heading.text)
            if not label or not heading.anchor:
                continue
            anchor = html.escape(heading.anchor, quote=True)
            items.append(
                f'<li class="toc-level-{heading.level}"><a href="#{anchor}">{html.escape(label)}</a></li>',
            )
        if not items:
            return ""
        return (
            '<a class="toc-skip" href="#main-content">Skip to content</a>'
            '<nav id="page-toc" class="page-toc" aria-labelledby="page-toc-title">'
            '<h2 id="page-toc-title">Contents</h2>'
            '<ol class="toc-list">'
            f"{''.join(items)}"
            "</ol>"
            "</nav>"
        )

    @staticmethod
    def _label(text: str) -> str:
        plain = re.sub(r"!\[([^\]]*)\]\([^)]*\)", r"\1", text)
        plain = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", plain)
        return re.sub(r"[*_`~]", "", plain).strip()


class TocPlugin:
    """Factory for the built-in table-of-contents plugin."""

    @classmethod
    def create(cls) -> Plugin:
        """Return the plugin manifest and contributions."""
        return Plugin(
            manifest=PluginManifest(
                plugin_id="table-of-contents",
                name="Table of contents",
                version="1.0",
                description="Generate an opt-in contents block from page headings.",
                capabilities=frozenset({"preview"}),
            ),
            heading_decorators=(TocHeadingDecorator(),),
            document_decorators=(TocDocumentDecorator(),),
            styles=(_TOC_STYLE,),
        )
